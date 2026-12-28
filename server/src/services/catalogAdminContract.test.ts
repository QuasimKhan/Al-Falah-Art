import assert from 'node:assert/strict';
import test from 'node:test';
import {
    categoryCreateSchema,
    categoryUpdateSchema,
    couponUpdateSchema,
    sampleUpdateSchema,
    productUpdateSchema,
    templateUpdateSchema,
    couponCreateSchema,
    couponInputToModel,
    evaluateCouponEligibility,
    inventoryAdjustmentSchema,
    productCreateSchema,
    settingsUpdateSchema,
    templateCreateSchema,
} from './catalogAdminContract';

test('admin form definitions accept allowlisted fields and reject unsafe or duplicate definitions', () => {
    const valid = categoryCreateSchema.safeParse({
        name: 'Wedding Cards',
        formSchema: [
            { key: 'event_date', label: { en: 'Event date', hi: 'कार्यक्रम की तारीख', ur: 'تقریب کی تاریخ' }, type: 'date', required: true, direction: 'auto' },
            { key: 'event_type', label: 'Event type', type: 'select', options: [{ value: 'nikah', label: 'Nikah' }] },
        ],
    });
    assert.equal(valid.success, true);

    const duplicate = categoryCreateSchema.safeParse({
        name: 'Wedding Cards',
        formSchema: [
            { key: 'name', label: 'Name', type: 'text' },
            { key: 'name', label: 'Other name', type: 'text' },
        ],
    });
    assert.equal(duplicate.success, false);

    const unknownFieldType = categoryCreateSchema.safeParse({
        name: 'Wedding Cards',
        formSchema: [{ key: 'script', label: 'Unsafe', type: 'javascript' }],
    });
    assert.equal(unknownFieldType.success, false);
});

test('admin product validation rejects incomplete and overlapping pricing slabs', () => {
    const categoryId = '64b000000000000000000001';
    const base = {
        categoryId,
        name: 'Handbill',
        pricingSlabs: [
            { minQty: 100, maxQty: 250, unitPricePaise: 500 },
            { minQty: 200, maxQty: null, unitPricePaise: 400 },
        ],
    };
    assert.equal(productCreateSchema.safeParse(base).success, false);
    assert.equal(productCreateSchema.safeParse({ ...base, pricingSlabs: [{ minQty: 100, unitPricePaise: 500 }] }).success, true);
    assert.equal(productCreateSchema.safeParse({ ...base, pricingSlabs: [{ minQty: 100 }] }).success, false);
});

test('category policy, print specifications, templates, and inventory inputs are allowlisted', () => {
    assert.equal(categoryCreateSchema.safeParse({
        name: 'Wedding cards',
        printFamily: 'card',
    }).success, true);
    assert.equal(categoryCreateSchema.safeParse({
        name: 'Wedding cards',
        printFamily: 'script_injection',
    }).success, false);

    const categoryId = '64b000000000000000000001';
    const product = productCreateSchema.safeParse({
        categoryId,
        name: 'A3 poster',
        pricingSlabs: [{ minQty: 1, unitPricePaise: 100 }],
        designSourcePolicy: 'template_or_customer_artwork',
        printSpecificationOptions: {
            dimensions: [{ label: 'A3', width: 297, height: 420, unit: 'mm' }],
            paperGsmOptions: [130, 170],
            finishes: ['matte', 'gloss'],
            bleedOptionsMm: [0, 3],
            minimumImageResolutionPx: { width: 1200, height: 1800 },
        },
    });
    assert.equal(product.success, true);
    assert.equal(productCreateSchema.safeParse({
        categoryId,
        name: 'Bad spec',
        pricingSlabs: [{ minQty: 1, unitPricePaise: 100 }],
        printSpecificationOptions: {
            dimensions: [{ label: 'A3', width: 297, height: 420, unit: 'pixel' }],
            paperGsmOptions: [],
            finishes: [],
            bleedOptionsMm: [],
        },
    }).success, false);

    const template = {
        productId: categoryId,
        categoryId,
        code: 'FLORAL-01',
        version: 1,
        title: 'Floral invite',
        previewUrl: 'https://assets.example/floral.jpg',
        storageKey: 'al-falah-art/private-references/template_1',
        mimeType: 'application/pdf',
        personalizationFields: [],
    };
    assert.equal(templateCreateSchema.safeParse(template).success, true);
    assert.equal(templateCreateSchema.safeParse({ ...template, storageKey: '../../public/file.pdf' }).success, false);

    const adjustment = {
        productId: categoryId,
        variantKey: 'default',
        delta: 20,
        reason: 'Opening count',
        idempotencyKey: 'opening-count-0001',
    };
    assert.equal(inventoryAdjustmentSchema.safeParse(adjustment).success, true);
    assert.equal(inventoryAdjustmentSchema.safeParse({ ...adjustment, delta: 0 }).success, false);
    assert.equal(inventoryAdjustmentSchema.safeParse({ ...adjustment, delta: 0.5 }).success, false);
});

test('coupon API input stores flat discounts as paise and enforces eligibility rules', () => {
    const validFrom = new Date('2026-11-01T00:00:00.000Z');
    const validUntil = new Date('2026-12-01T00:00:00.000Z');
    const parsed = couponCreateSchema.parse({
        code: ' eid-15 ',
        discountType: 'percentage',
        discountPercent: 15,
        minimumSubtotalPaise: 10000,
        maximumDiscountPaise: 2000,
        validFrom: validFrom.toISOString(),
        validUntil: validUntil.toISOString(),
    });
    assert.equal(parsed.code, 'EID-15');

    const stored = couponInputToModel({
        code: 'FLAT-50', discountType: 'fixed', discountPaise: 5000,
        minimumSubtotalPaise: 10000, validFrom, validUntil, isActive: true,
    });
    assert.equal(stored.discountValue, 5000);

    const coupon = {
        discountType: 'percentage' as const,
        discountValue: 15,
        minimumSubtotalPaise: 10000,
        maximumDiscountPaise: 2000,
        validFrom,
        validUntil,
        isActive: true,
        maxRedemptions: 5,
        redemptionCount: 1,
    };
    assert.deepEqual(evaluateCouponEligibility(coupon, 20000, new Date('2026-11-20T00:00:00Z')), {
        eligible: true,
        discountPaise: 2000,
    });
    assert.deepEqual(evaluateCouponEligibility(coupon, 9999, new Date('2026-11-20T00:00:00Z')), {
        eligible: false,
        reason: 'minimum_not_met',
    });
    assert.deepEqual(evaluateCouponEligibility(coupon, 20000, new Date('2026-12-02T00:00:00Z')), {
        eligible: false,
        reason: 'expired',
    });
    assert.equal(couponCreateSchema.safeParse({
        code: 'BROKEN', discountType: 'fixed', discountPercent: 10,
        validFrom, validUntil,
    }).success, false);
});

test('site settings reject invalid banner windows and delivery limits', () => {
    assert.equal(settingsUpdateSchema.safeParse({ maximumDeliveryChargePaise: null }).success, false);
    assert.equal(settingsUpdateSchema.safeParse({ expectedVersion: 0 }).success, false);
    assert.equal(settingsUpdateSchema.safeParse({
        expectedVersion: 0,
        offerBanner: { isEnabled: true, startsAt: '2026-12-10T00:00:00Z', endsAt: '2026-12-01T00:00:00Z' },
    }).success, false);
    assert.equal(settingsUpdateSchema.safeParse({
        expectedVersion: 0,
        minimumDeliveryChargePaise: 500,
        maximumDeliveryChargePaise: 400,
    }).success, false);
    assert.equal(settingsUpdateSchema.safeParse({
        expectedVersion: 0,
        offerBanner: { isEnabled: false },
    }).success, true);
});

test('editing a catalog field leaves publication, family, tags and template questions unchanged', () => {
    for (const [schema, patch] of [
        [categoryUpdateSchema, { name: 'Updated' }],
        [productUpdateSchema, { estimatedDays: 2 }],
        [sampleUpdateSchema, { title: 'New title' }],
        [templateUpdateSchema, { isActive: false }],
        [couponUpdateSchema, { maxRedemptions: 12 }],
    ] as const) {
        assert.deepEqual(schema.parse(patch), patch);
        assert.equal(schema.safeParse({}).success, false);
    }
});
test('base and variant tiers preserve order and report the exact gap, overlap or open middle', () => {
    const tier = (minQty: number, maxQty?: number) => ({ minQty, maxQty, unitPricePaise: 99 });
    for (const variant of [false, true]) {
        const check = (tiers: ReturnType<typeof tier>[]) => productUpdateSchema.safeParse(variant ?
            { variants: [{ ...require('../../../shared/catalog.fixture.json').variant, tiers }] } : { pricingSlabs: tiers });
        assert.ok(check([tier(5, 9), tier(10, 14)]).success);
        assert.ok(check(Array.from({ length: 11 }, (_, n) => tier(n + 1, n + 1))).success);
        assert.equal(check(Array.from({ length: 51 }, (_, n) => tier(n + 1, n + 1))).success, false);
        const gap = check([tier(1, 9), tier(11)]);
        assert.ok(!gap.success);
        assert.deepEqual(gap.error.issues[0].path.slice(-2), [1, 'minQty']);
        for (const broken of [[tier(1, 9), tier(9)], [tier(1), tier(10)], [tier(10, 12), tier(5, 9)]])
            assert.equal(check(broken).success, false);
    }
});
