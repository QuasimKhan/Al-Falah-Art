import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import mongoose, { Types } from 'mongoose';
import { serverEnvironment } from '../config/env';
import { getRazorpayInstance } from '../config/razorpay';
import Order from '../models/Order';
import Enquiry from '../models/Enquiry';
import Payment from '../models/Payment';
import GatewayEvent from '../models/GatewayEvent';
import Coupon from '../models/Coupon';
import StockReservation from '../models/StockReservation';
import InventoryItem from '../models/InventoryItem';
import { changeAdminOrderState } from './orderController';
import { initializeCheckout, recordOfflinePayment, recoverOfflinePayment, reconcile, reconcilePending } from './orderPaymentController';
import { resolveCapture } from './recoveryController';
import { reserveCoupon } from '../services/couponRedemption';
import { releaseExpiredStockReservations } from '../services/stockReservations';
import { checkoutState, ledger } from '../services/finance';

function query<T>(data: T) {
    return {
        select() { return this; }, sort() { return this; }, limit() { return this; }, session() { return this; },
        lean() { return data; }, then(resolve: (v: T) => unknown) { return resolve(data); },
    };
}

function fixture(t: TestContext, expired = true, kind: 'legacy' | 'tracked' | 'untracked' = 'legacy') {
    Object.assign(serverEnvironment, { RAZORPAY_KEY_ID: 'fixture', RAZORPAY_KEY_SECRET: 'fixture',
        RAZORPAY_WEBHOOK_SECRET: 'fixture' });
    const provider = getRazorpayInstance();
    const actor = new Types.ObjectId();
    const order = new Order({ state: 'PENDING_ADVANCE', priceSnapshot: { totalPaise: 100000, advancePaise: 50000 },
        couponSnapshot: { code: 'LAST' } });
    const expiresAt = new Date(Date.now() + (expired ? -60000 : 60000));
    if (kind !== 'legacy') order.advanceExpiresAt = expiresAt;
    t.mock.method(Order, 'find', () => query(kind === 'legacy' ? [] : [order]));
    t.mock.method(Order, 'updateOne', async () => ({ matchedCount: 1 }));
    const payment = new Payment({ orderId: order._id, status: 'pending', amountPaise: 50000,
        razorpayOrderId: 'order_A', purpose: 'advance', verificationPending: true, createdAt: new Date(), expiresAt });
    const stock = { _id: new Types.ObjectId(), orderId: order._id, state: 'held', quantity: 1, expiresAt };
    const events: InstanceType<typeof GatewayEvent>[] = [];
    const effects: string[] = [];
    let next = Promise.resolve();
    // Deterministically exercise both serializations of the parent transaction.
    function transaction(run: (session: object) => Promise<void>) {
        const result = next.then(() => run({}));
        next = result.catch(() => {});
        return result;
    }
    t.mock.method(mongoose.connection, 'transaction', transaction);
    t.mock.method(mongoose, 'startSession', async () => ({ withTransaction: transaction, endSession() {} }));
    t.mock.method(Order, 'exists', () => query(order));
    t.mock.method(Order, 'findOneAndUpdate', async () => order);
    t.mock.method(Enquiry, 'findOneAndUpdate', async () => ({ _id: payment.enquiryId }));
    t.mock.method(Order.prototype, 'save', async () => order);
    t.mock.method(payment, 'save', async () => payment);
    t.mock.method(Payment, 'find', () => query([payment]));
    t.mock.method(Payment, 'findOne', () => query(payment));
    t.mock.method(Payment, 'findById', () => query(payment));
    t.mock.method(Payment, 'updateOne', async () => ({ matchedCount: 1 }));
    t.mock.method(Payment, 'updateMany', async (filter: { _id?: unknown }, changes: { $set: { debitClaim?: 'checking' } }) => {
        if (filter._id || payment.debitClaim || payment.status !== 'pending') return;
        effects.push('claim');
        payment.debitClaim = changes.$set.debitClaim;
    });
    t.mock.method(GatewayEvent, 'find', () => query(events));
    t.mock.method(GatewayEvent, 'findById', () => query(events.at(-1)));
    t.mock.method(GatewayEvent, 'exists', (f: { eventId?: string; paymentId?: string }) =>
        query(events.find(e => f.eventId ? f.eventId === e.eventId : f.paymentId === e.paymentId)));
    t.mock.method(GatewayEvent.prototype, 'save', async function(this: InstanceType<typeof GatewayEvent>) {
        if (!events.includes(this)) events.push(this);
    });
    t.mock.method(StockReservation, 'find', (filter: { orderManaged?: unknown }) =>
        query(kind !== 'untracked' && (!filter.orderManaged || kind === 'legacy') && stock.state === 'held' ? [stock] : []));
    const holdReview = t.mock.method(StockReservation, 'updateOne', async (
        filter: { state: string }, update: { $set: { failures: number } },
    ) => {
        if (stock.state !== filter.state) return { modifiedCount: 0 };
        Object.assign(stock, update.$set);
        return { modifiedCount: 1 };
    });
    t.mock.method(StockReservation, 'exists', () => query(kind !== 'untracked'));
    t.mock.method(StockReservation, 'findOne', () => query(kind === 'untracked' ? null : stock));
    t.mock.method(StockReservation, 'findOneAndUpdate', async (_: unknown, update: { $set: { state: string } }) => {
        if (stock.state !== 'held') return null;
        stock.state = update.$set.state;
        effects.push(stock.state);
        return stock;
    });
    t.mock.method(InventoryItem, 'updateOne', async () => { effects.push('inventory'); return { modifiedCount: 1 }; });
    t.mock.method(Coupon, 'updateOne', async () => { effects.push('coupon'); return { modifiedCount: 1 }; });
    const capture = { id: 'pay_A', order_id: 'order_A', currency: 'INR', status: 'captured',
        captured: true, amount: 50000, amount_refunded: 0 };
    let items: typeof capture[] = [];
    t.mock.method(provider.orders, 'fetchPayments', async () => ({ items }));
    t.mock.method(provider.orders, 'create', async () => assert.fail('Recovery must never create a charge'));
    const cancel = () => changeAdminOrderState({ user: { _id: actor }, params: { id: order.id },
        body: { toState: 'CANCELLED' } } as never, { json() {} } as never, err => { throw err; });
    return { order, payment, events, effects, actor, provider, cancel, holdReview, stock,
        capture: (id = 'pay_A', amount = 50000) => { items = [{ ...capture, id, amount }]; } };
}

test('a stale legacy hold on an advanced order goes to review without releasing inventory', async t => {
    const f = fixture(t);
    f.order.state = 'PRINTING';
    const now = new Date();
    await releaseExpiredStockReservations(now);
    assert.equal(f.holdReview.mock.callCount(), 1);
    const [guard, update] = f.holdReview.mock.calls[0].arguments;
    assert.deepEqual(guard, {
        _id: f.stock._id, orderId: f.order._id, state: 'held',
        expiresAt: f.stock.expiresAt, orderManaged: { $ne: true },
    });
    assert.deepEqual(update, { $set: { failures: 6, retryAt: now } });
    assert.equal(f.order.state, 'PRINTING');
    assert.equal(f.stock.state, 'held');
    assert.deepEqual(f.effects, []);
});

test('expiry and admin cancellation serialize one durable claim, stock release and coupon release', async t => {
    const f = fixture(t);
    await Promise.allSettled([releaseExpiredStockReservations(), f.cancel(), releaseExpiredStockReservations()]);
    assert.deepEqual(f.effects, ['claim', 'released', 'inventory', 'coupon']);
    assert.equal(f.order.state, 'CANCELLED');
    assert.equal(f.payment.debitClaim, 'checking');
    assert.equal(f.payment.status, 'pending');
    assert.equal(f.order.stateHistory.length, 1);
});

test('a timely capture wins a stale expiry scan and the reservation stays confirmed', async t => {
    const f = fixture(t, false);
    f.capture();
    await reconcile(f.payment);
    await Promise.allSettled([releaseExpiredStockReservations(new Date(Date.now() + 120000)), f.cancel()]);
    assert.deepEqual(f.effects, ['confirmed']);
    assert.equal(f.payment.status, 'verified');
    assert.equal(f.order.state, 'ARTWORK_REVIEW');
    assert.equal(f.order.amountPaid, 50000);
});

test('an empty provider page followed by a restart and late capture opens one review without a webhook', async t => {
    const f = fixture(t);
    await releaseExpiredStockReservations();
    await reconcile(f.payment);
    assert.equal(f.payment.debitClaim, 'checking');
    f.capture();
    let polls = 0;
    t.mock.method(Payment, 'findOneAndUpdate', async () => polls++ === 0 ? f.payment : null);
    await reconcilePending();
    await reconcile(f.payment);
    assert.equal(f.events.length, 1);
    assert.equal(f.events[0].outcome, 'review');
    assert.equal(String(f.events[0].attemptId), f.payment.id);
    assert.equal(f.payment.debitClaim, 'review');
    assert.equal(f.order.state, 'CANCELLED');
    assert.deepEqual(f.effects, ['claim', 'released', 'inventory', 'coupon']);
    const state = checkoutState(await ledger({ orderId: f.order._id }), f.order.state, 0);
    assert.ok(state.paymentReview && !state.paymentRetryAllowed);
});

for (const extra of [false, true]) {
    test(extra ? 'an extra capture refund leaves credited cash intact' : 'an unallocated refund retires only the reviewed attempt', async t => {
        const f = fixture(t, false);
        if (extra) {
            // Two captures on the same gateway order in a single provider response.
            t.mock.method(f.provider.orders, 'fetchPayments', async () => ({ items: [
                { id: 'pay_A', order_id: 'order_A', amount: 50000, currency: 'INR', status: 'captured', captured: true },
                { id: 'pay_extra', order_id: 'order_A', amount: 40000, currency: 'INR', status: 'captured', captured: true },
            ] }));
        } else f.capture('pay_extra', 40000);
        await reconcile(f.payment);
        const event = f.events.at(-1)!;
        assert.equal(event.outcome, 'review');
        if (extra) assert.equal(event.reason, 'Amount mismatch');
        assert.equal(checkoutState(await ledger({ orderId: f.order._id }), 'Awaiting Payment', 50000).paymentRetryAllowed, false);
        let amount_refunded = 5000;
        t.mock.method(f.provider.payments, 'fetch', async () => ({ id: 'pay_extra', order_id: 'order_A',
            currency: 'INR', status: 'refunded', captured: true, amount: 40000, amount_refunded }));
        await assert.rejects(resolveCapture(String(event._id), f.actor), /Full refund/);
        assert.equal(event.outcome, 'review');
        amount_refunded = 40000;
        await resolveCapture(String(event._id), f.actor);
        await resolveCapture(String(event._id), f.actor);
        assert.equal(event.outcome, 'refunded');
        const result = await ledger({ orderId: f.order._id });
        assert.equal(result.paid, extra ? 50000 : 0);
        assert.equal(f.payment.razorpayPaymentId, extra ? 'pay_A' : undefined);
        assert.equal(f.payment.status, extra ? 'verified' : 'failed');
        assert.equal(f.payment.verificationPending, false);
        const state = checkoutState(result, 'Awaiting Payment', 50000);
        assert.equal(state.reviewedCaptureRefunded, true);
        assert.equal(state.paymentRetryAllowed, true);
        assert.equal(checkoutState(result, 'CANCELLED', 0).paymentRetryAllowed, false);
    });
}

test('admin lookup returns a minimal counter receipt and retries keep the original fingerprint', async t => {
    const f = fixture(t);
    const key = 'counter-payment-0001';
    const prior = new Payment({ orderId: f.order._id, provider: 'offline', method: 'cash', status: 'verified',
        amountPaise: 20000, idempotencyKey: key, recordedBy: f.actor, verifiedAt: new Date() });
    t.mock.method(Payment, 'findOne', (filter: { idempotencyKey?: string }) =>
        query(filter.idempotencyKey === key ? prior : null));
    t.mock.method(Payment, 'create', () => assert.fail('Must not record twice'));
    let data;
    const req = { params: { id: f.order.id }, get: () => key, user: { _id: f.actor },
        body: { amountPaise: 20000, method: 'cash' } };
    const res = { set() { return this; }, status() { return this; }, json(response: { data: unknown }) { data = response.data; } };
    const next = (err: unknown) => { throw err; };
    await recoverOfflinePayment(req as never, res as never, next);
    assert.deepEqual(data, { id: prior.id, method: 'cash', amountPaise: 20000, verifiedAt: prior.verifiedAt });
    await recordOfflinePayment(req as never, res as never, next);
    assert.deepEqual(data, { id: prior.id, method: 'cash', amountPaise: 20000, verifiedAt: prior.verifiedAt });
    req.body.amountPaise++;
    await assert.rejects(recordOfflinePayment(req as never, res as never, next), /reference was already used/);
});

for (const status of ['pending', 'Pending'] as const) {
    test(status + ' safely expires once after provider confirmation and blocks missing evidence', async t => {
        const f = fixture(t);
        f.payment.status = status;
        f.payment.verificationPending = false;
        await reconcile(f.payment);
        assert.equal(f.payment.status, 'failed');
        await reconcile(f.payment);
        assert.equal(f.payment.status, 'failed');
        const legacy = new Payment({ enquiryId: new Types.ObjectId(), amount: 12, status, createdAt: new Date() });
        await assert.rejects(initializeCheckout(legacy, false), /previous payment/);
        t.mock.method(f.provider.orders, 'all', async () => ({ items: [] }));
        await assert.rejects(reconcile(legacy), /ambiguous/);
        assert.equal(legacy.status, status);
    });
    test(status + ' reconciles a confirmed capture only once', async t => {
        const f = fixture(t, false);
        f.payment.status = status;
        f.capture();
        await reconcile(f.payment);
        await reconcile(f.payment);
        assert.equal(f.payment.status, 'verified');
        assert.equal(f.events.length, 1);
        assert.equal(f.order.amountPaid, 50000);
    });
}

for (const kind of ['tracked', 'untracked'] as const) {
    test(kind + ' last coupon can be claimed once, released once on expiry, then reused', async t => {
        const f = fixture(t, true, kind);
        let used = 0;
        const coupon = { _id: new Types.ObjectId(), code: 'LAST', discountType: 'fixed' as const, discountValue: 25,
            minimumSubtotalPaise: 0, isActive: true, validFrom: new Date(0), validUntil: new Date('2099-01-01'),
            maxRedemptions: 1 };
        t.mock.method(Coupon, 'findOne', () => query({ ...coupon, redemptionCount: used }));
        t.mock.method(Coupon, 'updateOne', async (filter: { redemptionCount: { $eq: number; $lt: number } },
            changes: { $inc: { redemptionCount: number } }) => {
            if (changes.$inc.redemptionCount < 0) used--;
            else if (filter.redemptionCount.$eq === used && used < filter.redemptionCount.$lt) used++;
            else return { modifiedCount: 0 };
            return { modifiedCount: 1 };
        });
        const attempt = () => reserveCoupon({ couponSnapshot: coupon, subtotalPaise: 100, discountPaise: 25 } as never, {} as never);
        const attempts = await Promise.allSettled([attempt(), attempt()]);
        assert.equal(attempts.filter(a => a.status === 'fulfilled').length, 1);
        assert.equal(used, 1);
        await Promise.all([releaseExpiredStockReservations(), releaseExpiredStockReservations()]);
        assert.equal(used, 0);
        assert.equal(f.order.state, 'CANCELLED');
        assert.equal(f.payment.debitClaim, 'checking');
        assert.equal(f.effects.filter(e => e === 'inventory').length, Number(kind === 'tracked'));
        await attempt();
        assert.equal(used, 1);
    });
    test(kind + ' expiry protects a verified receipt and a zero advance from a stale scan', async t => {
        const f = fixture(t, false, kind);
        f.order.priceSnapshot.advancePaise = 0;
        await releaseExpiredStockReservations(new Date(Date.now() + 120000));
        assert.equal(f.effects.length, 0);
        f.order.priceSnapshot.advancePaise = 50000;
        f.capture();
        await reconcile(f.payment);
        await releaseExpiredStockReservations(new Date(Date.now() + 120000));
        assert.equal(f.effects.includes('coupon'), false);
        assert.equal(f.order.state, 'ARTWORK_REVIEW');
    });
}

test('untracked late capture before expiry worker is held for review', async t => {
    const f = fixture(t, true, 'untracked');
    f.capture();
    await reconcile(f.payment);
    assert.equal(f.events[0].outcome, 'review');
    await releaseExpiredStockReservations();
    assert.equal(f.order.state, 'PENDING_ADVANCE');
    assert.deepEqual(f.effects, []);
});

import { createHmac } from 'node:crypto';
import { settleRazorpayWebhook, verifyPayment } from './orderPaymentController';

for (const modern of [true,false]) test((modern ? 'order' : 'enquiry') +
    ' settles verification, both captures and provider retries once, then reconciles the remaining balance', async t => {
    const f = fixture(t,false,'tracked');
    f.order.userId = f.actor;
    f.order.fulfillmentMode = 'pickup';
    const enquiry = new Enquiry({ status:'Awaiting Payment', pricingSnapshot:{totalPayable:1000,advanceRequired:500} });
    const parent = modern ? f.order : enquiry;
    const scope = modern ? {orderId:f.order._id} : {enquiryId:enquiry._id};
    if (!modern) {
        f.payment.orderId = undefined;
        f.payment.enquiryId = enquiry._id;
    }
    f.payment.userId = f.actor;
    t.mock.method(enquiry,'save',async () => enquiry);
    t.mock.method(Enquiry,'findOneAndUpdate',async () => enquiry);
    t.mock.method(Enquiry,'findById',async () => enquiry);
    t.mock.method(Enquiry,'updateOne',async () => ({matchedCount:1}));
    t.mock.method(Enquiry,'exists',async () => enquiry);
    t.mock.method(Order,'findById',async () => f.order);
    const receipts = [f.payment];
    t.mock.method(Payment,'find',() => query(receipts));
    t.mock.method(Payment,'findById',(id: Types.ObjectId) => query(receipts.find(p => p._id.equals(id))));
    t.mock.method(Payment,'findOne',(filter:Record<string,unknown>) => query(receipts.find(p =>
        filter.expiresAt ? false : filter.idempotencyKey ? filter.idempotencyKey === p.idempotencyKey :
        filter._id ? p._id.equals(String(filter._id)) && p.razorpayPaymentId === filter.razorpayPaymentId :
        p.razorpayOrderId === filter.razorpayOrderId)));
    t.mock.method(Payment,'exists',() => query(null));
    t.mock.method(GatewayEvent,'exists',(match:Record<string,unknown>) => query(f.events.find(e =>
        match.eventId ? e.eventId === match.eventId : match.paymentId ?
            e.paymentId === match.paymentId && ['review','settled','refunded'].includes(e.outcome) :
            e.outcome === 'review')));
    const provider = { id:'pay_A',order_id:'order_A',currency:'INR',amount:50000,status:'captured',captured:true };
    t.mock.method(f.provider.payments,'fetch', async () => provider);
    const res = { status() { return this; }, set() { return this; }, json() {} };
    const next = (err:unknown) => { throw err; };
    const signed = (input:Buffer|string) => createHmac('sha256','fixture').update(input).digest('hex');
    function webhook(event:string, eventId:string) {
        const body = Buffer.from(JSON.stringify({event,payload:{payment:{entity:provider}}}));
        return settleRazorpayWebhook({body,get:(name:string)=>name==='x-razorpay-signature'?signed(body):eventId} as never,
            res as never,next);
    }
    const verify = () => verifyPayment({user:{_id:f.actor},body:{razorpay_order_id:provider.order_id,
        razorpay_payment_id:provider.id,razorpay_signature:signed(provider.order_id+'|'+provider.id),
        ...(!modern && {trackingToken:'fixture_tracking'})}} as never,res as never,next);
    f.capture();
    await webhook('payment.failed','failed');
    assert.equal((await ledger(scope)).paid,0);
    await Promise.all([verify(),webhook('payment.captured','capture'),webhook('order.paid','paid'),
        webhook('payment.captured','capture'),reconcile(f.payment)]);
    await webhook('payment.failed','late-failure');
    assert.equal(f.events.filter(e => e.outcome==='settled').length,1);
    assert.equal((await ledger(scope)).paid,50000);
    assert.equal(parent.balanceDue,50000);
    if (modern) {
        assert.deepEqual(f.effects,['confirmed']);
        f.order.state = 'READY_FOR_PICKUP';
        t.mock.method(Payment,'create',async ([entry]:object[]) => {
            const receipt = new Payment({...entry,createdAt:new Date()});
            receipts.push(receipt);
            return [receipt];
        });
        const counter = () => recordOfflinePayment({params:{id:f.order.id},get:()=> 'counter-collection-0001',
            user:{_id:f.actor},body:{amountPaise:20000,method:'cash'}} as never,res as never,next);
        await Promise.all([counter(),counter()]);
        assert.equal(receipts.length,2);
        assert.equal(parent.balanceDue,30000);
    }
    const amount = modern ? 30000 : 50000;
    const balance = new Payment({...scope,provider:'razorpay',purpose:'balance',userId:f.actor,
        razorpayOrderId:'order_B',amountPaise:amount,status:'pending',createdAt:new Date(),expiresAt:f.payment.expiresAt});
    receipts.push(balance);
    t.mock.method(balance,'save',async () => balance);
    Object.assign(provider,{id:'pay_B',order_id:'order_B',amount});
    t.mock.method(f.provider.orders,'fetchPayments',async () => ({items:[provider]}));
    // Miss both callbacks, restart reconciliation, then receive a delayed replay.
    await reconcile(balance);
    await webhook('order.paid','delayed-balance');
    await verify();
    assert.equal(f.events.filter(e => e.outcome==='settled').length,2);
    assert.equal((await ledger(scope)).paid,100000);
    assert.equal(parent.balanceDue,0);
    assert.equal(parent.amountPaid,100000);
});
