import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import Category from './Category';
import Product from './Product';
import DesignSample from './DesignSample';
import Coupon from './Coupon';
import DesignTemplate from './DesignTemplate';
import InventoryItem from './InventoryItem';
import InventoryAdjustment from './InventoryAdjustment';
import StockReservation from './StockReservation';
import SiteSettings, { singletonUpsert, SITE_SETTINGS_KEY, SiteSettingsSchema } from './SiteSettings';

const categoryId = new mongoose.Types.ObjectId();

test('a product can clear its production time without losing same-day support', async () => {
    const product = new Product({
        categoryId, name: 'Letterhead', estimatedDays: 0,
        pricingSlabs: [{ minQty: 1, maxQty: null, unitPricePaise: 1000 }],
    });
    await product.validate();
    assert.equal(product.estimatedDays, 0);
    product.set('estimatedDays', null);
    await product.validate();
    assert.equal(product.estimatedDays, undefined);
    product.set('estimatedDays', 0.5);
    await assert.rejects(product.validate(), /estimatedDays/);
});

test('categories and products can be hidden while retaining valid slugs and pricing', async () => {
    const category = new Category({ name: 'Wedding Cards', isActive: false });
    await category.validate();
    assert.equal(category.slug, 'wedding-cards');
    assert.equal(category.isActive, false);

    const product = new Product({
        categoryId,
        name: 'Classic Red Card',
        isActive: false,
        pricingSlabs: [
            { minQty: 100, maxQty: 199, unitPricePaise: 2500 },
            { minQty: 200, maxQty: null, unitPricePaise: 2200 },
        ],
    });
    await product.validate();
    assert.equal(product.slug, 'classic-red-card');
    assert.equal(product.isActive, false);
    assert.equal(product.pricingSlabs[0].unitPricePaise, 2500);
});

test('category families select safe design-policy defaults and products can override them', async () => {
    const cardCategory = new Category({ name: 'Wedding Cards', printFamily: 'card' });
    await cardCategory.validate();
    assert.equal(cardCategory.designSourcePolicy, 'admin_template_only');

    const posterCategory = new Category({ name: 'Posters', printFamily: 'poster_banner' });
    await posterCategory.validate();
    assert.equal(posterCategory.designSourcePolicy, 'template_or_customer_artwork');

    const legacyCategory = new Category({ name: 'Legacy print category' });
    await legacyCategory.validate();
    assert.equal(legacyCategory.printFamily, 'unclassified');
    assert.equal(legacyCategory.designSourcePolicy, undefined);

    const hybridCard = new Product({
        categoryId,
        name: 'Explicit card exception',
        designSourcePolicy: 'template_or_customer_artwork',
        pricingSlabs: [{ minQty: 1, maxQty: null, unitPricePaise: 100 }],
    });
    await hybridCard.validate();
    assert.equal(hybridCard.designSourcePolicy, 'template_or_customer_artwork');
});

test('product print specification options validate physical dimensions and supported units', async () => {
    const product = new Product({
        categoryId,
        name: 'A3 poster',
        pricingSlabs: [{ minQty: 1, maxQty: null, unitPricePaise: 100 }],
        printSpecificationOptions: {
            dimensions: [{ label: 'A3', width: 297, height: 420, unit: 'mm' }],
            paperGsmOptions: [130, 170],
            finishes: ['matte', 'gloss'],
            bleedOptionsMm: [0, 3],
        },
    });
    await product.validate();
    assert.equal(product.printSpecificationOptions?.dimensions[0].label, 'A3');

    product.printSpecificationOptions!.dimensions[0].unit = 'pixels' as 'mm';
    await assert.rejects(product.validate());
});

test('templates and inventory records validate associations, stock, and unique reservation keys', async () => {
    const template = new DesignTemplate({
        productId: new mongoose.Types.ObjectId(),
        categoryId,
        code: 'FLORAL-01',
        version: 1,
        title: 'Floral invitation',
        previewUrl: 'https://assets.example/preview.jpg',
        storageKey: 'private/templates/floral-01.pdf',
        mimeType: 'application/pdf',
    });
    await template.validate();
    assert.ok(DesignTemplate.schema.indexes().some(([fields, options]) =>
        fields.productId === 1 && fields.code === 1 && fields.version === 1 && options?.unique === true,
    ));

    const invalidInventory = new InventoryItem({
        productId: new mongoose.Types.ObjectId(),
        onHandQuantity: 2,
        reservedQuantity: 3,
    });
    await assert.rejects(invalidInventory.validate());

    const inventory = new InventoryItem({ productId: new mongoose.Types.ObjectId(), onHandQuantity: 10 });
    await inventory.validate();
    assert.ok(InventoryItem.schema.indexes().some(([fields, options]) =>
        fields.productId === 1 && fields.variantKey === 1 && options?.unique === true,
    ));

    const orderId = new mongoose.Types.ObjectId();
    const reservation = new StockReservation({
        orderId,
        inventoryItemId: inventory._id,
        quantity: 2,
        expiresAt: new Date(Date.now() + 60_000),
    });
    await reservation.validate();
    assert.equal(reservation.state, 'held');
    assert.ok(StockReservation.schema.indexes().some(([fields, options]) =>
        fields.orderId === 1 && fields.inventoryItemId === 1 && options?.unique === true,
    ));

    const adjustment = new InventoryAdjustment({
        inventoryItemId: inventory._id,
        actorId: new mongoose.Types.ObjectId(),
        delta: 5,
        resultingOnHandQuantity: 15,
        reason: 'Opening stock count',
        idempotencyKey: 'opening-stock-1',
    });
    await adjustment.validate();
    assert.ok(InventoryAdjustment.schema.indexes().some(([fields, options]) =>
        fields.idempotencyKey === 1 && options?.unique === true,
    ));
});

test('pricing slabs reject reversed and overlapping quantity ranges', async () => {
    const reversed = new Product({
        categoryId,
        name: 'Bad Range',
        pricingSlabs: [{ minQty: 200, maxQty: 100, pricePerUnit: 12 }],
    });
    await assert.rejects(reversed.validate());

    const overlapping = new Product({
        categoryId,
        name: 'Overlap',
        pricingSlabs: [
            { minQty: 100, maxQty: 250, unitPricePaise: 1000 },
            { minQty: 200, maxQty: null, unitPricePaise: 900 },
        ],
    });
    await assert.rejects(overlapping.validate());
});

test('design samples require a product or category and support hidden state', async () => {
    const sample = new DesignSample({
        categoryId,
        title: 'Nikah floral',
        imageUrl: 'https://assets.example/nikah.png',
        isActive: false,
        tags: ['nikah', 'floral'],
    });
    await sample.validate();
    assert.equal(sample.slug, 'nikah-floral');
    assert.equal(sample.isActive, false);

    const unassigned = new DesignSample({ title: 'Orphan', imageUrl: 'https://assets.example/orphan.png' });
    await assert.rejects(unassigned.validate());
});

test('coupons validate percentage, paise amount, minimum and validity constraints', async () => {
    const valid = new Coupon({
        code: 'EID-15',
        discountType: 'percentage',
        discountValue: 15,
        minimumSubtotalPaise: 10000,
        maximumDiscountPaise: 5000,
        validFrom: new Date('2026-01-01T00:00:00Z'),
        validUntil: new Date('2026-12-31T00:00:00Z'),
        maxRedemptions: 20,
    });
    await valid.validate();
    assert.equal(valid.code, 'EID-15');
    assert.equal(valid.isActive, true);

    const invalidPercentage = new Coupon({
        code: 'TOO-MUCH',
        discountType: 'percentage',
        discountValue: 101,
        validFrom: new Date('2026-01-02T00:00:00Z'),
        validUntil: new Date('2026-01-01T00:00:00Z'),
    });
    await assert.rejects(invalidPercentage.validate());

    const invalidFixed = new Coupon({
        code: 'FRACTIONAL',
        discountType: 'fixed',
        discountValue: 10.5,
        validFrom: new Date('2026-01-01T00:00:00Z'),
        validUntil: new Date('2026-01-02T00:00:00Z'),
    });
    await assert.rejects(invalidFixed.validate());
});

test('site settings validate flat and weight delivery and expose a unique singleton upsert', async () => {
    const flat = new SiteSettings({
        deliveryChargeMode: 'flat',
        flatDeliveryChargePaise: 2500,
        minimumDeliveryChargePaise: 2500,
        maximumDeliveryChargePaise: 5000,
    });
    await flat.validate();
    assert.equal(flat.key, SITE_SETTINGS_KEY);

    const missingWeightRate = new SiteSettings({ deliveryChargeMode: 'weight' });
    await assert.rejects(missingWeightRate.validate());

    const weight = new SiteSettings({
        deliveryChargeMode: 'weight',
        weightRatePaisePerKg: 1200,
    });
    await weight.validate();
    assert.equal(weight.weightRatePaisePerKg, 1200);

    const singletonIndex = SiteSettingsSchema.indexes().some(([fields, options]) =>
        fields.key === 1 && options?.unique === true,
    );
    assert.equal(singletonIndex, true);
    const singletonQuery = singletonUpsert();
    assert.equal(singletonQuery.getFilter().key, SITE_SETTINGS_KEY);
    assert.equal(singletonQuery.getOptions().upsert, true);
});
