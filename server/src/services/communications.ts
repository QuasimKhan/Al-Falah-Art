import nodemailer from 'nodemailer';
import { serverEnvironment } from '../config/env';
import EmailJob from '../models/EmailJob';
import Notification from '../models/Notification';
import Order from '../models/Order';
import User from '../models/User';

async function sendSmtp(recipient: string, subject: string, body: string) {
    const { SMTP_HOST: host, SMTP_PORT: port, SMTP_USER: user, SMTP_PASSWORD: password, SMTP_FROM: from } = serverEnvironment;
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
    try { await transport.sendMail({ from, to: recipient, subject: subject.replace(/[\r\n]/g, ' ').slice(0, 180), text: body }); }
    finally { transport.close(); }
}

export async function queueOrderMilestone(orderId: string, eventType: 'advance_received' | 'proof_shared' | 'revision_updated' | 'approved_for_print' | 'ready_for_pickup' | 'shipped' | 'order_completed' | 'payment_required', title: string, message: string) {
    const order = await Order.findById(orderId).select('userId orderNumber state updatedAt').lean(); if (!order) return;
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id email role');
    const customer = await User.findById(order.userId).select('_id email');
    await Promise.all([customer, ...admins].filter(Boolean).map(async (recipient) => {
        if (!recipient) return;
        const key = `${orderId}:${eventType}:${order.updatedAt.getTime()}:${recipient._id}`;
        const targetPath = 'role' in recipient && recipient.role === 'admin' ? '/admin/orders' : `/account/orders/${orderId}`;
        await Notification.updateOne({ eventKey: key }, { $setOnInsert: { recipientUserId: recipient._id, orderId, eventType, title, message, targetPath, eventKey: key } }, { upsert: true });
        if (recipient.email) await EmailJob.updateOne({ eventKey: key }, { $setOnInsert: { recipient: recipient.email, subject: `${title} · ${order.orderNumber}`, text: `${message}\n\nOrder: ${order.orderNumber}\nStatus: ${order.state}\nSign in to your Al-Falah Art account to review the update.`, eventKey: key } }, { upsert: true });
    }));
}

export async function deliverPendingEmails(limit = 20) {
    const now = new Date();
    const eligible = { deliveredAt: { $exists: false }, attempts: { $lt: 6 }, nextAttemptAt: { $lte: now }, $or: [{ lockedUntil: { $exists: false } }, { lockedUntil: { $lte: now } }] };
    const candidates = await EmailJob.find(eligible).sort({ createdAt: 1 }).limit(limit).select('_id').lean();
    for (const candidate of candidates) {
        const job = await EmailJob.findOneAndUpdate(
            { _id: candidate._id, ...eligible },
            { $set: { lockedUntil: new Date(Date.now() + 5 * 60_000) } },
            { new: true },
        );
        if (!job) continue;
        try { await sendSmtp(job.recipient, job.subject, job.text); job.deliveredAt = new Date(); job.lastError = undefined; }
        catch (error) { job.attempts += 1; job.lastError = error instanceof Error ? error.message.slice(0, 1000) : 'Email delivery failed'; job.nextAttemptAt = new Date(Date.now() + Math.min(60, 2 ** job.attempts) * 60_000); }
        job.lockedUntil = undefined;
        await job.save();
    }
}
