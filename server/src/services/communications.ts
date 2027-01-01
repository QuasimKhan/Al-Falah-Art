import { observeItem, retryEvent } from './diagnostics';
import type { IEnquiry } from '../models/Enquiry';
import { workerControl, retryAt, retryLimit } from './workerControl';
import { AppError } from '../utils/AppError';
import { fanOut, allRecipients } from './outbox';
import { brevo, renderMessage } from './mail';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { serverEnvironment } from '../config/env';
import EmailJob from '../models/EmailJob';
import Notification, { type NotificationEvent } from '../models/Notification';
import type { IOrder, OrderState } from '../models/Order';
import User from '../models/User';
import { isAdminAllowlisted } from '../auth/passport';

async function sendSmtp(recipient: string, subject: string, body: string, deliveryKey: string) {
    const {
        SMTP_HOST: host,
        SMTP_PORT: port,
        SMTP_USER: user,
        SMTP_PASSWORD: password,
        SMTP_FROM: from,
    } = serverEnvironment;
    if (!host || !port || !user || !password || !from) throw new Error('SMTP is not configured');
    const transport = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass: password },
        connectionTimeout: 15_000,
        greetingTimeout: 15_000,
        socketTimeout: 30_000,
        tls: { minVersion: 'TLSv1.2' },
    });
    try {
        await transport.sendMail({
            from,
            to: recipient,
            headers: { 'X-Studio-Delivery': deliveryKey },
            subject: subject.replace(/[\r\n]/g, ' ').slice(0, 180),
            text: body,
        });
    } finally {
        transport.close();
    }
}

const milestones: Partial<Record<OrderState, [NotificationEvent, string]>> = {
    CONFIRMED: ['order_updated','Order confirmed. Ready to pack'],
    ARTWORK_REVIEW: ['artwork_review', 'Artwork is ready for studio review'],
    ARTWORK_CHANGES_REQUIRED: ['artwork_review', 'Please update your artwork'],
    DESIGNING: ['artwork_review', 'Design in progress'],
    PROOF_SHARED: ['proof_shared', 'Your design proof is ready to review'],
    REVISION_REQUESTED: ['revision_updated', 'Design changes requested'],
    APPROVED_FOR_PRINT: ['approved_for_print', 'Approved for print'],
    PRINTING: ['order_updated', 'Printing has started'],
    QUALITY_CHECK: ['order_updated', 'Quality check in progress'],
    READY_FOR_PICKUP: ['ready_for_pickup', 'Quality check passed. Ready for pickup'],
    READY_FOR_DISPATCH: ['ready_for_dispatch', 'Quality check passed. Ready for dispatch'],
    DISPATCHED: ['shipped', 'Your order is on its way'],
    COMPLETED: ['order_completed', 'Order completed'],
    CANCELLED: ['order_updated', 'Order cancelled'],
    CANCELLATION_REQUESTED: ['order_updated', 'Cancellation requested'],
    REFUND_PENDING: ['order_updated', 'Refund pending'],
    REFUNDED: ['order_updated', 'Refund confirmed'],
};

// The history entry and this work item commit in a single order write.
// The deterministic sequence lets a restarted worker safely replay a partial fan-out.
export async function publishMilestones() {
    const results = await Promise.allSettled([
        fanOut<IOrder, IOrder['pendingMilestones'][number]>('notifications', publishNotice),
        fanOut<IOrder, MailEvent>('orders', publishUpdate),
        fanOut<IEnquiry, MailEvent>('enquiries', publishUpdate),
    ]);
    if (results.some(result => result.status === 'rejected')) throw Error('Outbox stream unavailable');
}

async function publishNotice(order: IOrder, item: IOrder['pendingMilestones'][number]) {
    const orderId = String(order._id);
    const history = order.stateHistory[item.sequence - 1];
    const [eventType, title] =
        item.state === 'ARTWORK_REVIEW' &&
        history?.fromState === 'PENDING_ADVANCE' &&
        order.priceSnapshot.advancePaise > 0
            ? (['advance_received', 'Advance received. Artwork review is next'] as const)
            : (milestones[item.state] ?? ['order_updated', 'Order updated']);
    const message = (history?.note || title).slice(0, 1000);
    const candidates = await User.find({ role: 'admin', isActive: true }).select('_id email role').limit(100);
    const customer = await User.findById(order.userId).select('_id email');
    await allRecipients([customer, ...candidates], async recipient => {
        if (!recipient || ('role' in recipient && recipient.role === 'admin' &&
            !(await isAdminAllowlisted(recipient.email)))) return;
        const key = `${orderId}:${eventType}:${item.sequence}:${recipient._id}`;
        const targetPath =
            'role' in recipient && recipient.role === 'admin'
                ? '/admin/orders?q=' + encodeURIComponent(orderId)
                : `/account/orders/${orderId}`;
        await Notification.updateOne(
            { eventKey: key },
            {
                $setOnInsert: {
                    recipientUserId: recipient._id,
                    orderId,
                    eventType,
                    title,
                    message,
                    targetPath,
                    eventKey: key,
                },
            },
            { upsert: true },
        );
    });
}

const unclaimed = (now: Date) => ({
    deliveredAt: { $exists: false }, uncertain: { $ne: true }, dispatchStartedAt: { $exists: false },
    $or: [{ lockedUntil: { $exists: false } }, { lockedUntil: { $lte: now } }],
});

export async function retryEmail(id: string) {
    const result = await EmailJob.updateOne({ _id: id, ...unclaimed(new Date()), attempts: { $gt: 0 } },
        { $set: { attempts: 0, nextAttemptAt: new Date() }, $unset: { lastError: 1, claim: 1, lockedUntil: 1 } });
    if (!result.modifiedCount) throw new AppError('Review provider status first', 409);
}

export function uncertainDelivery(error: unknown, started: boolean, smtp: boolean) {
    if (!started) return false;
    if (smtp) {
        const code = (error as { responseCode?: number })?.responseCode;
        return !code || code < 400 || code >= 600;
    }
    return !(error instanceof Error && error.message === 'Provider rejected request');
}

export async function deliverPendingEmails(limit = 20) {
    const now = new Date();
    // A crash between provider handoff and local acknowledgement has an
    // unknown result. Never reclaim it as ordinary delivery work.
    await EmailJob.updateMany({ deliveredAt: { $exists: false }, lockedUntil: { $lte: now },
        dispatchStartedAt: { $exists: true }, uncertain: { $ne: true } }, {
        $set: { uncertain: true, lastError: 'Dispatch interrupted. Check provider before retry.' },
        $inc: { attempts: 1 }, $unset: { lockedUntil: 1, claim: 1 },
    });
    const eligible = { ...unclaimed(now), attempts: { $lt: retryLimit }, nextAttemptAt: { $lte: now } };
    const candidates = await EmailJob.find(eligible).sort({ nextAttemptAt: 1, _id: 1 }).limit(limit).select('_id').lean();
    for (const candidate of candidates) {
        if (workerControl.stopping) break;
        const claim = randomUUID();
        const job = await EmailJob.findOneAndUpdate(
            { _id: candidate._id, ...eligible },
            { $set: { claim, lockedUntil: new Date(Date.now() + 5 * 60_000) } },
            { returnDocument: 'after' },
        );
        if (!job) continue;
        observeItem(job.createdAt);
        const guard = { _id: job._id, claim, deliveredAt: { $exists: false } };
        const smtp = serverEnvironment.EMAIL_TRANSPORT === 'smtp' ||
            (!serverEnvironment.BREVO_API_KEY && !!serverEnvironment.SMTP_HOST);
        let started = false;
        const deliveryKey = job.deliveryKey ?? randomUUID();
        try {
            if (job.admin && !(await isAdminAllowlisted(job.recipient))) throw Error('Admin no longer authorized');
            const message = await renderMessage(job);
            if (smtp ? ![serverEnvironment.SMTP_HOST, serverEnvironment.SMTP_USER, serverEnvironment.SMTP_PASSWORD,
                serverEnvironment.SMTP_PORT, serverEnvironment.SMTP_FROM].every(Boolean) : !serverEnvironment.BREVO_API_KEY)
                throw Error('Mail is not configured');
            const intent = await EmailJob.updateOne({ ...guard, lockedUntil: { $gt: new Date() } },
                { $set: { deliveryKey, dispatchStartedAt: new Date() } });
            if (!intent.modifiedCount) continue;
            started = true;
            if (smtp) await sendSmtp(job.recipient, job.subject, message.text, deliveryKey);
            else await brevo('/smtp/email', {
                sender: message.sender, to: [{ email: job.recipient }], subject: job.subject,
                textContent: message.text, htmlContent: message.html, headers: { idempotencyKey: deliveryKey },
            });
            await EmailJob.updateOne(guard, { $set: { deliveredAt: new Date() },
                $unset: { claim: 1, lockedUntil: 1, dispatchStartedAt: 1, lastError: 1 } });
        } catch (error) {
            const uncertain = uncertainDelivery(error, started, smtp);
            await EmailJob.updateOne(guard, { $inc: { attempts: 1 }, $set: {
                uncertain, nextAttemptAt: retryAt(job.attempts + 1),
                lastError: uncertain ? 'Check provider before retry' : 'Delivery failed. Check configuration and recipient.',
            }, $unset: { claim: 1, lockedUntil: 1, ...(!uncertain && { dispatchStartedAt: 1 }) } });
            retryEvent(uncertain ? 'MAIL_UNCERTAIN' : 'MAIL_FAILED');
        }
    }
}

type MailEvent = NonNullable<IOrder['queuedUpdates']>[number];
async function publishUpdate(job: IOrder | IEnquiry, event: MailEvent) {
    const modern = 'state' in job;
    const number = modern ? job.orderNumber : String(job._id);
    const email =
        job.recordSnapshot?.customer.email ||
        (modern ? (await User.findById(job.userId).select('email'))?.email : undefined);
    const admins = ['Order received', 'Enquiry received', 'Design approved', 'Payment confirmed'].includes(
        event.title,
    )
        ? [
              ...serverEnvironment.adminEmails,
              ...(await User.find({ role: 'admin', isActive: true }).distinct('email')),
          ]
        : [];
    const recipients = new Set([email, ...admins]);
    await allRecipients(recipients, async recipient => {
        if (!recipient) return;
        const admin = recipient !== email;
        if (admin && !(await isAdminAllowlisted(recipient))) return;
        const eventKey = event.key + ':' + recipient;
        await EmailJob.updateOne(
            { eventKey },
            {
                $setOnInsert: {
                    eventKey,
                    jobId: String(job._id),
                    legacy: !modern,
                    admin,
                    recipient,
                    subject: event.title + ' · ' + number,
                    text:
                        event.title +
                        ' · ' +
                        number +
                        '\nPaid ₹' +
                        (event.paid / 100).toFixed(2) +
                        ' · Remaining ₹' +
                        (event.due / 100).toFixed(2),
                },
            },
            { upsert: true },
        );
    });
}
