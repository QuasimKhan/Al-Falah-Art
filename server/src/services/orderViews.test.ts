import test from 'node:test';
import assert from 'node:assert/strict';
import type { RequestHandler } from 'express';
import { customerView, detailView, proofView, summaryView, trackingView } from './orderViews';
import { getReferenceAccessUrl } from '../controllers/orderController';
import { getProofAccessUrl } from '../controllers/proofController';
import Order from '../models/Order';
import Proof from '../models/Proof';
import { privateCloudinary } from '../config/cloudinary';

const file = { storageKey: 'secret', originalName: 'poster.jpg', mimeType: 'image/jpeg', sizeBytes: 10 };
const job = {
    _id: 'job', __v: 4, state: 'PRINTING', createdAt: new Date(), orderNumber: 'SO123',
    requestFingerprint: 'secret', idempotencyKey: 'secret', queuedUpdates: ['secret'], userId: 'secret',
    productSnapshot: { productId: 'p', productName: 'Poster', imageUrl: '/photo.jpg', internal: 'secret' },
    priceSnapshot: { totalPaise: 100, internal: 'secret' }, quantity: 2,
    stateHistory: [{ toState: 'PRINTING', actorId: 'secret' }],
    attachments: [file], trackingToken: 'private-link', customerId: { name: 'Current', internal: 'secret' },
    recordSnapshot: { shop: { shopName: 'shop' }, customer: { name: 'Original' } },
    designSourceSnapshot: { source: 'admin_template', template: { code: 'A', storageKey: 'secret' } },
};
const keys = (obj: object) => Object.keys(JSON.parse(JSON.stringify(obj))).sort().join(' ');

test('explicit guest, list, owner, proof, staff and profile views omit internal keys', () => {
    const staff = detailView(job, true), owner = detailView(job);
    const proof = proofView({ ...file, _id: 'proof', version: 1, uploadedBy: 'secret' });
    const customer = customerView({ ...job.customerId, addresses: [{ phone: 'a', internal: 'secret' }] }, true);
    assert.equal(keys(trackingView(job)), 'orderNumber priceSnapshot productId quantity status');
    assert.equal(keys(summaryView(job)), '_id createdAt orderNumber priceSnapshot productSnapshot quantity state');
    assert.equal(keys(owner), '_id attachments createdAt orderNumber priceSnapshot productSnapshot quantity recordSnapshot state stateHistory trackingToken');
    assert.equal(keys(staff), '__v _id attachments createdAt customerId designSourceSnapshot orderNumber priceSnapshot productSnapshot quantity recordSnapshot state stateHistory trackingToken');
    assert.equal(keys(proof), '_id mimeType originalName sizeBytes version');
    assert.equal(keys(customer), 'addresses name');
    assert.equal(keys(customerView({ ...job.customerId, addresses: [] })), 'addressCount name');
    assert.doesNotMatch(JSON.stringify([staff, owner, trackingView(job), customer, proof]), /secret|storageKey|actorId/);
    assert.doesNotMatch(JSON.stringify(owner), /Current|Original/);
    assert.match(JSON.stringify(staff), /Original/);
});

test('owner and staff get short-lived access only for a file on this order', async t => {
    let signed = 0;
    t.mock.method(privateCloudinary.utils, 'private_download_url', (_key: string, _type: string, options: { expires_at: number }) => {
        assert.ok(options.expires_at <= Date.now() / 1000 + 300);
        signed++;
        return 'https://signed.test/file';
    });
    t.mock.method(Order, 'findOne', (filter: { userId?: string }) => ({
        select: () => filter.userId && filter.userId !== 'owner' ? null : job,
    }));
    t.mock.method(Proof, 'findOne', async (filter: { orderId: string }) => filter.orderId === job._id ? file : null);
    for (const handler of [getReferenceAccessUrl, getProofAccessUrl] as RequestHandler[]) {
        const invoke = async (id: string, role: string) => {
            let data;
            await handler({ params: { id: job._id, proofId: 'proof', index: '0' }, user: { _id: id, role }, query: {} } as never,
                { set() { return this; }, json(body: object) { data = body; } } as never, error => { throw error; });
            return data;
        };
        const before = signed;
        await assert.rejects(invoke('other', 'customer'), { statusCode: 404 });
        assert.equal(signed, before);
        for (const [id, role] of [['owner', 'customer'], ['staff', 'admin']])
            assert.deepEqual(await invoke(id, role), { success: true, data: { url: 'https://signed.test/file', expiresInSeconds: 300 } });
    }
    assert.equal(signed, 4);
});
test('two renewals of either record type have one winner, a token-free audit and fresh future links', async t => {
    const { renewTracking } = await import('./trackingRenewal');
    const { renderMessage } = await import('./mail');
    const { default: Enquiry } = await import('../models/Enquiry');
    for (const legacy of [false, true]) {
        const model = legacy ? Enquiry : Order;
        const record = { ...job, trackingToken: 'old-tracking-token' };
        const audit: unknown[] = [];
        t.mock.method(model, 'findOneAndUpdate', (filter: { __v: number }, update: {
            $set: { trackingToken: string }; $push: { trackingRenewals: object }; $inc: { __v: number }
        }) => {
            assert.deepEqual(Object.keys(update).sort(), ['$inc', '$push', '$set']);
            if (record.__v !== filter.__v) return null;
            record.__v += update.$inc.__v;
            record.trackingToken = update.$set.trackingToken;
            audit.push(update.$push.trackingRenewals);
            return record;
        });
        t.mock.method(model, 'findById', () => record);
        const rotate = () => renewTracking(job._id, { legacy, expectedVersion: job.__v }, 'staff');
        const race = await Promise.allSettled([rotate(), rotate()]);
        assert.equal(race.filter(r => r.status === 'fulfilled').length, 1);
        assert.equal(race.find(r => r.status === 'rejected')?.reason.statusCode, 409);
        assert.equal(audit.length, 1);
        assert.match(JSON.stringify(audit), /staff/);
        assert.ok(!JSON.stringify(audit).includes(record.trackingToken));
        const mail = await renderMessage({ jobId: job._id, legacy, subject: 'Update' } as never);
        assert.ok(mail.text.includes('/track/' + record.trackingToken));
        assert.ok(mail.text.includes('/records/receipt/' + record.trackingToken));
        assert.ok(!mail.text.includes('old-tracking-token'));
    }
});
test('invalid historical tracking links are suppressed without losing carrier information', async () => {
    const { carrierDestination } = await import('../../../shared/carrier.mjs');
    assert.equal(carrierDestination(undefined), undefined);
    assert.equal(carrierDestination(' '), undefined);
    for (const trackingUrl of ['https://', 'https:///host', 'https://user:pw@site.test/', 'http://site.test', 'https://site.test/%ZZ']) {
        assert.equal(carrierDestination(trackingUrl), null);
        const tracking = detailView({ ...job, deliveryTracking: { trackingUrl, carrier: 'Post', trackingNumber: 'A1' } });
        assert.deepEqual(JSON.parse(JSON.stringify(tracking.deliveryTracking)), { carrier: 'Post', trackingNumber: 'A1' });
    }
    const url = 'https://site.test/track?number=A%20B%2BC';
    assert.equal(carrierDestination(url), url);
    assert.equal(detailView({ ...job, deliveryTracking: { trackingUrl: url } }).deliveryTracking?.trackingUrl, url);
});
