import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import Category from '../models/Category';
import DesignTemplate from '../models/DesignTemplate';
import Order from '../models/Order';
import Product from '../models/Product';
import SiteSettings from '../models/SiteSettings';
import type { IPrintSpecificationOptions } from '../models/Product';
import { createRequestFingerprint } from '../services/idempotency';

process.env.MONGO_URI ??= 'mongodb://127.0.0.1:27017/order-artwork-policy-test';
process.env.JWT_SECRET ??= 'order-artwork-policy-test-secret-with-at-least-32-characters';

test('order creation rejects forbidden artwork, stale templates, and spoofed file signatures', async t => {
    const [{ createCustomerOrder, cleanupPrivateArtworkAssets }, { privateCloudinary }] = await Promise.all([
        import('./orderController'),
        import('../config/cloudinary'),
    ]);
    const productId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const product = {
        _id: productId,
        categoryId,
        name: 'Print product',
        slug: 'print-product',
        isActive: true,
        pricingSlabs: [{ minQty: 1, maxQty: null, unitPricePaise: 100 }],
        printSpecificationOptions: undefined as IPrintSpecificationOptions | undefined,
    };
    const category = {
        _id: categoryId,
        name: 'Print products',
        slug: 'print-products',
        isActive: true,
        designSourcePolicy: 'admin_template_only',
        formSchemaVersion: 1,
        formSchema: [],
    };
    const settings = {
        deliveryChargeMode: 'flat',
        flatDeliveryChargePaise: 0,
        minimumDeliveryChargePaise: 0,
        advancePaymentPercent: 50,processingDays:3,deliveryDays:2,
    };
    const originalProductFindById = Product.findById;
    const originalCategoryFindById = Category.findById;
    const originalSettingsFindOneAndUpdate = SiteSettings.findOne;
    const originalTemplateFindOne = DesignTemplate.findOne;
    const originalOrderFindOne = Order.findOne;
    const originalDestroy = privateCloudinary.uploader.destroy;
    let activeTemplateLookup = 0;
    let previousOrder: Record<string, unknown> | null = null;

    Product.findById = (() => product) as unknown as typeof Product.findById;
    Category.findById = (() => category) as unknown as typeof Category.findById;
    SiteSettings.findOne = (() => ({ session: async () => settings })) as unknown as typeof SiteSettings.findOne;
    DesignTemplate.findOne = (() => {
        activeTemplateLookup += 1;
        return { lean: async () => null };
    }) as unknown as typeof DesignTemplate.findOne;
    Order.findOne = ((filter: { idempotencyKey?: string }) => ({
        lean: async () => previousOrder?.idempotencyKey === filter.idempotencyKey ? previousOrder : null,
    })) as unknown as typeof Order.findOne;

    const invoke = async (input: {
        policy: 'admin_template_only' | 'template_or_customer_artwork';
        designSelection: Record<string, unknown>;
        files?: Express.Multer.File[];
        printSpecifications?: Record<string, unknown>;
    }) => {
        category.designSourcePolicy = input.policy;
        const { estimateOrderPrice } = await import('../services/orderPricing');
        const quote = await estimateOrderPrice({ productId: String(productId), quantity: 100, fulfillmentMode: 'pickup' });
        let forwardedError: unknown;
        await createCustomerOrder(
            {
                user: { _id: userId, email: 'customer@example.test', emailVerified: true },
                get: (name: string) => name === 'Idempotency-Key' ? `test-key-${Math.random().toString(36).slice(2, 14)}` : undefined,
                body: {
                    productId: productId.toString(),
                    quantity: '100',
                    expectedRevision: quote.revision, expectedTotalPaise: quote.totalPaise, expectedAdvancePaise: quote.advancePaise,
                    fulfillmentMode: 'pickup',
                    contactName: 'Test customer',
                    phone: '1234567890',
                    designSelection: JSON.stringify(input.designSelection),
                    printSpecifications: JSON.stringify(input.printSpecifications ?? {}),
                    customizationData: '{}',
                    formSchemaVersion: '1',
                },
                files: input.files ?? [],
            } as never,
            { status() { return this; }, json() { return this; } } as never,
            ((error?: unknown) => { forwardedError = error; }) as never,
        );
        return forwardedError as { statusCode?: number; message?: string } | undefined;
    };

    try {
        const forbiddenArtwork = await invoke({
            policy: 'admin_template_only',
            designSelection: { source: 'customer_artwork' },
        });
        assert.equal(forbiddenArtwork?.statusCode, 400);
        assert.match(forbiddenArtwork?.message ?? '', /admin-provided templates only/);
        assert.equal(activeTemplateLookup, 0);

        const staleTemplate = await invoke({
            policy: 'template_or_customer_artwork',
            designSelection: {
                source: 'admin_template',
                templateId: new mongoose.Types.ObjectId().toString(),
            },
        });
        assert.equal(staleTemplate?.statusCode, 409);
        assert.match(staleTemplate?.message ?? '', /no longer available/);

        product.printSpecificationOptions = {
            dimensions: [{ label: 'A3', width: 297, height: 420, unit: 'mm' }],
            paperGsmOptions: [],
            finishes: [],
            bleedOptionsMm: [],
        };
        const validPng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1]);
        const invalidSpecifications = await invoke({
            policy: 'template_or_customer_artwork',
            designSelection: { source: 'customer_artwork' },
            printSpecifications: { dimensionLabel: 'A4' },
            files: [{
                originalname: 'artwork.png',
                mimetype: 'image/png',
                size: validPng.length,
                buffer: validPng,
            } as Express.Multer.File],
        });
        assert.equal(invalidSpecifications?.statusCode, 409);
        assert.match(invalidSpecifications?.message ?? '', /no longer available/);
        product.printSpecificationOptions = undefined;

        const spoofedFile = await invoke({
            policy: 'template_or_customer_artwork',
            designSelection: { source: 'customer_artwork' },
            files: [{
                originalname: 'artwork.pdf',
                mimetype: 'application/pdf',
                size: 24,
                buffer: validPng,
            } as Express.Multer.File],
        });
        assert.equal(spoofedFile?.statusCode, 400);
        assert.match(spoofedFile?.message ?? '', /does not match/);

        const { ManagedAsset } = await import('../services/assetLifecycle');
        const schedule = t.mock.method(ManagedAsset, 'updateMany', async () => ({}));
        const cleanedAssets: string[] = [];
        privateCloudinary.uploader.destroy = (async (publicId: string) => {
            cleanedAssets.push(publicId);
            throw new Error('Best-effort cleanup failure');
        }) as unknown as typeof privateCloudinary.uploader.destroy;
        await cleanupPrivateArtworkAssets([{ publicId: 'private-references/staged-file', resourceType: 'image' }]);
        assert.deepEqual(cleanedAssets, []);
        assert.equal(schedule.mock.callCount(), 1);

        const idempotencyKey = 'order-retry-123';
        const repeatedBody = { productId: 'invalid-product' };
        const existingId = new mongoose.Types.ObjectId();
        previousOrder = {
            idempotencyKey,
            requestFingerprint: createRequestFingerprint(repeatedBody),
            _id: existingId,
            orderNumber: 'AFA-000001-ABC123',
            trackingToken: 'tracking-token',
            state: 'PENDING_ADVANCE',
        };
        const response = {
            statusCode: 0,
            body: undefined as unknown,
            status(code: number) { this.statusCode = code; return this; },
            json(body: unknown) { this.body = body; return this; },
        };
        let idempotencyError: { statusCode?: number } | undefined;
        await createCustomerOrder({
            user: { _id: userId },
            get: () => idempotencyKey,
            body: repeatedBody,
            files: [],
        } as never, response as never, ((error?: { statusCode?: number }) => { idempotencyError = error; }) as never);
        assert.equal(response.statusCode, 200);
        assert.equal((response.body as { data: { id: string } }).data.id, existingId.toString());

        await createCustomerOrder({
            user: { _id: userId },
            get: () => idempotencyKey,
            body: { ...repeatedBody, quantity: '200' },
            files: [],
        } as never, { status() { return this; }, json() { return this; } } as never, ((error?: { statusCode?: number }) => { idempotencyError = error; }) as never);
        assert.equal(idempotencyError?.statusCode, 409);
    } finally {
        Product.findById = originalProductFindById;
        Category.findById = originalCategoryFindById;
        SiteSettings.findOne = originalSettingsFindOneAndUpdate;
        DesignTemplate.findOne = originalTemplateFindOne;
        Order.findOne = originalOrderFindOne;
        privateCloudinary.uploader.destroy = originalDestroy;
    }
});
