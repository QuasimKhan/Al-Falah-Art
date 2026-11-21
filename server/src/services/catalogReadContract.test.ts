import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import Category from '../models/Category';
import Product from '../models/Product';
import {
    buildPublicProductFilter,
    createCatalogMetadata,
    toPublicPricingSlabs,
} from './catalogReadContract';

test('public product filters always exclude hidden products and inactive categories', () => {
    const activeCategory = new mongoose.Types.ObjectId();
    const anotherActiveCategory = new mongoose.Types.ObjectId();
    const filter = buildPublicProductFilter([activeCategory, anotherActiveCategory]);

    assert.equal(filter.isActive, true);
    assert.deepEqual(filter.categoryId, { $in: [activeCategory, anotherActiveCategory] });
    assert.deepEqual(buildPublicProductFilter([activeCategory], activeCategory), {
        isActive: true,
        categoryId: activeCategory,
    });
});

test('public pricing always uses paise while preserving existing paise values', () => {
    assert.deepEqual(toPublicPricingSlabs([
        { minQty: 100, maxQty: 199, pricePerUnit: 12.5 },
        { minQty: 200, maxQty: null, unitPricePaise: 975 },
    ]), [
        { minQty: 100, maxQty: 199, unitPricePaise: 1250 },
        { minQty: 200, maxQty: null, unitPricePaise: 975 },
    ]);
});

test('catalog metadata has the supplied stable canonical URL', () => {
    assert.deepEqual(createCatalogMetadata('Wedding cards', 'Printed locally', 'https://example.test/products/wedding-card'), {
        title: 'Wedding cards',
        description: 'Printed locally',
        canonicalUrl: 'https://example.test/products/wedding-card',
    });
});

test('product list handler serves active products without an authenticated user', async () => {
    process.env.MONGO_URI ??= 'mongodb://127.0.0.1:27017/catalog-contract-test';
    process.env.JWT_SECRET ??= 'catalog-contract-test-secret-with-at-least-32-characters';

    const { getProducts } = await import('../controllers/catalogController');
    const categoryId = new mongoose.Types.ObjectId();
    const category = {
        _id: categoryId,
        name: 'Wedding Cards',
        slug: 'wedding-cards',
        isActive: true,
        formSchemaVersion: 1,
        formSchema: [],
    };
    const visibleProduct = {
        _id: new mongoose.Types.ObjectId(),
        categoryId,
        name: 'Classic Card',
        slug: 'classic-card',
        isActive: true,
        pricingSlabs: [{ minQty: 100, maxQty: null, pricePerUnit: 25 }],
    };
    const hiddenProduct = { ...visibleProduct, _id: new mongoose.Types.ObjectId(), slug: 'hidden-card', isActive: false };
    const originalCategoryFind = Category.find;
    const originalProductFind = Product.find;
    let receivedProductFilter: Record<string, unknown> | undefined;

    const query = <T>(rows: T[]) => ({
        sort() { return this; },
        lean() { return Promise.resolve(rows); },
    });

    Category.find = (() => query([category])) as typeof Category.find;
    Product.find = ((filter: Record<string, unknown>) => {
        receivedProductFilter = filter;
        const categoryFilter = filter.categoryId as { $in?: mongoose.Types.ObjectId[] } | undefined;
        const allowedCategoryIds = categoryFilter?.$in?.map((id) => id.toString()) ?? [];
        const rows = [visibleProduct, hiddenProduct].filter((product) =>
            filter.isActive === true && product.isActive && allowedCategoryIds.includes(product.categoryId.toString()),
        );
        return query(rows);
    }) as unknown as typeof Product.find;

    try {
        let statusCode = 0;
        let responseBody: { data?: Array<{ slug: string; pricingSlabs: Array<{ unitPricePaise: number }> }> } | undefined;
        const response = {
            status(code: number) { statusCode = code; return this; },
            json(body: typeof responseBody) { responseBody = body; return this; },
        };
        let forwardedError: unknown;
        await getProducts(
            { query: {} } as never,
            response as never,
            ((error?: unknown) => { forwardedError = error; }) as never,
        );

        assert.equal(forwardedError, undefined);
        assert.equal(statusCode, 200);
        assert.equal(receivedProductFilter?.isActive, true);
        assert.deepEqual(receivedProductFilter?.categoryId, { $in: [categoryId] });
        assert.deepEqual(responseBody?.data?.map((product) => product.slug), ['classic-card']);
        assert.equal(responseBody?.data?.[0].pricingSlabs[0].unitPricePaise, 2500);
    } finally {
        Category.find = originalCategoryFind;
        Product.find = originalProductFind;
    }
});

test('all catalog GET routes are public read handlers with no auth middleware', async () => {
    process.env.MONGO_URI ??= 'mongodb://127.0.0.1:27017/catalog-contract-test';
    process.env.JWT_SECRET ??= 'catalog-contract-test-secret-with-at-least-32-characters';
    const { default: router } = await import('../routes/catalogRoutes');
    const routes = (router as unknown as {
        stack: Array<{ route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: Function }> } }>;
    }).stack.flatMap((layer) => layer.route ? [layer.route] : []);

    assert.deepEqual(routes.map((route) => route.path), [
        '/categories',
        '/products',
        '/products/:slug',
        '/samples',
        '/offers',
    ]);
    for (const route of routes) {
        assert.equal(route.methods.get, true);
        assert.equal(route.stack.length, 1, `${route.path} should not have authentication middleware`);
    }
});
