const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
module.exports = async ({ mongoose, admin, request, sale, job, provider, verify, one }) => {
    const { serverEnvironment: env } = require('../dist/config/env');
    const { deliverPendingEmails } = require('../dist/services/communications');
    const { dispatchCampaign, audience } = require('../dist/routes/mail');
    const { EmailJob, Customer, Campaign, Order, Payment } = mongoose.models;
    const saved = { ...env },
        real = global.fetch,
        mail = [],
        sent = [],
        contacts = [];
    let outcome = 'success',
        remove = '',
        draft = 101;
    const key = randomUUID();
    // Network is limited to this test server. All provider calls terminate here.
    global.fetch = async (url, options) => {
        if (String(url).startsWith('http://127.0.0.1:')) return real(url, options);
        assert.ok(String(url).startsWith('https://api.brevo.com/v3/'));
        if (options.method === 'GET' && String(url).includes('/contacts/'))
            return Response.json({ emailBlacklisted: outcome === 'blocked' });
        const data = JSON.parse(options.body);
        if (outcome === 'limit') return new Response('', { status: 429 });
        if (outcome === 'timeout') throw Error('never log ' + key);
        if (String(url).endsWith('/smtp/email')) {
            mail.push(data);
            return Response.json({ messageId: randomUUID() });
        }
        if (String(url).endsWith('/contacts/lists')) return Response.json({ id: ++draft });
        if (String(url).endsWith('/contacts')) {
            contacts.push(data.email);
            return new Response(null, { status: 204 });
        }
        if (String(url).endsWith('/emailCampaigns')) {
            assert.match(data.htmlContent, /unsubscribe/);
            if (remove) await Customer.updateMany({ email: remove }, { emailOptIn: false });
            return Response.json({ id: ++draft });
        }
        if (String(url).endsWith('/contacts/remove'))
            return Response.json({ contacts: { success: outcome === 'syncFailure' ? [] : data.emails } });
        if (String(url).endsWith('/sendNow')) {
            sent.push(url);
            if (outcome === 'lost') throw Error('lost');
            return new Response(null, { status: 204 });
        }
        throw Error('Unexpected provider request');
    };
    try {
        Object.assign(env, { EMAIL_TRANSPORT: 'brevo', BREVO_API_KEY: undefined, SMTP_HOST: undefined });
        const first = await EmailJob.findOne().sort({ createdAt: 1 });
        await deliverPendingEmails(1);
        assert.ok((await EmailJob.findById(first._id)).lastError);
        Object.assign(env, {
            BREVO_API_KEY: key,
            BREVO_FOLDER_ID: '27',
            BREVO_SENDER_NAME: 'Studio',
            BREVO_SENDER_EMAIL: 'test@example.org',
        });
        await request('mail/retry/' + first.id, {}, admin);
        await Promise.all([deliverPendingEmails(200), deliverPendingEmails(200)]);
        const delivered = await EmailJob.countDocuments({ deliveredAt: { $exists: true } });
        assert.equal(delivered, mail.length);
        assert.ok(delivered > 4);
        assert.equal(mail.filter((x) => x.subject === 'Payment confirmed · ' + job.orderNumber).length, 2);
        assert.ok(mail.some((x) => x.htmlContent.includes('Review the private proof')));
        assert.ok(mail.some((x) => x.htmlContent.includes('Estimated date updated')));
        assert.ok(mail.some((x) => x.subject.includes('Design approved')));
        assert.ok(mail.some((x) => x.subject.includes('Revision requested')));
        assert.ok(mail.every((x) => x.textContent && x.htmlContent && !x.htmlContent.includes(key)));
        const failed = await EmailJob.create({ subject: 'Timeout', text: 'Test', recipient: 'internal@example.org' });
        outcome = 'timeout';
        await deliverPendingEmails();
        const uncertain = await EmailJob.findById(failed.id);
        assert.equal(uncertain.uncertain, true);
        assert.ok(!uncertain.lastError.includes(key));
        await request('mail/retry/' + failed.id, {}, admin, 409);
        const throttled = await EmailJob.create({
            subject: 'Limit',
            text: 'Test',
            recipient: 'internal@example.org',
            attempts: 5,
        });
        outcome = 'limit';
        await deliverPendingEmails();
        assert.equal((await EmailJob.findById(throttled.id)).attempts, 6);
        assert.equal((await Order.findById(sale.id)).amountPaid, one.amount);
        const enroll = (email, phone) =>
            Customer.create({
                email,
                name: 'Test',
                phone,
                consentedEmail: email,
                consentedAt: new Date(),
                emailOptIn: true,
            });
        for (const [i, email] of ['a@example.org', 'b@example.org', 'a@example.org'].entries())
            await enroll(email, '855555550' + i);
        assert.equal((await audience()).length, 2);
        const campaign = async () => {
            const record = await request(
                'mail/campaigns',
                { subject: 'Offer', body: 'Internal test', key: randomUUID() },
                admin,
            );
            const path = 'mail/campaigns/' + record._id + '/send';
            await request(path, { confirm: false }, admin, 400);
            await request(path, { confirm: true, preview: record.preview }, admin);
            await request(path, { confirm: true, preview: record.preview }, admin, 409);
            return record._id;
        };
        outcome = 'success';
        const id = await campaign();
        remove = 'b@example.org';
        await dispatchCampaign();
        assert.equal(sent.length, 1);
        assert.equal((await Campaign.findById(id)).excluded, 1);
        assert.equal(contacts.filter((v) => v === 'a@example.org').length, 1);
        await enroll('c@example.org', '8555555511');
        remove = 'c@example.org';
        outcome = 'syncFailure';
        const blocked = await campaign();
        await dispatchCampaign();
        assert.equal((await Campaign.findById(blocked)).state, 'failed');
        assert.equal(sent.length, 1);
        outcome = 'lost';
        remove = '';
        const lost = await campaign();
        await dispatchCampaign();
        await dispatchCampaign();
        assert.equal((await Campaign.findById(lost)).state, 'uncertain');
        assert.equal(sent.length, 2);
        outcome = 'blocked';
        const suppressed = await campaign();
        await dispatchCampaign();
        assert.equal((await Campaign.findById(suppressed)).state, 'empty');
        assert.equal(sent.length, 2);
        assert.equal((await audience()).length, 0);
        provider.payments.fetch = async (pid) => ({
            id: pid,
            order_id: 'order_recovered',
            currency: 'INR',
            amount: one.amount,
            captured: true,
            status: 'captured',
        });
        await verify({ orderId: 'order_recovered' }, 'pay_late_again', {}, 409);
        assert.equal(await Payment.countDocuments({ orderId: sale.id, status: 'verified' }), 1);
        console.log('Mail retries, delivery isolation, campaign consent and uncertain outcomes passed');
    } finally {
        global.fetch = real;
        for (const key of Object.keys(env)) if (!(key in saved)) delete env[key];
        Object.assign(env, saved);
    }
};
