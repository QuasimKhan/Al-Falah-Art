import { observeItem, retryEvent } from '../services/diagnostics';
import { Router } from 'express';
import { retryEmail } from '../services/communications';
import { workerControl } from '../services/workerControl';
import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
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
export const Campaign = model(
    'Campaign',
    new Schema(
        {
            key: { type: String, unique: true },
            actor: Schema.Types.ObjectId,
            subject: String,
            body: String,
            state: { type: String, default: 'draft' },
            providerId: Number,
            preview: String,
            attempts: { type: Number, default: 0 },
            claim: String,
            lockedUntil: Date,
            decisions: { type: [Schema.Types.Mixed], select: false, default: undefined },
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
const pageSize = 50;
export async function deliveryStatus(page = 1, campaignPage = 1) {
    const summary = 'subject state count excluded providerId updatedAt';
    const [failed, uncertain, recent, recipients] = await Promise.all([
        EmailJob.find({ attempts: { $gt: 0 }, deliveredAt: { $exists: false } })
            .select('subject attempts uncertain lastError updatedAt deliveryKey')
            .sort({ uncertain: -1, updatedAt: 1, _id: 1 }).skip((page - 1) * pageSize).limit(pageSize + 1),
        Campaign.find({ state: 'uncertain' }).sort({ updatedAt: 1, _id: 1 })
            .skip((campaignPage - 1) * pageSize).limit(pageSize + 1).select(summary),
        Campaign.find({ state: { $ne: 'uncertain' } }).sort({ createdAt: -1, _id: -1 }).limit(25).select(summary),
        audience(),
    ]);
    return {
        failed: failed.slice(0, pageSize),
        campaigns: [...uncertain.slice(0, pageSize), ...recent],
        eligible: recipients.length,
        pagination: { page, hasMore: failed.length > pageSize, campaignPage, hasMoreCampaigns: uncertain.length > pageSize },
    };
}
router.get('/status', async (req, res) => {
    const data = await deliveryStatus(Number(req.query.page ?? 1), Number(req.query.campaignPage ?? 1));
    res.json({ data });
});
router.post('/retry/:id', requireCsrf, async (req, res) => {
    await retryEmail(String(req.params.id));
    res.json({ success: true });
});
export async function resolveDelivery(id: string, body: unknown, actor: mongoose.Types.ObjectId) {
    const input = z.strictObject({
        kind: z.enum(['email', 'campaign']), outcome: z.enum(['accepted', 'not-sent']),
        evidence: z.string().trim().min(8).max(500), updatedAt: z.iso.datetime(),
    }).safeParse(body);
    if (!input.success) throw new AppError('Include the provider check and its reference.', 400);
    const { kind, outcome, evidence, updatedAt } = input.data;
    const decision = { actor, outcome, evidence, at: new Date() };
    const guard = { _id: id, updatedAt: new Date(updatedAt), claim: { $exists: false },
        $or: [{ lockedUntil: { $exists: false } }, { lockedUntil: { $lte: new Date() } }] };
    const accepted = outcome === 'accepted';
    const result = kind === 'campaign'
        ? await Campaign.updateOne({ ...guard, state: 'uncertain' }, {
            $set: { state: accepted ? 'accepted' : 'queued' }, $push: { decisions: decision },
        })
        : await EmailJob.updateOne({ ...guard, uncertain: true, deliveredAt: { $exists: false } }, {
            $set: { uncertain: false, ...(accepted ? { deliveredAt: new Date() } : { nextAttemptAt: new Date(), attempts: 0 }) },
            $unset: { dispatchStartedAt: 1, lastError: 1, lockedUntil: 1 }, $push: { decisions: decision },
        });
    if (!result.modifiedCount) throw new AppError('Delivery has changed. Refresh before reviewing.', 409);
}
router.post('/resolve/:id', requireCsrf, async (req, res) => {
    await resolveDelivery(String(req.params.id), req.body, req.user!._id);
    res.json({ success: true });
});

export function snapshotAudience(addresses: string[]) {
    return [...new Set(addresses.map(fingerprint))];
}
export function eligibleSubset(confirmed: string[], addresses: string[]) {
    const targets = new Set(confirmed);
    return [...new Set(addresses)].filter(email => targets.has(fingerprint(email)));
}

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
    const audienceHashes = snapshotAudience(await audience());
    const draft = await Campaign.findOneAndUpdate(
        { key: parsed.data.key },
        { $setOnInsert: { ...parsed.data, actor: req.user!._id, state: 'draft', preview: randomUUID(), audienceHashes, count: audienceHashes.length } },
        { upsert: true, returnDocument: 'after' },
    );
    if (!draft || !draft.actor?.equals(req.user!._id) || !draft.preview || draft.body !== parsed.data.body || draft.subject !== parsed.data.subject)
        throw new AppError('Draft changed', 409);
    res.json({ data: { _id: draft._id, subject: draft.subject, body: draft.body, count: draft.count,
        preview: draft.preview, state: draft.state } });
});
router.post('/campaigns/:id/send', requireCsrf, async (req, res) => {
    if (req.body?.confirm !== true || !z.uuid().safeParse(req.body.preview).success) throw new AppError('Confirm this campaign', 400);
    if (
        !env.BREVO_API_KEY ||
        !env.BREVO_SENDER_EMAIL ||
        Number(env.BREVO_FOLDER_ID) < 1 ||
        !Number.isSafeInteger(Number(env.BREVO_FOLDER_ID))
    )
        throw new AppError('Configure Brevo sender and a valid campaign folder before sending offers', 503);
    const campaign = await Campaign.findOneAndUpdate(
        { _id: req.params.id, actor: req.user!._id, state: 'draft', preview: req.body.preview, count: { $gt: 0 } },
        { $set: { state: 'queued' } },
        { returnDocument: 'after' },
    );
    if (!campaign) throw new AppError('Campaign already submitted or unavailable', 409);
    res.json({ data: { _id: campaign._id, state: campaign.state, count: campaign.count } });
});
export async function dispatchCampaign() {
    // Never resend a campaign whose last provider response was lost.
    await Campaign.updateMany(
        { state: 'sending', $or: [{ lockedUntil: { $lte: new Date() } },
            { lockedUntil: { $exists: false }, updatedAt: { $lt: new Date(Date.now() - 3600000) } }] },
        { $set: { state: 'uncertain' }, $unset: { claim: 1, lockedUntil: 1 } },
    );
    if (workerControl.stopping) return;
    const claim = randomUUID();
    const deadline = () => new Date(Date.now() + 300000);
    const job = await Campaign.findOneAndUpdate(
        { state: 'queued' },
        { $set: { state: 'sending', claim, lockedUntil: deadline() }, $inc: { attempts: 1 } },
        { returnDocument: 'after' },
    ).select('+audienceHashes');
    if (!job) return;
    observeItem(job.createdAt);
    const guard = { _id: job._id, state: 'sending', claim };
    async function progress(values: Record<string, unknown> = {}, final = false) {
        const changed = await Campaign.updateOne({ ...guard, lockedUntil: { $gt: new Date() } },
            final ? { $set: values, $unset: { claim: 1, lockedUntil: 1 } } : { $set: { ...values, lockedUntil: deadline() } });
        if (!changed.matchedCount) throw Error('Lost campaign claim');
    }
    try {
        const confirmed = new Set(job.audienceHashes);
        const recipients = eligibleSubset([...confirmed], await audience());
        job.excluded = confirmed.size - recipients.length;
        if (!recipients.length) {
            await progress({ state: 'empty', excluded: job.excluded }, true);
            return;
        }
        const shop = await getSiteSettingsSingleton();
        const list = await brevo('/contacts/lists', { folderId: Number(env.BREVO_FOLDER_ID), name: 'Offer ' + job.id });
        if (!Number.isSafeInteger(list.id)) throw Error('unknown outcome');
        await progress({ listId: list.id });
        let renew = Date.now() + 60000;
        for (const email of recipients) {
            if (Date.now() >= renew) {
                await progress();
                renew = Date.now() + 60000;
            }
            await brevo('/contacts', { email, listIds: [list.id], updateEnabled: true });
            // Read the provider's current marketing blocklist without resetting it on upsert.
            const contact = await brevo('/contacts/' + encodeURIComponent(email));
            if (typeof contact.emailBlacklisted !== 'boolean') throw Error('Contact status unavailable');
            if (contact.emailBlacklisted) await suppress(email);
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
        await progress({ providerId: draft.id });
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
            await progress({ excluded: job.excluded });
            await brevo('/emailCampaigns/' + draft.id + '/sendNow', {});
            job.state = 'accepted';
        }
    } catch (error) {
        job.state = error instanceof Error && error.message === 'unknown outcome' ? 'uncertain' : 'failed';
        retryEvent(job.state === 'uncertain' ? 'CAMPAIGN_UNCERTAIN' : 'CAMPAIGN_FAILED');
    }
    await progress({ state: job.state, excluded: job.excluded }, true);
}
export default router;
