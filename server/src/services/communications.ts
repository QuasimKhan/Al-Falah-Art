import Enquiry from '../models/Enquiry';
import { brevo, renderMessage } from './mail';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { serverEnvironment } from '../config/env';
import EmailJob from '../models/EmailJob';
import Notification, { type NotificationEvent } from '../models/Notification';
import Order, { type OrderState } from '../models/Order';
import User from '../models/User';
import { isAdminAllowlisted } from '../auth/passport';

async function sendSmtp(recipient: string, subject: string, body: string) {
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
            subject: subject.replace(/[\r\n]/g, ' ').slice(0, 180),
            text: body,
        });
    } finally {
        transport.close();
    }
}

const milestones: Partial<Record<OrderState, [NotificationEvent, string]>> = {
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
    await publishUpdates();
    const orders = await Order.find({ 'pendingMilestones.0': { $exists: true } })
        .sort({ updatedAt: 1 })
        .limit(50);
    for (const order of orders)
        for (const item of order.pendingMilestones) {
            try {
                const orderId = order.id;
                const history = order.stateHistory[item.sequence - 1];
                const [eventType, title] =
                    item.state === 'ARTWORK_REVIEW' &&
                    history?.fromState === 'PENDING_ADVANCE' &&
                    order.priceSnapshot.advancePaise > 0
                        ? (['advance_received', 'Advance received. Artwork review is next'] as const)
                        : (milestones[item.state] ?? ['order_updated', 'Order updated']);
                const message = (history?.note || title).slice(0, 1000);
                const candidates = await User.find({ role: 'admin', isActive: true }).select('_id email role');
                const admins = await Promise.all(
                    candidates.map(async (user) => ((await isAdminAllowlisted(user.email)) ? user : null)),
                );
                const customer = await User.findById(order.userId).select('_id email');
                await Promise.all(
                    [customer, ...admins].filter(Boolean).map(async (recipient) => {
                        if (!recipient) return;
                        const key = `${orderId}:${eventType}:${item.sequence}:${recipient._id}`;
                        const targetPath =
                            'role' in recipient && recipient.role === 'admin'
                                ? '/admin/orders'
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
                    }),
                );
                await Order.updateOne(
                    { _id: orderId },
                    { $pull: { pendingMilestones: { sequence: item.sequence } } },
                    { timestamps: false },
                );
            } catch {
                console.error(JSON.stringify({ event: 'milestone_retry', orderId: order.id }));
                break;
            }
        }
}

export async function deliverPendingEmails(limit = 20) {
    const now = new Date();
    const eligible = {
        deliveredAt: { $exists: false },
        uncertain: { $ne: true },
        attempts: { $lt: 6 },
        nextAttemptAt: { $lte: now },
        $or: [{ lockedUntil: { $exists: false } }, { lockedUntil: { $lte: now } }],
    };
    const candidates = await EmailJob.find(eligible).sort({ createdAt: 1 }).limit(limit).select('_id').lean();
    for (const candidate of candidates) {
        const job = await EmailJob.findOneAndUpdate(
            { _id: candidate._id, ...eligible },
            { $set: { lockedUntil: new Date(Date.now() + 5 * 60_000) } },
            { returnDocument: 'after' },
        );
        if (!job) continue;
        try {
            if (!job.deliveryKey) {
                job.deliveryKey = randomUUID();
                await job.save();
            }
            if (job.admin && !(await isAdminAllowlisted(job.recipient))) throw new Error('Admin no longer authorized');
            const message = await renderMessage(job);
            if (
                serverEnvironment.EMAIL_TRANSPORT === 'smtp' ||
                (!serverEnvironment.BREVO_API_KEY && serverEnvironment.SMTP_HOST)
            ) {
                await sendSmtp(job.recipient, job.subject, message.text);
            } else {
                await brevo('/smtp/email', {
                    sender: message.sender,
                    to: [{ email: job.recipient }],
                    subject: job.subject,
                    textContent: message.text,
                    htmlContent: message.html,
                    headers: { idempotencyKey: job.deliveryKey },
                });
            }
            job.deliveredAt = new Date();
            job.lastError = undefined;
        } catch (error) {
            job.attempts += 1;
            job.uncertain = error instanceof Error && error.message === 'unknown outcome';
            job.lastError = job.uncertain
                ? 'Check provider before retry'
                : 'Delivery failed. Check configuration and recipient.';
            console.warn('[MAIL]', job.id, job.lastError);
            job.nextAttemptAt = new Date(Date.now() + Math.min(60, 2 ** job.attempts) * 60_000);
        }
        job.lockedUntil = undefined;
        await job.save();
    }
}

async function publishUpdates() {
    const jobs = [
        ...(await Order.find({ 'queuedUpdates.0': { $exists: true } }).limit(50)),
        ...(await Enquiry.find({ 'queuedUpdates.0': { $exists: true } }).limit(50)),
    ];
    for (const job of jobs)
        for (const event of job.queuedUpdates ?? []) {
            const modern = 'state' in job;
            const number = modern ? job.orderNumber : job.id;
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
            for (const recipient of recipients) {
                if (!recipient) continue;
                const admin = recipient !== email;
                if (admin && !(await isAdminAllowlisted(recipient))) continue;
                const eventKey = event.key + ':' + recipient;
                await EmailJob.updateOne(
                    { eventKey },
                    {
                        $setOnInsert: {
                            eventKey,
                            jobId: job.id,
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
            }
            const update = { $pull: { queuedUpdates: { key: event.key } } };
            if (modern) await Order.updateOne({ _id: job._id }, update, { timestamps: false });
            else await Enquiry.updateOne({ _id: job._id }, update, { timestamps: false });
        }
}
