import { Router } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import mongoose, { Schema, model } from 'mongoose';
import { z } from 'zod';
import { serverEnvironment as env } from '../config/env';
import { protectAdmin, requireCsrf, requireUser } from '../middlewares/authMiddleware';
import Customer from '../models/Customer';
import EmailJob from '../models/EmailJob';
import { AppError } from '../utils/AppError';
import { brevo } from '../services/mail';
import { escapeText as escape } from '../services/records';
import { getSiteSettingsSingleton } from '../models/SiteSettings';

const router = Router();
const Suppression = model('MailSuppression', new Schema({ email: { type: String, unique: true }, at: Date }));
const Campaign = model(
    'Campaign',
    new Schema(
        {
            key: { type: String, unique: true },
            actor: Schema.Types.ObjectId,
            subject: String,
            body: String,
            state: { type: String, default: 'draft' },
            providerId: Number,
            listId: Number,
            count: Number,
            excluded: Number,
            audienceHashes: { type: [String], select: false, default: undefined },
        },
        { timestamps: true },
    ),
);
const same = (a: string, b: string) =>
    Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const fingerprint = (email: string) =>
    createHmac('sha256', env.JWT_SECRET)
        .update('recipient:' + email)
        .digest('hex');
const sign = (id: string) =>
    createHmac('sha256', env.JWT_SECRET)
        .update('offers:unsubscribe:' + id)
        .digest('hex');
async function suppress(email: string) {
    await Suppression.updateOne({ email }, { $setOnInsert: { at: new Date() } }, { upsert: true });
    await Customer.updateMany(
        { consentedEmail: email, emailOptIn: true },
        { $set: { emailOptIn: false, withdrawnAt: new Date() } },
    );
}
router.get('/preference', requireUser, async (req, res) => {
    const c = await Customer.findOne({ userId: req.user!._id });
    res.set('Cache-Control', 'no-store').json({
        data: c?.emailOptIn ? { emailOptIn: true, token: c.id + '.' + sign(c.id) } : { emailOptIn: false },
    });
});
router.all('/unsubscribe/:token', async (req, res) => {
    const [id, sig] = String(req.params.token).split('.');
    if (!mongoose.isObjectIdOrHexString(id) || !sig || !same(sig, sign(id))) throw new AppError('Invalid link', 404);
    res.set('Cache-Control', 'no-store');
    if (req.method === 'GET')
        return res.type('html').send('<form method="post"><button>Unsubscribe from promotions</button></form>');
    if (req.method !== 'POST') return res.sendStatus(405);
    const customer = await Customer.findById(id);
    if (customer?.consentedEmail) await suppress(customer.consentedEmail);
    res.type('text').send('You have unsubscribed from offers. Order updates are unchanged.');
});
router.post('/suppression', async (req, res) => {
    if (!env.BREVO_WEBHOOK_SECRET || !same(req.get('Authorization') || '', 'Bearer ' + env.BREVO_WEBHOOK_SECRET))
        throw new AppError('Unauthorized', 401);
    const rows = Array.isArray(req.body) ? req.body : [req.body];
    for (const row of rows) {
        const address = z.string().email().safeParse(row?.email);
        if (
            address.success &&
            [
                'unsubscribed',
                'unsubscribe',
                'spam',
                'complaint',
                'hard_bounce',
                'hardbounce',
                'contact_deleted',
            ].includes(String(row.event).toLowerCase())
        )
            await suppress(address.data.toLowerCase());
    }
    res.sendStatus(204);
});
export async function audience() {
    const addresses = await Customer.find({
        emailOptIn: true,
        consentedAt: { $exists: true },
        $expr: { $eq: ['$email', '$consentedEmail'] },
    }).distinct('email');
    const excluded = new Set(await Suppression.find({ email: { $in: addresses } }).distinct('email'));
    return addresses.filter(
        (v) => typeof v === 'string' && z.string().email().safeParse(v).success && !excluded.has(v),
    );
}
router.use(protectAdmin);
router.get('/status', async (_req, res) => {
    const failed = await EmailJob.find({ attempts: { $gt: 0 }, deliveredAt: { $exists: false } })
        .select('subject attempts uncertain lastError')
        .limit(50);
    const campaigns = await Campaign.find().sort({ createdAt: -1 }).limit(25).select('-body -actor -key');
    res.json({ data: { failed, campaigns, eligible: (await audience()).length } });
});
router.post('/retry/:id', requireCsrf, async (req, res) => {
    const result = await EmailJob.updateOne(
        {
            _id: req.params.id,
            uncertain: { $ne: true },
            deliveredAt: { $exists: false },
            $or: [{ lockedUntil: { $exists: false } }, { lockedUntil: { $lt: new Date() } }],
        },
        { $set: { attempts: 0, nextAttemptAt: new Date() } },
    );
    if (!result.matchedCount) throw new AppError('Review provider status first', 409);
    res.json({ success: true });
});
router.post('/campaigns', requireCsrf, async (req, res) => {
    const parsed = z
        .object({
            key: z.string().uuid(),
            subject: z.string().trim().min(1).max(120),
            body: z.string().trim().min(1).max(5000),
        })
        .strict()
        .safeParse(req.body);
    if (!parsed.success) throw new AppError('Enter an offer title and message', 400);
    const draft = await Campaign.findOneAndUpdate(
        { key: parsed.data.key },
        { $setOnInsert: { ...parsed.data, actor: req.user!._id, state: 'draft' } },
        { upsert: true, returnDocument: 'after' },
    );
    if (!draft || draft.body !== parsed.data.body || draft.subject !== parsed.data.subject)
        throw new AppError('Draft changed', 409);
    res.json({ data: draft });
});
router.post('/campaigns/:id/send', requireCsrf, async (req, res) => {
    if (req.body.confirm !== true) throw new AppError('Confirm this campaign', 400);
    if (
        !env.BREVO_API_KEY ||
        !env.BREVO_SENDER_EMAIL ||
        !env.BREVO_WEBHOOK_SECRET ||
        !Number.isSafeInteger(Number(env.BREVO_FOLDER_ID))
    )
        throw new AppError('Configure Brevo sender, folder and suppression webhook before sending offers', 503);
    const recipients = await audience();
    if (!recipients.length) throw new AppError('There are no opted-in recipients', 409);
    const campaign = await Campaign.findOneAndUpdate(
        { _id: req.params.id, state: 'draft' },
        { $set: { state: 'queued', count: recipients.length, audienceHashes: recipients.map(fingerprint) } },
        { returnDocument: 'after' },
    );
    if (!campaign) throw new AppError('Campaign already submitted or unavailable', 409);
    res.json({ data: campaign });
});
export async function dispatchCampaign() {
    // Never resend a campaign whose last provider response was lost.
    await Campaign.updateMany(
        { state: 'sending', updatedAt: { $lt: new Date(Date.now() - 3600000) } },
        { $set: { state: 'uncertain' } },
    );
    const job = await Campaign.findOneAndUpdate(
        { state: 'queued' },
        { $set: { state: 'sending' } },
        { returnDocument: 'after' },
    ).select('+audienceHashes');
    if (!job) return;
    try {
        const confirmed = new Set(job.audienceHashes);
        const recipients = (await audience()).filter((email) => confirmed.has(fingerprint(email)));
        job.excluded = confirmed.size - recipients.length;
        if (!recipients.length) {
            job.state = 'empty';
            await job.save();
            return;
        }
        const shop = await getSiteSettingsSingleton();
        const list = await brevo('/contacts/lists', { folderId: Number(env.BREVO_FOLDER_ID), name: 'Offer ' + job.id });
        if (!Number.isSafeInteger(list.id)) throw Error('unknown outcome');
        job.listId = list.id;
        await job.save();
        for (const email of recipients) {
            await brevo('/contacts', { email, listIds: [list.id], updateEnabled: true });
        }
        const htmlContent =
            '<div style="max-width:540px;margin:auto;padding:24px;font:16px/1.6 sans-serif" dir="auto"><h2>' +
            escape(shop.shopName) +
            '</h2><h3>' +
            escape(job.subject) +
            '</h3><p>' +
            escape(job.body).replaceAll('\n', '<br>') +
            '</p><a href="{{ unsubscribe }}">Unsubscribe</a></div>';
        const draft = await brevo('/emailCampaigns', {
            name: 'Offer ' + job.id,
            subject: job.subject,
            htmlContent,
            sender: { email: env.BREVO_SENDER_EMAIL, name: env.BREVO_SENDER_NAME || shop.shopName },
            recipients: { listIds: [list.id] },
        });
        if (!Number.isSafeInteger(draft.id)) throw Error('unknown outcome');
        job.providerId = draft.id;
        await job.save();
        const allowed = new Set(await audience());
        const removed = recipients.filter((email) => !allowed.has(email));
        job.excluded += removed.length;
        if (removed.length) {
            const synced = await brevo('/contacts/lists/' + list.id + '/contacts/remove', { emails: removed });
            if (
                !Array.isArray(synced?.contacts?.success) ||
                !removed.every((email) => synced.contacts.success.includes(email))
            )
                throw Error('Suppression sync incomplete');
        }
        if (removed.length === recipients.length) job.state = 'empty';
        else {
            const finalAudience = new Set(await audience());
            if (recipients.some((address) => allowed.has(address) && !finalAudience.has(address)))
                throw Error('Audience changed');
            await brevo('/emailCampaigns/' + draft.id + '/sendNow', {});
            job.state = 'accepted';
        }
    } catch (error) {
        job.state = error instanceof Error && error.message === 'unknown outcome' ? 'uncertain' : 'failed';
        console.warn('[CAMPAIGN]', job.id, job.state);
    }
    await job.save();
}
export default router;
