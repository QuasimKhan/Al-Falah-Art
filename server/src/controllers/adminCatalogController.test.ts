import assert from 'node:assert/strict';
import test from 'node:test';
import type { RequestHandler } from 'express';
import Category from '../models/Category';

process.env.MONGO_URI ??= 'mongodb://127.0.0.1:27017/catalog-admin-test';
process.env.JWT_SECRET ??= 'catalog-admin-test-secret-with-at-least-32-characters';

async function invoke(handler: RequestHandler, request: Record<string, unknown>) {
    return new Promise<{ status: number; body?: any; error?: unknown }>((resolve) => {
        let status = 200;
        handler(
            request as never,
            {
                status(code: number) { status = code; return this; },
                json(body: unknown) { resolve({ status, body }); return this; },
            } as never,
            ((error?: unknown) => resolve({ status, error })) as never,
        );
    });
}

test('category content saved through the admin API appears in admin and public reads', async () => {
    const [{ adminCategoryHandlers }, { getCategories }] = await Promise.all([
        import('./adminCatalogController'),
        import('./catalogController'),
    ]);
    const categoryModel = Category as unknown as {
        create: (data: Record<string, unknown>) => Promise<any>;
        find: (filter: Record<string, unknown>) => { sort: () => any; lean: () => Promise<any[]> };
    };
    const originalCreate = Category.create;
    const originalFind = Category.find;
    const originalExists=Category.exists;
    Category.exists=(()=>Promise.resolve(null)) as unknown as typeof Category.exists;
    let saved: any;
    categoryModel.create = async (data) => {
        const document = new Category(data);
        await document.validate();
        saved = document.toObject();
        return document;
    };
    categoryModel.find = (filter) => ({
        limit() { return this; },
        sort() { return this; },
        lean() {
            const visible = saved && (filter.isActive !== true || saved.isActive === true);
            return Promise.resolve(visible ? [saved] : []);
        },
    });

    try {
        const created = await invoke(adminCategoryHandlers.create, {
            body: {
                name: 'Wedding Cards',
                description: 'Printed invitation cards',
                formSchema: [{ key: 'event_date', label: 'Event date', type: 'date' }],
            },
        });
        assert.equal(created.status, 201);
        assert.equal(created.body.data.slug, 'wedding-cards');

        const adminList = await invoke(adminCategoryHandlers.list, {});
        assert.equal(adminList.status, 200);
        assert.equal(adminList.body.data[0].name, 'Wedding Cards');

        const publicList = await invoke(getCategories, { query: {} });
        assert.equal(publicList.status, 200);
        assert.equal(publicList.body.data[0].slug, 'wedding-cards');
        assert.equal(publicList.body.data[0].metadata.title, 'Wedding Cards');
    } finally {
        categoryModel.create = originalCreate as unknown as typeof categoryModel.create;
        Category.exists=originalExists;
        categoryModel.find = originalFind as unknown as typeof categoryModel.find;
    }
});

test('invalid admin category form configuration is rejected before persistence', async () => {
    const { adminCategoryHandlers } = await import('./adminCatalogController');
    const response = await invoke(adminCategoryHandlers.create, {
        body: { name: 'Posters', formSchema: [{ key: 'script', label: 'Bad', type: 'javascript' }] },
    });
    assert.equal(response.status, 200);
    assert.equal(response.error instanceof Error, true);
    assert.match((response.error as Error).message, /Invalid request/);
});

test('admin CMS routes require admin middleware and CSRF on every mutation', async () => {
    const [{ default: router }, { protectAdmin, requireCsrf }, { uploadSlot }] = await Promise.all([
        import('../routes/adminCatalogRoutes'),
        import('../middlewares/authMiddleware'),
        import('../middlewares/capacity'),
    ]);
    const stack = (router as unknown as {
        stack: Array<{ handle: Function; route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: Function }> } }>;
    }).stack;
    assert.equal(stack[0]?.route, undefined);
    assert.equal(stack[0]?.handle, protectAdmin);
    const routes = stack.flatMap((layer) => layer.route ? [layer.route] : []);
    assert.equal(routes.length, 31);
    for (const route of routes) {
        const mutation = route.methods.post || route.methods.put || route.methods.delete;
        const upload = route.path === '/catalog/uploads' || route.path === '/catalog/templates/upload';
        if (mutation) assert.equal(route.stack[0].handle, requireCsrf);
        if (upload) assert.equal(route.stack[1].handle, uploadSlot);
        const expectedHandlers = upload ? 4 : mutation ? 2 : 1;
        assert.equal(route.stack.length, expectedHandlers, `${route.path} has unexpected middleware`);
    }

    const unauthorized = await invoke(protectAdmin, { cookies: {}, headers: {}, get: () => undefined });
    assert.equal((unauthorized.error as { statusCode?: number } | undefined)?.statusCode, 401);
});

test('admin saves and hides compare the displayed revision at the write boundary', async t => {
    const { Types } = await import('mongoose');
    const handlers = await import('./adminCatalogController');
    const { default: Product } = await import('../models/Product');
    const { default: DesignSample } = await import('../models/DesignSample');
    const { default: DesignTemplate } = await import('../models/DesignTemplate');
    const { default: Coupon } = await import('../models/Coupon');
    const categoryId = new Types.ObjectId();
    const productId = new Types.ObjectId();
    const pricingSlabs = [{ minQty: 1, unitPricePaise: 500 }];
    const imageUrl = 'https://example.org/image.jpg';
    const cases = [
        [Category, handlers.adminCategoryHandlers, { name: 'Cards', slug: 'cards' }, { name: 'Printed cards' }],
        [Product, handlers.adminProductHandlers, { name: 'A', categoryId, pricingSlabs },
            { pricingSlabs: [{ minQty: 1, unitPricePaise: 600 }] }],
        [DesignSample, handlers.adminSampleHandlers, { title: 'Sample', imageUrl, categoryId }, { title: 'Sample B' }],
        [DesignTemplate, handlers.adminDesignTemplateHandlers,
            { title: 'Print', code: 'A', categoryId, productId, version: 1, previewUrl: imageUrl,
              storageKey: 'templates/one.pdf', mimeType: 'application/pdf' }, { title: 'Print B' }],
        [Coupon, handlers.adminCouponHandlers, { code: 'SAVE', discountType: 'fixed', discountValue: 40,
            validFrom: new Date(0), validUntil: new Date(10000), redemptionCount: 3 }, { maxRedemptions: 5 }],
    ] as const;
    for (const [model, api, fields, patch] of cases) {
        await t.test(model.modelName, async ctx => {
            const id = new Types.ObjectId();
            const params = { id: String(id) };
            let stored = { _id: id, ...fields, isActive: true, __v: 4 };
            // Run real Mongoose reads, validation, change tracking and save logic.
            // Only the collection driver is replaced by an atomic in-memory matcher.
            ctx.mock.method(model.collection, 'findOne', async () => ({ ...stored }));
            if (model !== Category)
                ctx.mock.method(Category.collection, 'findOne', async () => ({ _id: categoryId }));
            if (model === DesignTemplate)
                ctx.mock.method(Product.collection, 'findOne', async () => ({ _id: productId, categoryId }));
            let attempts = 0;
            ctx.mock.method(model.collection, 'updateOne', async (filter: any, update: any) => {
                attempts++;
                assert.equal(String(filter._id), String(id));
                assert.equal(update.$inc.__v, 1);
                if (model === Coupon) assert.equal(filter.redemptionCount, 3);
                if (filter.__v !== stored.__v) return { matchedCount: 0 };
                stored = { ...stored, ...update.$set, __v: stored.__v + 1 };
                return { matchedCount: 1 };
            });
            const read = await invoke(api.get, { params });
            assert.equal(read.body.data.__v, 4);
            const update = (data: object) => invoke(api.update, { params, body: { ...data, expectedVersion: 4 } });
            const results = await Promise.all([update(patch), update(patch)]);
            assert.equal(attempts, 2);
            assert.equal(results.filter(r => r.body?.data.__v === 5).length, 1);
            const stale = await invoke(api.deactivate, { params, body: { expectedVersion: 4 } });
            const loser = results.find(r => r.error);
            for (const result of [stale, loser]) {
                assert.equal((result?.error as any)?.statusCode, 409);
                assert.equal((result?.error as any)?.currentVersion, 5);
            }
            const missing = await invoke(api.update, { params, body: patch });
            assert.equal((missing.error as any)?.statusCode, 400);
            assert.equal(stored.isActive, true);
            if ('pricingSlabs' in stored) assert.equal(stored.pricingSlabs[0].unitPricePaise, 600);
            const hidden = await invoke(api.deactivate, { params, body: { expectedVersion: 5 } });
            assert.equal(hidden.body.data.__v, 6);
            assert.equal(stored.isActive, false);
        });
    }
});
test('settings require a revision, preserve omission and distinguish zero and clearing', async t => {
    const { updateAdminSiteSettings } = await import('./adminCatalogController');
    const { default: Shop } = await import('../models/SiteSettings');
    const saved = new Shop({ maximumDeliveryChargePaise: 50, minimumDeliveryChargePaise: 0, __v: 1 }).toObject();
    t.mock.method(Shop.collection, 'findOne', async () => ({ ...saved }));
    t.mock.method(Shop.collection, 'updateOne', async (where: any, update: any) => {
        if (where.__v !== saved.__v) return { matchedCount: 0 };
        Object.assign(saved, update.$set);
        if (update.$unset?.maximumDeliveryChargePaise) delete saved.maximumDeliveryChargePaise;
        saved.__v += update.$inc.__v;
        return { matchedCount: 1 };
    });
    const put = (body: object) => invoke(updateAdminSiteSettings, { body });
    assert.equal((await put({ shopName: 'New' })).error instanceof Error, true);
    const parallel = await Promise.all([put({ expectedVersion: 1, shopName: 'A' }), put({ expectedVersion: 1, shopName: 'B' })]);
    assert.equal(parallel.filter(r => r.body).length, 1);
    assert.equal((parallel.find(r => r.error)?.error as { currentVersion: number }).currentVersion, 2);
    assert.equal(saved.maximumDeliveryChargePaise, 50);
    assert.ok((await put({ expectedVersion: 2, minimumDeliveryChargePaise: 100 })).error);
    assert.equal((await put({ expectedVersion: 2, maximumDeliveryChargePaise: 0 })).body.data.maximumDeliveryChargePaise, 0);
    assert.ok((await put({ expectedVersion: 3, maximumDeliveryChargePaise: null })).body);
    assert.equal(saved.maximumDeliveryChargePaise, undefined);
});
test('server owns form versions and explicit clears work through model saves', async t => {
    const { Types } = await import('mongoose');
    const { adminCategoryHandlers, adminProductHandlers } = await import('./adminCatalogController');
    const { default: Product } = await import('../models/Product');
    const { effectiveVersion } = await import('../services/customFormSchema');
    const field = { key: 'title', label: 'Title', type: 'text' };
    const image = 'https://example.test/photo.png';
    const category = { _id: new Types.ObjectId(), name: 'Card', slug: 'cards', __v: 0, formSchema: [field],
        formSchemaVersion: 7, imageUrl: image };
    const product = { _id: new Types.ObjectId(), name: 'Print', __v: 0, categoryId: category._id,
        pricingSlabs: [{ minQty: 1, unitPricePaise: 250 }], gallery: [image], imageUrl: image, shippingWeightGrams: 30,
        customSizing: { method: 'sheet' }, variants: [{ tiers: [{ minQty: 1, unitPricePaise: 250 }] }] };
    for (const [model, data] of [[Category, category], [Product, product]] as const) {
        t.mock.method(model.collection, 'findOne', async () => ({ ...data }));
        t.mock.method(model.collection, 'updateOne', async (filter: any, update: any) => {
            assert.equal(data.__v, filter.__v);
            data.__v += update.$inc.__v;
            Object.assign(data, update.$set);
            for (const key in update.$unset) Reflect.deleteProperty(data, key);
            return { matchedCount: 1 };
        });
    }
    const edit = (data: typeof product | typeof category, patch: object) =>
        invoke(data === product ? adminProductHandlers.update : adminCategoryHandlers.update, {
            params: { id: String(data._id) }, body: { ...patch, expectedVersion: data.__v },
        });
    assert.ok((await edit(category, { formSchemaVersion: 999 })).error);
    for (const patch of [{ name: 'New' }, { imageUrl: '' }, { formSchema: [{ ...field, required: false }] }])
        assert.equal((await edit(category, patch)).body.data.formSchemaVersion, 7);
    assert.equal(category.imageUrl, undefined);
    const personal = await edit(product, { formSchema: [{ ...field, label: 'Custom' }] });
    assert.equal(personal.body.data.formRevision, 8);
    assert.equal((await edit(category, { formSchema: [{ ...field, required: true }] })).body.data.formSchemaVersion, 8);
    assert.equal((await edit(category, { formSchema: [] })).body.data.formSchemaVersion, 9);
    assert.equal(effectiveVersion(personal.body.data, category), 8);
    assert.equal(effectiveVersion({}, category), 9);
    const inherited = (await edit(product, { formSchema: null })).body.data;
    assert.equal(effectiveVersion(inherited, category), 9);
    assert.equal(inherited.shippingWeightGrams, 30);
    assert.ok((await edit(product, { variants: [] })).error);
    const { default: database } = await import('mongoose');
    const { default: Inventory } = await import('../models/InventoryItem');
    t.mock.method(database.connection, 'transaction', async (run: (s: object) => Promise<void>) => run({}));
    t.mock.method(Inventory, 'find', () => ({ session() { return this; }, sort() { return this; }, lean: async () => [] }));
    const cleared = await invoke(adminProductHandlers.update, {
        params: { id: String(product._id) }, user: { _id: new Types.ObjectId() },
        body: { expectedVersion: product.__v, shippingWeightGrams: null, gallery: [], variants: [], customSizing: null },
    });
    assert.equal(cleared.body.data.shippingWeightGrams, undefined);
    assert.deepEqual(cleared.body.data.gallery, []);
    assert.equal(cleared.body.data.imageUrl, undefined);
    assert.equal(product.shippingWeightGrams, undefined);
    assert.equal(product.imageUrl, undefined);
});
test('publishing v2 checks approval and keys, retains v1 for printing and rejects stale repeats', async t => {
    const { adminDesignTemplateHandlers: api, uploadDesignTemplateAsset } = await import('./adminCatalogController');
    const { default: Template } = await import('../models/DesignTemplate');
    const { default: Product } = await import('../models/Product');
    const { default: mongoose, Types } = await import('mongoose');
    const user = { _id: new Types.ObjectId() };
    const productId = new Types.ObjectId(), categoryId = new Types.ObjectId();
    const first = { _id: new Types.ObjectId(), productId, categoryId, code: 'SIGN', version: 1, __v: 4,
        title: 'Sign', previewUrl: 'https://assets.test/first.jpg', mimeType: 'application/pdf',
        isActive: true, storageKey: 'templates/one.pdf' };
    const order = { templateId: first._id, version: first.version };
    const question = { key: 'name', label: 'Guest name', required: true };
    const second = { productId: String(productId), categoryId: String(categoryId), code: 'SIGN', version: 2,
        title: 'Sign', previewUrl: 'https://assets.test/second.jpg', mimeType: 'application/pdf',
        storageKey: 'templates/two.pdf', personalizationFields: [question],
        replace: { id: String(first._id), expectedVersion: 4 } };
    const rows = [first];
    t.mock.method(mongoose.connection, 'transaction', async (run: (s: object) => Promise<void>) => run({}));
    t.mock.method(Product.collection, 'findOne', async () => ({ _id: productId, categoryId }));
    t.mock.method(Template.collection, 'findOne', async () => rows.at(-1));
    t.mock.method(Template.collection, 'updateOne', async (where: any) => {
        assert.equal(where.__v, first.__v);
        first.isActive = false;
        first.__v++;
        return { modifiedCount: 1 };
    });
    t.mock.method(Template.collection, 'insertOne', async (row: typeof first) => {
        rows.push(row);
        return { insertedId: row._id };
    });
    const create = (body: object) => invoke(api.create, { user, body });
    assert.ok((await create({ ...second, personalizationFields: [question, question] })).error);
    assert.equal(((await create({ ...second, replace: undefined })).error as any).statusCode, 409);
    const broken = await invoke(uploadDesignTemplateAsset, { user, body: { details: JSON.stringify(second) },
        file: { buffer: Buffer.from('invalid'), mimetype: 'application/pdf', originalname: 'broken.pdf' } });
    assert.ok(broken.error);
    assert.equal(first.isActive, true);
    assert.equal(rows.length, 1);
    const result = await create(second);
    assert.equal(result.status, 201);
    assert.equal(result.body.data.personalizationFields[0].required, true);
    assert.equal(((await create(second)).error as any).statusCode, 409);
    assert.deepEqual(rows.filter(r => r.isActive).map(r => r.version), [2]);
    assert.equal(rows.find(r => r._id.equals(order.templateId))?.storageKey, 'templates/one.pdf');
    assert.equal(order.version, 1);
});
test('coupon edits switch units without retaining a cap, losing counters or changing old terms', async t => {
    const { adminCouponHandlers: api } = await import('./adminCatalogController');
    const { default: Coupon } = await import('../models/Coupon');
    const original = new Coupon({ code: 'CARD', discountType: 'percentage', discountValue: 10, maximumDiscountPaise: 500,
        redemptionCount: 3, maxRedemptions: 5, validFrom: new Date(100), validUntil: new Date(10000), __v: 1 });
    const saved = original.toObject();
    t.mock.method(Coupon.collection, 'findOne', async () => ({ ...saved }));
    t.mock.method(Coupon.collection, 'updateOne', async (where: any, update: any) => {
        assert.equal(where.redemptionCount, 3);
        assert.equal(where.__v, saved.__v);
        Object.assign(saved, update.$set);
        for (const key in update.$unset) Reflect.deleteProperty(saved, key);
        saved.__v += update.$inc.__v;
        return { matchedCount: 1 };
    });
    const edit = (body: object) => invoke(api.update, { params: { id: original.id },
        body: { expectedVersion: saved.__v, ...body } });
    assert.ok((await edit({ maxRedemptions: 2 })).error);
    assert.ok((await edit({ validUntil: new Date(50) })).error);
    assert.equal(saved.__v, 1);
    const fixed = await edit({ discountType: 'fixed', discountPaise: 200 });
    assert.equal(fixed.body.data.discountPaise, 200);
    assert.equal(saved.maximumDiscountPaise, undefined);
    assert.equal(saved.maxRedemptions, 5);
    assert.equal(original.maximumDiscountPaise, 500);
    const percent = await edit({ discountType: 'percentage', discountPercent: 15, maximumDiscountPaise: 250 });
    assert.equal(percent.body.data.discountPercent, 15);
    assert.equal(saved.maximumDiscountPaise, 250);
    assert.ok((await edit({ maximumDiscountPaise: null, maxRedemptions: null })).body);
    assert.equal(saved.redemptionCount, 3);
    assert.equal(saved.maxRedemptions, undefined);
    assert.equal(saved.maximumDiscountPaise, undefined);
});
test('all admin list types page through 237 tied timestamps once and reject stale search cursors', async () => {
    const { Types } = await import('mongoose');
    const { adminWindow, searchPattern } = await import('../services/adminPages');
    const data = Array.from({ length: 237 }, (_, id) => ({
        _id: new Types.ObjectId((id + 1).toString(16).padStart(24, '0')), createdAt: new Date(2000),
    })).reverse();
    for (const list of ['customers', 'adjustments', 'inventory', 'Product', 'Category', 'DesignTemplate', 'Coupon']) {
        const found: string[] = [];
        let cursor: string | undefined;
        do {
            const window = adminWindow(list, { cursor, limit: '50', q: 'card', visibility: 'visible' });
            const boundary = (window.where as any).$and?.[1].$or.at(-1);
            const rows = data.filter(row => !boundary || (row.createdAt.getTime() === boundary.createdAt.getTime()
                && String(row._id) < String(boundary._id.$lt))).slice(0, window.limit);
            const page = window.page(rows);
            assert.ok(page.data.length <= 50);
            found.push(...page.data.map(r => String(r._id)));
            cursor = page.pagination.nextCursor ?? undefined;
            if (cursor) {
                assert.throws(() => adminWindow(list, { cursor, q: 'different', visibility: 'visible' }));
                assert.throws(() => adminWindow(list, { cursor, q: 'card', visibility: 'hidden' }));
            }
        } while (cursor && found.length <= data.length);
        assert.deepEqual(found, data.map(r => String(r._id)));
    }
    assert.ok(searchPattern('[a]')?.test('[A]'));
    assert.equal(searchPattern('[a]')?.test('a'), false);
    assert.throws(() => adminWindow('inventory', { cursor: 'invalid' }));
});
