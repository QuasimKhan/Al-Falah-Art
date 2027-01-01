import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import type { RequestHandler } from 'express';
import Order, { type IOrder } from '../models/Order';
import type { IEnquiry } from '../models/Enquiry';
import Customer from '../models/Customer';
import Enquiry from '../models/Enquiry';
import Payment from '../models/Payment';
import Proof from '../models/Proof';
import GatewayEvent from '../models/GatewayEvent';
import StockReservation from '../models/StockReservation';
import InventoryItem from '../models/InventoryItem';
import EmailJob from '../models/EmailJob';
import { listCustomers, getCustomerProfile, getAdminMetrics } from './customerController';
import { completeOrder, listMyOrders } from './orderController';
import { operations } from './recoveryController';
import { createOrderPayment } from './orderPaymentController';
import { paymentPage, salesTotals } from '../services/paymentReporting';
import { records, csv } from '../services/records';

function query<T>(data: T) {
    return {
        skip(){return this;}, select() { return this; }, limit() { return this; }, session() { return this; }, sort() { return this; },
        lean() { return data; }, then(resolve: (v: T) => unknown) { return resolve(data); },
    };
}
async function* stream<T>(data: T[]) { yield* data; }

test('one fixture agrees across customer views, checkout, completion, operations, filters and export', async t => {
    const _id = new Types.ObjectId(), customerId = new Types.ObjectId(), userId = new Types.ObjectId();
    const createdAt = new Date('2026-07-10T00:00:00Z');
    const order = {
        _id, customerId, userId, createdAt, state: 'READY_FOR_PICKUP', fulfillmentMode: 'pickup',
        priceSnapshot: { totalPaise: 100000, advancePaise: 50000, unitPricePaise: 100000,
            subtotalPaise: 100000, platformFeePaise: 0, discountPaise: 0, deliveryChargePaise: 0 },
        amountPaid: 100000, paymentStatus: 'Fully Paid', // intentionally stale
        orderNumber: 'A1', quantity: 1, productSnapshot: { productName: 'Poster', imageUrl: 'poster.jpg' },
        attachments: [], stateHistory: [],
    };
    const legacy = { _id, customerId, createdAt, status: 'Payment Confirmed', quantity: 1,
        pricingSnapshot: { unitPrice: 400, subtotal: 400, totalPayable: 400, advanceRequired: 200 } };
    const success = {
        _id: new Types.ObjectId(), customerId, enquiryId: _id, createdAt, amount: 400, currency: 'INR' as const,
        provider: 'legacy' as const, status: 'Success' as const, razorpayPaymentId: 'pay_legacy',
    };
    const online = {
        _id: new Types.ObjectId(), customerId, orderId: _id, createdAt, amountPaise: 100000, currency: 'INR' as const,
        provider: 'razorpay' as const, status: 'verified' as const, razorpayPaymentId: 'pay_modern',
    };
    const payments = [success] as (typeof online | typeof success)[];
    const sales = () => payments.map(p => ({ ...p,
        orders: 'orderId' in p ? [{ _id }] : [], enquiries: 'enquiryId' in p ? [{ _id }] : [] }));
    t.mock.method(Customer, 'find', () => query([{ _id: customerId }]));
    t.mock.method(Customer, 'findById', () => query({ _id: customerId }));
    t.mock.method(Order, 'find', () => query([order]));
    t.mock.method(Enquiry, 'find', () => query([legacy]));
    t.mock.method(Order, 'findOneAndUpdate', () => ({ ...order, save: async () => {} }));
    t.mock.method(Order, 'countDocuments', async () => 1);
    t.mock.method(Order, 'aggregate', async () => []);
    t.mock.method(Payment, 'find', (where: Record<string, unknown>) =>
        query(where.orderId ? payments.filter(p => 'orderId' in p) : payments));
    t.mock.method(Payment, 'aggregate', () => ({ cursor: () => stream(sales()) }));
    t.mock.method(Payment, 'findOne', () => query(null));
    t.mock.method(Payment, 'create', () => assert.fail('Must not collect a second payment'));
    t.mock.method(GatewayEvent, 'exists', () => query(null));
    for (const model of [GatewayEvent, StockReservation, EmailJob, Proof])
        t.mock.method(model, 'find', () => query([]));
    t.mock.method(InventoryItem, 'countDocuments', async () => 0);
    t.mock.method(mongoose.connection, 'transaction', (run: (s: object) => Promise<unknown>) => run({}));

    async function invoke(handler: RequestHandler) {
        let data;
        await handler({
            user: { _id: userId }, params: { id: String(handler === getCustomerProfile ? customerId : _id) },
            query: { month: '2026-07' }, body: { collectionConfirmed: true, purpose: 'balance' },
            get: () => 'test-key-checkout',
        } as never, { json(response: { data: unknown }) { data = response.data; } } as never,
        error => { throw error; });
        return data as any;
    }
    await assert.rejects(invoke(completeOrder), /Settle the full/);
    for (const paid of [0, 100000]) {
        if (paid) payments.push(online);
        const list = (await invoke(listCustomers))[0], detail = await invoke(getCustomerProfile);
        for (const view of [list, detail]) {
            assert.equal(view.settledPaise, paid);
            assert.equal(view.duesPaise, 100000 - paid);
        }
        const mine = (await invoke(listMyOrders))[0];
        assert.equal(mine.paymentSummary.outstandingPaise, list.duesPaise);
        assert.equal((await invoke(operations)).revenue, 40000 + paid);
        assert.equal((await invoke(getAdminMetrics)).settledRevenuePaise, 40000 + paid);
        const ids = await paymentPage(stream([order as unknown as IOrder]), 'Fully Paid', 0, 25);
        assert.deepEqual(ids, paid ? [_id] : []);
        const report = await records([order as unknown as IOrder, legacy as unknown as IEnquiry], {} as never, {} as never);
        assert.equal(report[0].summary.balanceDue, list.duesPaise);
        assert.equal(report[1].summary.amountPaid, 40000);
        assert.equal(report[1].summary.balanceDue, 0);
        assert.equal(String(csv(report, 'test')).split('pay_legacy').length, 2);
    }
    await assert.rejects(invoke(createOrderPayment), /No payment is due/);
    assert.equal((await invoke(completeOrder)).state, 'COMPLETED');
    const refunded = { ...online, orders: [{ _id }], enquiries: [], status: 'refunded' as const,
        refundedAt: new Date('2026-08-10T00:00:00Z') };
    const august = await salesTotals(stream([refunded]), { start: new Date('2026-08-01'), end: new Date('2026-09-01') });
    assert.equal(august.revenuePaise, -100000);
    const orphans = await salesTotals(stream([{ ...refunded, orders: [] }]));
    assert.equal(orphans.reviewCount, 1);
    assert.equal(orphans.revenuePaise, 0);
});
test('Indian month windows separate the last June millisecond from the first July settlement', async () => {
    const { businessMonth, monthWindow } = await import('../../../shared/businessTime.mjs');
    const july = monthWindow('2026-07')!, june = monthWindow('2026-06')!;
    assert.deepEqual(june.end, july.start);
    assert.equal(july.start.toISOString(), '2026-06-30T18:30:00.000Z');
    assert.equal(businessMonth(new Date(+july.start - 1)), '2026-06');
    assert.equal(businessMonth(july.start), '2026-07');
    assert.equal(monthWindow('2026-12')!.end.toISOString(), '2026-12-31T18:30:00.000Z');
    let invalid: unknown;
    await getAdminMetrics({ query: { month: '2026-13' } } as never, {} as never, e => { invalid = e; });
    assert.equal((invalid as { statusCode: number }).statusCode, 400);
    const orderId = new Types.ObjectId();
    const paid = [-1, 0, 900000].map((delta, i) => ({
        orderId, orders: [{ _id: orderId }], enquiries: [], _id: new Types.ObjectId(),
        provider: 'razorpay' as const, amountPaise: (i + 1) * 100, currency: 'INR' as const, status: 'verified' as const,
        razorpayPaymentId: 'pay_' + i, verifiedAt: new Date(+july.start + delta), createdAt: june.start,
    }));
    assert.equal((await salesTotals(stream(paid), june)).revenuePaise, 100);
    assert.equal((await salesTotals(stream(paid), july)).revenuePaise, 500);
});
test('export scope, order and limit match preview for every output format', async t => {
    const { selectRecords } = await import('../services/recordSelection');
    const { default: Product } = await import('../models/Product');
    const related = () => ({ session() { return this; }, distinct: async () => [] });
    t.mock.method(Customer, 'find', related);
    t.mock.method(Product, 'find', related);
    const session = {} as never;
    let count = 500, version = 1;
    const find = (legacy: boolean) => (filter: { $or?: Record<string, RegExp>[]; state?: object; status?: object }) => {
        if (filter.$or) {
            assert.ok(filter.$or[0]['recordSnapshot.customer.name'].test('A+B'));
            assert.deepEqual(legacy ? filter.status : filter.state,
                { $in: legacy ? ['Under Review'] : ['PRINTING', 'QUALITY_CHECK'] });
        }
        return {
            session() { return this; },
            sort(value: object) { assert.deepEqual(value, { createdAt: -1, _id: -1 }); return this; },
            limit(n: number) {
                return Array.from({ length: Math.min(n, legacy ? 1 : count) }, (_, i) => ({
                    _id: (legacy ? 'legacy-' : 'order-') + i, get: () => version, ...(legacy ? {} : { state: 'PRINTING' }),
                }));
            },
        };
    };
    t.mock.method(Order, 'find', find(false));
    t.mock.method(Enquiry, 'find', find(true));
    const input = { scope: 'orders', state: 'PRINTING,QUALITY_CHECK', q: 'A+B' };
    const { preview } = await selectRecords({ ...input, preview: '1' }, session);
    assert.equal(preview.count, 500);
    for (const format of ['print', 'csv', 'pdf']) {
        const { selected } = await selectRecords({ ...input, format, selection: preview.selection }, session);
        assert.deepEqual(selected.map(job => job._id), Array.from({ length: count }, (_, i) => 'order-' + i));
        const legacy = await selectRecords({ scope: 'enquiries', q: 'A+B', state: 'Under Review', format }, session);
        assert.deepEqual(legacy.selected.map(job => job._id), ['legacy-0']);
    }
    version++;
    await assert.rejects(selectRecords({ ...input, selection: preview.selection }, session), /changed/);
    assert.equal((await selectRecords({ scope: 'all', preview: '1' }, session)).preview.overLimit, true);
    await assert.rejects(selectRecords({ scope: 'all' }, session), /500/);
    count = 0;
    assert.equal((await selectRecords({ preview: '1' }, session)).preview.count, 0);
    await assert.rejects(selectRecords({}, session), /No matching/);
});
test('local mail sink resolves HTML and text to public receipt HTML, customer proof and staff destinations', async t => {
    const { renderMessage } = await import('../services/mail');
    const { default: routes } = await import('../routes/records');
    const { default: SiteSettings } = await import('../models/SiteSettings');
    const { default: express } = await import('express');
    const { once } = await import('node:events');
    const job = {
        _id: new Types.ObjectId(), orderNumber: 'A+B', trackingToken: 'x'.repeat(48), quantity: 1,
        state: 'PRINTING', productSnapshot: { productName: 'Card' }, stateHistory: [], createdAt: new Date(),
        priceSnapshot: { totalPaise: 500, advancePaise: 200, subtotalPaise: 500, platformFeePaise: 0,
            deliveryChargePaise: 0, discountPaise: 0, unitPricePaise: 500 }, recordSnapshot: { shop: { shopName: 'Studio' } },
    };
    t.mock.method(mongoose.connection, 'transaction', (run: (session: object) => unknown) => run({}));
    t.mock.method(SiteSettings, 'findOne', () => ({}));
    t.mock.method(Order, 'findOne', ({ trackingToken }: { trackingToken: string }) => query(trackingToken === job.trackingToken ? job : null));
    t.mock.method(Enquiry, 'findOne', () => query(null));
    for (const model of [Order, Enquiry]) t.mock.method(model, 'findById', () => job);
    for (const model of [GatewayEvent, Proof, Payment]) t.mock.method(model, 'find', () => query([]));
    const listener = express().use('/api/v1/records', routes).listen(0, '127.0.0.1');
    t.after(() => { listener.close(); });
    await once(listener, 'listening');
    const bound = listener.address();
    assert.ok(bound && typeof bound === 'object');
    const CLIENT_URL = 'https://web.example';
    for (const apiOrigin of [CLIENT_URL, 'https://api.example']) {
        const sink = (admin: boolean, legacy: boolean) => renderMessage(
            { jobId: job._id, admin, legacy, subject: 'Your proof is ready' } as never, { CLIENT_URL, apiOrigin });
        const receipt = apiOrigin + '/api/v1/records/receipt/' + job.trackingToken;
        for (const legacy of [false, true]) {
            const owner = await sink(false, legacy), staff = await sink(true, legacy);
            for (const body of [owner.html, owner.text]) {
                assert.ok(body.includes(receipt));
                assert.ok(body.includes(CLIENT_URL + '/track/' + job.trackingToken));
                assert.equal(body.includes(CLIENT_URL + '/account/orders/' + job._id), !legacy);
            }
            for (const body of [staff.html, staff.text]) {
                assert.ok(body.includes(CLIENT_URL + (legacy ? '/admin/enquiry/' + job._id : '/admin/orders?q=A%2BB')));
                assert.ok(!body.includes(job.trackingToken));
            }
        }
        const response: globalThis.Response = await fetch('http://127.0.0.1:' + bound.port + new URL(receipt).pathname);
        assert.equal(response.status, 200);
        assert.match(response.headers.get('content-type')!, /text\/html/);
        assert.match(await response.text(), /Order receipt/);
    }
});
