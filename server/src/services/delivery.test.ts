import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { Campaign, eligibleSubset, snapshotAudience, resolveDelivery, dispatchCampaign } from '../routes/mail';
import { deliverPendingEmails, retryEmail, uncertainDelivery } from './communications';
import EmailJob from '../models/EmailJob';
import Customer from '../models/Customer';
import mongoose from 'mongoose';
import SiteSettings from '../models/SiteSettings';
import { serverEnvironment as env } from '../config/env';

test('a campaign can only shrink its original selection despite substitution, withdrawals and new signups', () => {
    const selected = snapshotAudience(['a', 'b', 'b']);
    assert.equal(selected.length, 2);
    assert.deepEqual(eligibleSubset(selected, ['c', 'b']), ['b']);
    assert.deepEqual(eligibleSubset(selected, ['c', 'b', 'b', 'a']), ['b', 'a']);
    assert.deepEqual(eligibleSubset(selected, []), []);
});

test('campaign dispatch removes suppressed addresses, fences the send and holds a lost response', async t => {
    const audience = ['a@example.org', 'b@example.org', 'new@example.org'];
    const job = { _id: new Types.ObjectId(), id: 'job', subject: 'Offer', body: 'Message', state: 'queued',
        audienceHashes: snapshotAudience(['a@example.org', 'b@example.org', 'gone@example.org']), excluded: 0 };
    let attempts = 0, claim = '', expired = false;
    t.mock.method(Campaign, 'updateMany', async () => {
        if (expired && job.state === 'sending') job.state = 'uncertain';
    });
    t.mock.method(Campaign, 'findOneAndUpdate', (_where: unknown, update: { $set: {claim: string} }) => {
        const found = job.state === 'queued';
        if (found) { job.state = 'sending'; claim = update.$set.claim; }
        return { select: () => found ? job : null };
    });
    t.mock.method(Campaign, 'updateOne', async (where: { claim: string }, update: { $set: object }) => {
        if (where.claim !== claim || expired) return { matchedCount: 0 };
        Object.assign(job, update.$set);
        return { matchedCount: 1 };
    });
    t.mock.method(Customer, 'find', () => ({ distinct: () => audience }));
    t.mock.method(Customer, 'updateMany', async () => {});
    const suppression = mongoose.models.MailSuppression;
    const blocked: string[] = [];
    t.mock.method(suppression, 'find', () => ({ distinct: () => blocked }));
    t.mock.method(suppression, 'updateOne', async (filter: {email: string}) => blocked.push(filter.email));
    t.mock.method(SiteSettings, 'findOne', async () => ({ shopName: 'Studio' }));
    const key = env.BREVO_API_KEY;
    env.BREVO_API_KEY = 'fake';
    const contacts: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: string, opts: {body?: string}) => {
        const data = JSON.parse(opts.body || '{}');
        if (url.endsWith('/contacts/lists')) return Response.json({ id: 1 });
        if (url.endsWith('/contacts')) { contacts.push(data.email); return new Response(null, {status:204}); }
        if (url.endsWith('/emailCampaigns')) return Response.json({ id: 2 });
        if (url.endsWith('/contacts/remove')) return Response.json({ contacts: { success: data.emails } });
        if (url.endsWith('/sendNow')) { attempts++; throw Error('timeout'); }
        return Response.json({ emailBlacklisted: url.includes('b%40example') });
    });
    try {
        await Promise.all([dispatchCampaign(), dispatchCampaign()]);
        await dispatchCampaign();
        assert.equal(attempts, 1);
        assert.deepEqual(contacts, audience.slice(0, 2));
        assert.deepEqual(blocked, ['b@example.org']);
        assert.equal(job.excluded, 2);
        assert.equal(job.state, 'uncertain');
        expired = true;
        job.state = 'sending';
        await dispatchCampaign();
        assert.equal(job.state, 'uncertain');
        assert.equal(attempts, 1);
    } finally { env.BREVO_API_KEY = key; }
});

test('SMTP disconnect or lost provider response requires evidence, expired sends cannot be reclaimed', async t => {
    assert.equal(uncertainDelivery(Error('disconnect'), true, true), true);
    assert.equal(uncertainDelivery({ responseCode: 550 }, true, true), false);
    assert.equal(uncertainDelivery(Error('unknown outcome'), true, false), true);
    assert.equal(uncertainDelivery(Error('Provider rejected request'), true, false), false);
    assert.equal(uncertainDelivery(Error('unconfigured'), false, true), false);
    let uncertain = false;
    t.mock.method(EmailJob, 'updateMany', async (where: any, update: any) => {
        assert.equal(where.dispatchStartedAt.$exists, true);
        assert.ok(where.lockedUntil.$lte instanceof Date);
        uncertain = update.$set.uncertain;
    });
    t.mock.method(EmailJob, 'find', (filter: any) => {
        assert.equal(filter.dispatchStartedAt.$exists, false);
        assert.equal(filter.uncertain.$ne, true);
        return { sort() { return this; }, limit() { return this; }, select() { return this; }, lean: () => [] };
    });
    await deliverPendingEmails();
    assert.ok(uncertain);
    const actor = new Types.ObjectId();
    for (const kind of ['campaign', 'email']) {
        for (const outcome of ['accepted', 'not-sent']) {
            let changed = false;
            const row = { kind, updatedAt: new Date().toISOString(), outcome, evidence: 'Ticket 123 confirmed' };
            const mock = t.mock.method(kind === 'campaign' ? Campaign : EmailJob, 'updateOne', async (filter: any, update: any) => {
                if (filter.uncertain?.$ne) return { modifiedCount: 0 };
                assert.equal(filter.claim.$exists, false);
                assert.equal(filter.updatedAt.toISOString(), row.updatedAt);
                assert.equal(update.$push.decisions.actor, actor);
                assert.equal(update.$push.decisions.evidence, row.evidence);
                if (changed) return { modifiedCount: 0 };
                changed = true;
                if (kind === 'campaign') assert.equal(update.$set.state, outcome === 'accepted' ? 'accepted' : 'queued');
                else assert.equal(Boolean(update.$set.deliveredAt), outcome === 'accepted');
                return { modifiedCount: 1 };
            });
            if (kind === 'email') await assert.rejects(retryEmail('job'), { statusCode: 409 });
            await assert.rejects(resolveDelivery('job', { ...row, evidence: '' }, actor), { statusCode: 400 });
            const results = await Promise.allSettled([1, 2].map(() => resolveDelivery('job', row, actor)));
            assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
            mock.mock.restore();
        }
    }
});
