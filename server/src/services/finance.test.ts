import test from 'node:test';
import assert from 'node:assert/strict';
import { financials, money } from './finance';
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
