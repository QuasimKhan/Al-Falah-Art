import assert from 'node:assert/strict';
import test from 'node:test';
import { toPublicPricingSlabs } from './catalogReadContract';
import { legacyRupees, percentageOf, rupeesToPaise } from './money';
import { calculateOrderPrice, enquiryPrice, requireQuote } from './orderPricing';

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

test('legacy enquiry and modern calculator round monetary lines once, half up', () => {
    const input = {
        product: { isActive: true, pricingSlabs: [{ minQty: 1, pricePerUnit: 0.29 }] },
        quantity: 1, fulfillmentMode: 'pickup' as const, settings, now: new Date(100),
    };
    const half = { discountType: 'percentage' as const, discountValue: 50 };
    const quote = calculateOrderPrice(input);
    assert.equal(quote.advancePaise, 15);
    const discounted = calculateOrderPrice({ ...input, coupon: {
        ...half, code: 'HALF', isActive: true, minimumSubtotalPaise: 0, validFrom: new Date(0),
        validUntil: new Date(200), redemptionCount: 0,
    } });
    assert.equal(discounted.discountPaise, 15);
    assert.deepEqual(enquiryPrice(discounted), { unitPrice: 0.29, subtotal: 0.29, discount: 0.15,
        deliveryCharge: 0, platformFee: 0, totalPayable: 0.14, advanceRequired: 0.07 });
    input.product.pricingSlabs[0].pricePerUnit = 1.005;
    const result = calculateOrderPrice({ ...input, quantity: 2 });
    assert.equal(toPublicPricingSlabs(input.product.pricingSlabs)[0].unitPricePaise, 101);
    assert.equal(result.subtotalPaise, 202);
    assert.equal(enquiryPrice(result).totalPayable, 2.02);
});

test('explicit zero is authoritative and malformed, unpriced or unsafe lines fail closed', () => {
    assert.equal(toPublicPricingSlabs([{ minQty: 1, unitPricePaise: 0, pricePerUnit: 2 }])[0].unitPricePaise, 0);
    assert.throws(() => toPublicPricingSlabs([{ minQty: 1 }]));
    assert.equal(percentageOf(5000, 0.29), 15);
    assert.equal(percentageOf(Number.MAX_SAFE_INTEGER, 100), Number.MAX_SAFE_INTEGER);
    assert.equal(rupeesToPaise(9e-8), 0);
    for (const value of [-0.01, NaN, Infinity, 1e14]) assert.throws(() => rupeesToPaise(value));
    assert.throws(() => legacyRupees(Number.MAX_SAFE_INTEGER));
    assert.throws(() => calculateOrderPrice({
        product: { isActive: true, pricingSlabs: [{ minQty: 1, unitPricePaise: Number.MAX_SAFE_INTEGER }] },
        quantity: 2, fulfillmentMode: 'pickup', settings,
    }), /unsafe/);
});

test('courier ceilings apply once per shipment, with the same bounds for both modes', () => {
    const input = {
        product: { isActive: true, shippingWeightGrams: 70, pricingSlabs: [{ minQty: 1, unitPricePaise: 1 }] },
        quantity: 1, fulfillmentMode: 'courier' as const,
        settings: { ...settings, minimumDeliveryChargePaise: 0, weightRatePaisePerKg: 100 },
    };
    assert.equal(calculateOrderPrice(input).deliveryChargePaise, 7);
    assert.equal(calculateOrderPrice({ ...input, product: { ...input.product, shippingWeightGrams: 71 },
        quantity: 2 }).deliveryChargePaise, 15);
    for (const deliveryChargeMode of ['flat', 'weight'] as const) {
        const bounded = { ...input.settings, deliveryChargeMode, flatDeliveryChargePaise: 7 };
        const charge = (minimum: number, maximum: number, fulfillmentMode: 'pickup' | 'courier' = 'courier') =>
            calculateOrderPrice({ ...input, fulfillmentMode, settings: { ...bounded,
                minimumDeliveryChargePaise: minimum, maximumDeliveryChargePaise: maximum } }).deliveryChargePaise;
        assert.equal(charge(10, 20), 10);
        assert.equal(charge(0, 5), 5);
        assert.equal(charge(0, 0), 0);
        assert.equal(charge(10, 20, 'pickup'), 0);
        assert.throws(() => charge(10, 5));
    }
    const price = (grams: number | undefined, rate: number | undefined) => calculateOrderPrice({
        ...input, settings: { ...input.settings, weightRatePaisePerKg: rate },
        product: { ...input.product, shippingWeightGrams: grams }, quantity: 1000000,
    });
    assert.equal(price(70, 0).deliveryChargePaise, 0);
    assert.throws(() => price(70, undefined), /rate/);
    assert.throws(() => price(undefined, 1), /weight/);
    assert.throws(() => price(0, 1), /weight/);
    assert.throws(() => price(2.1, 1), /weight/);
    assert.throws(() => price(1000, Number.MAX_SAFE_INTEGER), /unsafe/);
});
test('accepted zero prices are distinct from omitted, stale and malformed acknowledgements', () => {
    const quote = { ...calculateOrderPrice({ product: { isActive: true,
        pricingSlabs: [{ minQty: 1, unitPricePaise: 0 }] }, quantity: 1, fulfillmentMode: 'pickup', settings }),
        revision: 'current' };
    const amounts = { expectedTotalPaise: 0, expectedAdvancePaise: '0' };
    const accepted = { ...amounts, expectedRevision: 'current' };
    assert.doesNotThrow(() => requireQuote(accepted, quote));
    for (const input of [{}, amounts, { ...accepted, expectedRevision: 'old' },
        { ...accepted, expectedTotalPaise: '' }, { ...accepted, expectedAdvancePaise: null },
        { ...accepted, expectedAdvancePaise: false }, { ...accepted, expectedTotalPaise: 1 }])
        assert.throws(() => requireQuote(input, quote), (e: any) => e.statusCode === 409 && e.currentQuote.totalPaise === 0);
    const deadline = new Date(100).toISOString();
    assert.doesNotThrow(() => requireQuote(amounts, quote, deadline, 99));
    assert.throws(() => requireQuote(amounts, quote, deadline, 100));
    assert.throws(() => requireQuote({}, quote, deadline, 99));
    assert.throws(() => requireQuote(amounts, { ...quote, printChoice: {} as never }, deadline, 99));
});
