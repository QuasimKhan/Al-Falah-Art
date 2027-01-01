import test from 'node:test';
import assert from 'node:assert/strict';
import { fee, feeSchedule, defaults, installment, verifiedRetention, remainingFee } from './fees';
import { productUpdateSchema } from './catalogAdminContract';
import { transitionOrder } from './orderTransitions';
import type { IOrder } from '../models/Order';
test('fees round once and honor caps and installment choices', () => {
    const c = { ...defaults, enabled: true, feeMode: 'ADDITIVE_PERCENT' as const };
    assert.equal(fee(10000, defaults), 0);
    assert.equal(fee(10000, c), 236);
    assert.equal(fee(10000, { ...c, feeMode: 'GROSS_UP' }), 242);
    assert.equal(fee(10000, { ...c, feeMode: 'HYBRID', flatFeePaise: 100, maxFeePaise: 300 }), 300);
    assert.equal(fee(10000, { ...c, feeMode: 'FLAT', flatFeePaise: 50 }), 50);
    assert.equal(fee(10000, c, false), 0);
    assert.throws(() => fee(10000, { ...c, percentBps: 2000 }));
    const q = feeSchedule(10000, 0, 0, { advancePaymentPercent: 50, feeConfig: c }, true);
    assert.equal(q.advancePaise, 5118);
    assert.equal(q.balancePaise, 5000);
    assert.equal(q.feeBreakdownSnapshot.platformFeeGstPaise, 18);
    assert.equal(
        productUpdateSchema.safeParse({ offerLabel: { en: '99% OFF', hi: 'sale', ur: 'sale' } }).success,
        false,
    );
});
test('mixed jobs keep independent proof gates', () => {
    const job = (fulfillmentType: string) =>
        ({ state: 'PENDING_ADVANCE', fulfillmentType, stateHistory: [] }) as unknown as IOrder;
    const a = job('READY_TO_SHIP'),
        b = job('PRINT_CUSTOM');
    assert.throws(() => transitionOrder(a, 'ARTWORK_REVIEW', { type: 'system' }));
    assert.throws(() => transitionOrder(b, 'CONFIRMED', { type: 'system' }));
    transitionOrder(a, 'CONFIRMED', { type: 'system' });
    transitionOrder(b, 'ARTWORK_REVIEW', { type: 'system' });
    transitionOrder(a, 'READY_FOR_DISPATCH', { type: 'admin' });
    assert.throws(() => transitionOrder(b, 'PRINTING', { type: 'admin' }));
});

import { allocate, safeTarget, type Campaign } from './promotions';
test('combo allocation, caps, expiry and destination policy', () => {
    const p = {
        kind: 'combo',
        products: ['a', 'b'],
        active: true,
        mode: 'bundle',
        value: 1500,
        startsAt: '2026-01-01T00:00:00Z',
        endsAt: '2026-02-01T00:00:00Z',
    } as Campaign;
    const line = { id: 'a', category: '', quantity: 1, price: 1000, coupon: 0, offer: false, hasCoupon: false };
    const now = new Date('2026-01-02');
    const items = [line, { ...line, id: 'b' }];
    assert.deepEqual(allocate(p, items, now), [250, 250]);
    assert.deepEqual(allocate({ ...p, cap: 99 }, items, now), [49, 50]);
    assert.equal(allocate(p, items, new Date(p.endsAt)), undefined);
    assert.equal(allocate(p, [{ ...line, offer: true }, items[1]], now), undefined);
    assert.equal(allocate(p, [{ ...line, hasCoupon: true }, items[1]], now), undefined);
    for (const url of [
        '//external.com',
        'javascript:alert(1)',
        '/admin',
        '/products/%2fexample',
        '/cart?redirect=x',
    ])
        assert.equal(safeTarget(url), false);
    assert.ok(safeTarget('/catalog?category=paper'));
});

import { calculateOrderPrice } from './orderPricing';
import { queueUpdate } from './updates';
test('payment allocations reconcile including split counter balances, refund policy and GST', () => {
    const schedule = feeSchedule(10003, 1243, 598, {
        advancePaymentPercent: 35,
        feeConfig: { ...defaults, enabled: true, feeMode: 'GROSS_UP', appliesToOnlineOnly: false },
    });
    const s = schedule.feeBreakdownSnapshot;
    const a = schedule.advancePaise;
    const rows = [
        installment(s, true, a)!,
        installment(s, false, 555, a)!,
        installment(s, false, schedule.balancePaise - 555, a + 555)!,
    ];
    for (const r of rows)
        assert.equal(
            r.subtotalPaise - r.discountPaise + r.shippingPaise + r.platformFeeTotalPaise,
            r.grandTotalPaise,
        );
    for (const key of [
        'subtotalPaise',
        'discountPaise',
        'shippingPaise',
        'platformFeeTotalPaise',
        'platformFeeGstPaise',
        'grandTotalPaise',
    ] as const)
        assert.equal(
            rows.reduce((sum, r) => sum + r[key], 0),
            s[key],
        );
    const retain = { ...s, refundable: false };
    assert.equal(verifiedRetention(s, s.platformFeeTotalPaise), false);
    assert.equal(verifiedRetention(retain, s.platformFeeTotalPaise), true);
    assert.equal(verifiedRetention(retain, s.platformFeeTotalPaise + 1), false);
    assert.equal(remainingFee(retain, 0).total, 0);
    assert.equal(remainingFee(retain, s.platformFeeTotalPaise).total, s.platformFeeTotalPaise);
});
test('savings require a higher reference, counter payment cannot strand a courier order', () => {
    const product = { isActive: true, pricingSlabs: [{ minQty: 1, unitPricePaise: 100 }], compareAtPaise: 100 };
    const input = {
        quantity: 2,
        product,
        fulfillmentMode: 'pickup' as const,
        settings: {
            advancePaymentPercent: 50,
            deliveryChargeMode: 'flat' as const,
            flatDeliveryChargePaise: 0,
            minimumDeliveryChargePaise: 0,
        },
    };
    assert.equal(calculateOrderPrice(input).compareAtPaise, undefined);
    product.compareAtPaise = 101;
    assert.equal(calculateOrderPrice(input).compareAtPaise, 101);
    assert.throws(
        () => calculateOrderPrice({ ...input, fulfillmentMode: 'courier', offlineBalance: true }),
        /pickup/,
    );
});
test('the transactional email outbox distinguishes packing from proof review', () => {
    for (const state of ['CONFIRMED', 'PROOF_SHARED']) {
        const job = { state, $locals: {}, isModified: (field: string) => field === 'state' } as unknown as IOrder;
        queueUpdate(job);
        assert.match(job.queuedUpdates![0].title, state === 'CONFIRMED' ? /pack/ : /proof/);
    }
});

import { MemoryCache } from './catalogCache';
test('navigation cache respects byte, entry, recency and expiry limits', async () => {
    let now = 0;
    const cache = new MemoryCache(2, 10, () => now);
    await cache.set('a', 'one', 100);
    await cache.set('b', 'two', 100);
    assert.equal(await cache.get('a'), 'one');
    await cache.set('c', 'new', 10);
    assert.equal(await cache.get('b'), undefined);
    await cache.set('d', 'नमस्ते', 500);
    assert.equal(await cache.get('d'), undefined);
    now = 11;
    assert.equal(await cache.get('c'), undefined);
    assert.equal(await cache.get('a'), 'one');
});
