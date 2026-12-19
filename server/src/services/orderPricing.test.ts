import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateOrderPrice } from './orderPricing';

const settings = {
    deliveryChargeMode: 'weight' as const,
    flatDeliveryChargePaise: 5000,
    weightRatePaisePerKg: 1000,
    minimumDeliveryChargePaise: 2500,
    maximumDeliveryChargePaise: 55000,
    advancePaymentPercent: 50,
};

test('calculates paise totals using quantity slabs, coupon caps, weight delivery, and advance percentage', () => {
    const result = calculateOrderPrice({
        product: { isActive: true, shippingWeightGrams: 250, pricingSlabs: [
            { minQty: 100, maxQty: 199, unitPricePaise: 1000 },
            { minQty: 200, maxQty: null, unitPricePaise: 900 },
        ] },
        quantity: 250,
        fulfillmentMode: 'courier',
        coupon: { code: 'SAVE10', isActive: true, discountType: 'percentage', discountValue: 10, minimumSubtotalPaise: 10000, maximumDiscountPaise: 20000, validFrom: new Date('2026-01-01'), validUntil: new Date('2027-01-01'), maxRedemptions: 10, redemptionCount: 1 },
        settings,
        now: new Date('2026-11-20'),
    });

    assert.equal(result.unitPricePaise, 900);
    assert.equal(result.subtotalPaise, 225000);
    assert.equal(result.discountPaise, 20000);
    assert.equal(result.deliveryChargePaise, 55000);
    assert.equal(result.totalPaise, 260000);
    assert.equal(result.advancePaise, 130000);
    assert.equal(result.balancePaise, 130000);
});

test('does not add delivery for pickup and caps a fixed coupon at the subtotal', () => {
    const result = calculateOrderPrice({
        product: { isActive: true, pricingSlabs: [{ minQty: 1, unitPricePaise: 1200 }] },
        quantity: 2,
        fulfillmentMode: 'pickup',
        coupon: { code: 'FREE', isActive: true, discountType: 'fixed', discountValue: 5000, minimumSubtotalPaise: 0, validFrom: new Date('2026-01-01'), validUntil: new Date('2027-01-01'), redemptionCount: 0 },
        settings,
        now: new Date('2026-11-20'),
    });
    assert.equal(result.deliveryChargePaise, 0);
    assert.equal(result.discountPaise, 2400);
    assert.equal(result.totalPaise, 0);
    assert.equal(result.advancePaise, 0);
});

test('rejects unavailable products, uncovered quantities, and expired coupons', () => {
    assert.throws(() => calculateOrderPrice({ product: { isActive: false, pricingSlabs: [] }, quantity: 1, fulfillmentMode: 'pickup', settings }), /unavailable/);
    assert.throws(() => calculateOrderPrice({ product: { isActive: true, pricingSlabs: [{ minQty: 100, unitPricePaise: 1 }] }, quantity: 1, fulfillmentMode: 'pickup', settings }), /No price/);
    assert.throws(() => calculateOrderPrice({ product: { isActive: true, pricingSlabs: [{ minQty: 1, unitPricePaise: 1 }] }, quantity: 1, fulfillmentMode: 'pickup', coupon: { code: 'OLD', isActive: true, discountType: 'fixed', discountValue: 1, minimumSubtotalPaise: 0, validFrom: new Date('2020-01-01'), validUntil: new Date('2021-01-01'), redemptionCount: 0 }, settings, now: new Date('2026-11-20') }), /invalid, expired/);
});

test('discounts round to paise and expire at the exact end of the coupon window', () => {
    const coupon = { code: 'HALF', isActive: true, discountType: 'percentage' as const, discountValue: 50,
        minimumSubtotalPaise: 101, validFrom: new Date(100), validUntil: new Date(200), redemptionCount: 0 };
    const input = { product: { isActive: true, pricingSlabs: [{ minQty: 1, unitPricePaise: 101 }] },
        coupon, settings, quantity: 1, fulfillmentMode: 'pickup' as const, now: new Date(100) };
    assert.equal(calculateOrderPrice(input).discountPaise, 51);
    assert.throws(() => calculateOrderPrice({...input, now: new Date(200)}), /expired/);
    assert.throws(() => calculateOrderPrice({...input, coupon: {...coupon,minimumSubtotalPaise:102}}), /minimum/);
});
