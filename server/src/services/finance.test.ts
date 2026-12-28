import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { accountTotals, financials, groupByParent, money, orderAmounts, requireReconciled, summarizeLedger, type Entry } from './finance';
test('paise snapshots, net receipts, free sales and voids', () => {
    assert.deepEqual(
        [0, 100000, 150000, 200000].map((x) => financials(200000, 100000, x).paymentStatus),
        ['Unpaid', 'Advance Paid', 'Partially Paid', 'Fully Paid'],
    );
    assert.equal(financials(0, 0, 0).paymentStatus, 'Fully Paid');
    assert.equal(financials(100, 50, 120).balanceDue, 0);
    assert.equal(financials(100, 50, 0, true).balanceDue, 0);
    assert.equal(money({ amount: 12.34 }), 1234);
    assert.equal(money({ amount: 12.34, amountPaise: 1234 }), 1234);
    assert.throws(() => financials(-1, 0, 0));
});

const orderId = new Types.ObjectId(), voidId = new Types.ObjectId();
const createdAt = new Date('2026-07-01T00:00:00Z');
function receipt(partial: Partial<Entry> = {}): Entry {
    return {
        _id: new Types.ObjectId(), orderId, createdAt, currency: 'INR', status: 'verified',
        amountPaise: 40000, razorpayPaymentId: 'pay_one', provider: 'razorpay', ...partial,
    };
}
const open = { _id: orderId, state: 'READY_FOR_PICKUP' as const,
    priceSnapshot: { totalPaise: 100000, advancePaise: 50000 } };

test('enquiry receipts and closed or overpaid orders cannot reduce another order’s debt', () => {
    // Deliberately reuse one ObjectId across the two collections.
    const legacy = receipt({ orderId: undefined, enquiryId: orderId, status: 'Success',
        amount: 400, amountPaise: undefined, provider: 'legacy' });
    const closed = { ...open, _id: voidId, state: 'CANCELLED' as const };
    const overpaid = { ...open, _id: new Types.ObjectId() };
    const groups = groupByParent([legacy,
        receipt({ orderId: voidId, razorpayPaymentId: 'pay_void' }),
        receipt({ orderId: overpaid._id, amountPaise: 110000, razorpayPaymentId: 'pay_extra' }),
        receipt({ status: 'Failed', razorpayPaymentId: undefined }),
    ]);
    const result = summarizeLedger(groups.enquiries.get(String(orderId))!);
    assert.equal(result.paid, 40000);
    assert.equal(result.history.length, 1);
    assert.deepEqual(accountTotals([open, closed], groups.orders),
        { orderCount: 2, duesPaise: 100000, settledPaise: 0, paymentReview: false });
    assert.deepEqual(accountTotals([open, closed, overpaid], groups.orders),
        { orderCount: 3, duesPaise: 100000, settledPaise: 110000, paymentReview: false });
    assert.equal(orderAmounts(closed, summarizeLedger([])).balanceDue, 0);
});

test('verified receipts and historical full refunds reconcile to signed chronological movements', () => {
    const result = summarizeLedger([
        receipt({ amountPaise: 60000, status: 'refunded', refundedAt: new Date(createdAt.getTime() + 1) }),
        receipt({ provider: 'offline', method: 'cash', recordedBy: new Types.ObjectId(), razorpayPaymentId: undefined }),
        receipt({ status: 'pending', razorpayOrderId: 'order_pending', razorpayPaymentId: undefined }),
    ]);
    assert.equal(requireReconciled(result), 40000);
    assert.deepEqual(result.history.map(t => t.amountPaise), [60000, 40000, 40000, -60000]);
    assert.equal(orderAmounts(open, result).paymentSummary.outstandingPaise, 60000);
});

test('ambiguous evidence is isolated and blocks collection instead of creating another payable attempt', () => {
    for (const patch of [
        { amount: 12 }, { amountPaise: undefined }, { amountPaise: 1.5 }, { amountPaise: -1 },
        { razorpayPaymentId: undefined }, { status: 'refunded' as const }, { enquiryId: voidId },
        { orderId: undefined }, { provider: 'offline' as const },
    ]) {
        const item = receipt(patch);
        const result = summarizeLedger([item]);
        assert.deepEqual(result.reviewIds, [String(item._id)]);
        assert.deepEqual(result.history, []);
        assert.equal(result.paid, 0);
        assert.throws(() => requireReconciled(result), /requires review/);
    }
});

test('a historical pending attempt without a provider reference contributes no money and blocks new collection', () => {
    for (const status of ['pending', 'Pending'] as const) {
        const result = summarizeLedger([receipt({ status, razorpayPaymentId: undefined })]);
        assert.equal(result.paid, 0);
        assert.throws(() => requireReconciled(result), /review/);
    }
});
