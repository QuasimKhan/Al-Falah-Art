import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { serverEnvironment } from '../config/env';
import { getRazorpayInstance } from '../config/razorpay';
import { settleRazorpayWebhook } from '../controllers/orderPaymentController';
import Payment from '../models/Payment';
import Order from '../models/Order';
import Enquiry from '../models/Enquiry';
import GatewayEvent from '../models/GatewayEvent';
import { decideReversal, planRefunds, reconcileReceipt, reconcileRefunds, refundQueue, resolveReversal, verifyCancellation } from './refunds';
import { receiptMovements, requireReconciled, summarizeLedger } from './finance';

const credited = { razorpayPaymentId: 'pay_A', razorpayOrderId: 'order_A', amountPaise: 100000 };
const payment = { id: 'pay_A', order_id: 'order_A', amount: 100000, amount_refunded: 20000,
    currency: 'INR', captured: true, status: 'captured' };
const refund = { id: 'rfnd_A', amount: 20000, currency: 'INR', status: 'processed', payment_id: 'pay_A' };

test('delayed or contradictory refund evidence stays on hold and a failed reversal never changes cash', () => {
    const waiting = { ...credited, refundSignals: [refund.id] };
    const pending = planRefunds(waiting, { payment: { ...payment, amount_refunded: 0 }, refunds: [] });
    assert.ok(pending.issue);
    assert.deepEqual(pending.remaining, [refund.id]);
    assert.equal(pending.additions.length, 0);
    const failed = planRefunds(waiting, { payment: { ...payment, amount_refunded: 0 },
        refunds: [{ ...refund, status: 'failed' }] });
    assert.equal(failed.issue, undefined);
    assert.deepEqual(failed.additions, []);
    assert.deepEqual(failed.remaining, []);
    for (const evidence of [
        { payment: { ...payment, captured: false }, refunds: [refund] },
        { payment, refunds: [{ ...refund, payment_id: 'other' }] },
        { payment, refunds: [{ ...refund, currency: 'USD' }] },
        { payment, refunds: [{ ...refund, amount: 100001 }] },
        { payment, refunds: [refund, { ...refund, amount: 10000 }] },
        { payment, refunds: [{ ...refund, status: 'pending' }] },
    ]) {
        const result = planRefunds(waiting, evidence);
        assert.ok(result.issue);
        assert.deepEqual(result.additions, []);
    }
    const first = planRefunds(credited, { payment, refunds: [refund, refund] });
    assert.equal(first.additions.length, 1);
    const stale = planRefunds({ ...credited, reversals: first.additions },
        { payment: { ...payment, amount_refunded: 0 }, refunds: [] });
    assert.match(stale.issue!, /missing or changed/);
    const actor = new Types.ObjectId();
    for (const stage of ['COMPLETED', 'DISPATCHED', 'Completed', 'Cancelled', 'REFUND_PENDING'])
        assert.throws(() => decideReversal(first.additions[0], stage, 'recollect', 'Check', actor));
    assert.throws(() => decideReversal(first.additions[0], 'PRINTING', 'waive', ' ', actor));
    assert.equal(decideReversal(first.additions[0], 'COMPLETED', 'waive', 'Goodwill', actor), true);
});

function query<T>(data: T) {
    return { session() { return this; }, sort() { return this; }, lean() { return data; },
        then(resolve: (v: T) => unknown) { return resolve(data); } };
}

for (const modern of [true, false]) {
    test((modern ? 'order' : 'enquiry') + ' verifies one signed refund, reconciles replay and audits the decision', async t => {
        Object.assign(serverEnvironment, { RAZORPAY_KEY_ID: 'fixture', RAZORPAY_KEY_SECRET: 'fixture',
            RAZORPAY_WEBHOOK_SECRET: 'fixture-webhook' });
        const actor = new Types.ObjectId(), jobId = new Types.ObjectId();
        const receipt = new Payment({ ...credited, [modern ? 'orderId' : 'enquiryId']: jobId,
            status: modern ? 'verified' : 'Success', createdAt: new Date('2026-07-10T00:00:00Z') });
        const job = modern
            ? new Order({ _id: jobId, state: 'READY_FOR_PICKUP',
                priceSnapshot: { totalPaise: 100000, advancePaise: 50000 } })
            : new Enquiry({ _id: jobId, status: 'Payment Confirmed',
                pricingSnapshot: { totalPayable: 1000, advanceRequired: 500 } });
        const gateway = getRazorpayInstance().payments;
        let provider = { ...payment }, refunds = [refund];
        let locked = false;
        t.mock.method(gateway, 'fetch', async () => { assert.equal(locked, false); return provider; });
        t.mock.method(gateway, 'fetchMultipleRefund', async () => ({ items: refunds }));
        t.mock.method(mongoose.connection, 'transaction', async (run: (s: object) => Promise<unknown>) => {
            locked = true;
            try { return await run({}); } finally { locked = false; }
        });
        t.mock.method(Payment, 'findOne', () => query(receipt));
        t.mock.method(Payment, 'findById', () => query(receipt));
        t.mock.method(Payment, 'find', () => query([receipt]));
        t.mock.method(Payment, 'updateOne', async (_where: unknown, update: { $addToSet?: unknown }) => { if (update.$addToSet) receipt.refundSignals = [refund.id]; });
        t.mock.method(GatewayEvent, 'find', () => query([]));
        t.mock.method(Order, 'findOneAndUpdate', async () => job);
        t.mock.method(Enquiry, 'findOneAndUpdate', async () => job);
        t.mock.method(job, 'save', async () => { assert.equal(locked, true); });
        t.mock.method(receipt, 'save', async () => { assert.equal(locked, true); await receipt.validate(); });

        async function webhook(valid: boolean) {
            const body = Buffer.from(JSON.stringify({ event: 'refund.processed', payload: {
                refund: { entity: { ...refund, amount: 99999 } },
            } }));
            const signature = createHmac('sha256', 'fixture-webhook').update(body).digest('hex');
            let status = 200;
            await settleRazorpayWebhook({
                body, get: (key: string) => key === 'x-razorpay-signature' && valid ? signature : 'invalid',
            } as never, { status(n: number) { status = n; return this; }, json() {} } as never, error => { throw error; });
            return status;
        }
        assert.equal(await webhook(false), 400);
        assert.equal(receipt.refundSignals, undefined);
        assert.equal(await webhook(true), 200);
        assert.equal(summarizeLedger([receipt]).paid, 100000);
        assert.throws(() => requireReconciled(summarizeLedger([receipt])));
        await reconcileReceipt(receipt);
        assert.equal(await webhook(true), 200);
        await reconcileReceipt(receipt);
        assert.equal(receipt.reversals?.length, 1);
        assert.equal(job.amountPaid, 80000);
        assert.deepEqual(receiptMovements(receipt)?.map(m => m.amountPaise), [100000, -20000]);
        assert.throws(() => requireReconciled(summarizeLedger([receipt])));
        t.mock.method(Order, 'find', () => ({ select: () => query(modern ? [job] : []) }));
        t.mock.method(Enquiry, 'find', () => ({ select: () => query(modern ? [] : [job]) }));
        t.mock.method(Payment, 'find', () => ({
            ...query([receipt]), sort() { return this; }, limit() { return this; },
        }));
        const queue = await refundQueue();
        assert.equal(queue[0].refundId, refund.id);
        assert.equal(queue[0].amountPaise, 20000);
        assert.equal(queue[0].canRecollect, true);
        provider = { ...payment, amount_refunded: 100001 };
        await reconcileReceipt(receipt);
        const disputed = await refundQueue();
        assert.match(disputed[0].issue!, /100001 paise/);
        assert.equal(disputed[0].canRecollect, undefined);
        assert.equal(summarizeLedger([receipt]).paid, 80000);
        provider = { ...payment };
        await reconcileReceipt(receipt);
        const decision = { choice: modern ? 'recollect' : 'waive', reason: 'Confirmed by studio',
            refundId: refund.id, amountPaise: refund.amount };
        await resolveReversal(receipt.id, decision, actor);
        await resolveReversal(receipt.id, decision, actor);
        assert.equal(job.amountPaid, 80000);
        assert.equal(job.balanceDue, modern ? 20000 : 0);
        assert.equal(receipt.reversals?.[0].decidedBy?.equals(actor), true);
        assert.equal(requireReconciled(summarizeLedger([receipt])), modern ? 80000 : 100000);
        await assert.rejects(resolveReversal(receipt.id, { ...decision, reason: 'changed' }, actor));

        // No webhook. The worker discovers another refund and sees both in reverse order.
        provider = { ...payment, amount_refunded: 100000, status: 'refunded' };
        refunds = [{ ...refund, id: 'rfnd_B', amount: 80000 }, refund];
        t.mock.method(Payment, 'findOneAndUpdate', async () => receipt);
        await reconcileRefunds(1);
        assert.equal(receipt.reversals?.length, 2);
        assert.equal(summarizeLedger([receipt]).paid, 0);
        if ('state' in job) {
            assert.equal(job.state, 'READY_FOR_PICKUP');
            job.state = 'REFUND_PENDING';
            t.mock.method(Order, 'exists', async () => ({ _id: jobId }));
            await verifyCancellation(String(jobId), actor);
            assert.equal(job.state, 'REFUNDED');
            assert.equal(job.balanceDue, 0);
            assert.equal(job.amountPaid, 0);
            assert.deepEqual(receiptMovements(receipt)?.map(m => m.amountPaise), [100000, -20000, -80000]);
        }
    });
}
