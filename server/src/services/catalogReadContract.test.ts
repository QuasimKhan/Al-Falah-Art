import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import InventoryItem from '../models/InventoryItem';
import Category from '../models/Category';
import Product from '../models/Product';
import {
    buildProductCursorFilter,
    buildPublicProductFilter,
    createCatalogMetadata,
    decodeProductCursor,
    encodeProductCursor,
    productSortOrder,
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

test('catalog cursors preserve stable sort keys and generate exclusive next-page filters', () => {
    const cursor = { key: 'Classic Card', id: '64b000000000000000000001' };
    const encoded = encodeProductCursor(cursor);
    assert.deepEqual(decodeProductCursor(encoded), cursor);
    assert.equal(decodeProductCursor('not-a-cursor'), null);
    assert.equal(decodeProductCursor(encoded, 'name_desc'), null);
    for (const key of ['yesterday', '2026-02-30T10:00:00.000Z', '2026-02-03']) {
        const invalid = { ...cursor, sort: 'newest' as const, key };
        assert.equal(decodeProductCursor(encodeProductCursor(invalid)), null);
        assert.throws(() => buildProductCursorFilter('newest', invalid), /invalid/);
    }
    const newest = { ...cursor, sort: 'newest' as const, key: '2026-02-03T10:00:00.000Z' };
    assert.deepEqual(decodeProductCursor(encodeProductCursor(newest), 'newest'), newest);
    assert.deepEqual(buildProductCursorFilter('name_asc', cursor), {
        $or: [
            { name: { $gt: 'Classic Card' } },
            { name: 'Classic Card', _id: { $gt: cursor.id } },
        ],
    });
    assert.deepEqual(productSortOrder('newest'), { createdAt: -1, _id: -1 });
});

const findInventory = ((filter: { productId: { $in: mongoose.Types.ObjectId[] } }) => ({
    select() { return this; },
    sort() { return this; },
    async lean() {
        return filter.productId.$in.map(productId => ({
            productId, variantKey: 'card', onHandQuantity: 50, reservedQuantity: 15,
        }));
    },
})) as unknown as typeof InventoryItem.find;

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
    const originalInventoryFind = InventoryItem.find;
    InventoryItem.find = findInventory;
    let receivedProductFilter: Record<string, unknown> | undefined;

    const query = <T>(rows: T[]) => ({
        sort() { return this; },
        limit() { return this; },
        lean() { return Promise.resolve(rows); },
    });

    Category.find = (() => ({
        limit() {return this;},
        sort() { return this; },
        lean() { return Promise.resolve([category]); },
    })) as unknown as typeof Category.find;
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
        let responseBody: { data?: Array<{ slug: string; variants: unknown[]; pricingSlabs: Array<{ unitPricePaise: number }> }> } | undefined;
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
        assert.deepEqual(responseBody?.data?.[0].variants, [{key: 'card', available: 35}]);
        assert.equal(responseBody?.data?.[0].pricingSlabs[0].unitPricePaise, 2500);
    } finally {
        Category.find = originalCategoryFind;
        Product.find = originalProductFind;
        InventoryItem.find = originalInventoryFind;
    }
});

test('product list uses stable cursor pagination and returns a next-page token', async () => {
    process.env.MONGO_URI ??= 'mongodb://127.0.0.1:27017/catalog-contract-test';
    process.env.JWT_SECRET ??= 'catalog-contract-test-secret-with-at-least-32-characters';

    const { getProducts } = await import('../controllers/catalogController');
    const categoryId = new mongoose.Types.ObjectId();
    const category = {
        _id: categoryId,
        name: 'Cards',
        slug: 'cards',
        isActive: true,
        formSchemaVersion: 1,
        formSchema: [],
    };
    const first = {
        _id: new mongoose.Types.ObjectId('64b000000000000000000001'),
        categoryId,
        name: 'Classic Card',
        slug: 'classic-card',
        isActive: true,
        pricingSlabs: [{ minQty: 100, maxQty: null, pricePerUnit: 25 }],
    };
    const second = {
        ...first,
        _id: new mongoose.Types.ObjectId('64b000000000000000000002'),
        name: 'Elegant Card',
        slug: 'elegant-card',
    };
    const originalCategoryFind = Category.find;
    const originalProductFind = Product.find;
    const originalInventoryFind = InventoryItem.find;
    InventoryItem.find = findInventory;
    const sortOrders: Array<Record<string, 1 | -1>> = [];
    const receivedFilters: Array<Record<string, unknown>> = [];
    const query = <T>(rows: T[]) => ({
        sort(order: Record<string, 1 | -1>) { sortOrders.push(order); return this; },
        limit(_limit: number) { return this; },
        lean() { return Promise.resolve(rows); },
    });
    Category.find = (() => ({
        limit() {return this;},
        sort() { return this; },
        lean() { return Promise.resolve([category]); },
    })) as unknown as typeof Category.find;
    Product.find = ((filter: Record<string, unknown>) => {
        receivedFilters.push(filter);
        const conditions = filter.$and as Array<Record<string, unknown>> | undefined;
        return query(conditions ? [second] : [first, second]);
    }) as unknown as typeof Product.find;

    const invoke = async (cursor?: string) => {
        let body: { data?: Array<{ slug: string }>; pagination?: { nextCursor: string | null; hasMore: boolean } } = {};
        let forwardedError: unknown;
        await getProducts(
            { query: { limit: '1', sort: 'name_asc', ...(cursor ? { cursor } : {}) } } as never,
            {
                status() { return this; },
                json(value: typeof body) { body = value; return this; },
            } as never,
            ((error?: unknown) => { forwardedError = error; }) as never,
        );
        assert.equal(forwardedError, undefined);
        return body;
    };

    try {
        const pageOne = await invoke();
        assert.deepEqual(pageOne.data?.map((product) => product.slug), ['classic-card']);
        assert.equal(pageOne.pagination?.hasMore, true);
        assert.deepEqual(decodeProductCursor(pageOne.pagination?.nextCursor || ''), {
            key: 'Classic Card',
            id: first._id.toString(),
            sort: 'name_asc',
        });

        const pageTwo = await invoke(pageOne.pagination?.nextCursor || undefined);
        assert.deepEqual(pageTwo.data?.map((product) => product.slug), ['elegant-card']);
        assert.equal(pageTwo.pagination?.hasMore, false);
        assert.deepEqual(sortOrders, [{ name: 1, _id: 1 }, { name: 1, _id: 1 }]);
        assert.equal(receivedFilters[1]?.$and !== undefined, true);
    } finally {
        Category.find = originalCategoryFind;
        Product.find = originalProductFind;
        InventoryItem.find = originalInventoryFind;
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
        '/recent',
        '/products',
        '/products/:slug/templates',
        '/products/:slug',
        '/samples',
        '/offers',
    ]);
    for (const route of routes) {
        assert.equal(route.methods.get, true);
        assert.equal(route.stack.length, 1, `${route.path} should not have authentication middleware`);
    }
});
test('wire projections retain translated category fields and normalize missing upper bounds', async () => {
    const { categoryData, productData } = await import('../controllers/catalogController');
    const { priceVariant } = await import('./variants');
    const fixture = require('../../../shared/catalog.fixture.json');
    const category = new Category(fixture.category);
    const tier = { minQty: 10, unitPricePaise: 125 };
    const product = new Product({ name: 'Blue card', categoryId: category._id, pricingSlabs: [tier],
        variants: [{ ...fixture.variant, tiers: [tier] }] });
    const result = JSON.parse(JSON.stringify({ category: categoryData(category), product: productData(product, category) }));
    assert.deepEqual(result.category.localizedDescription, fixture.category.localizedDescription);
    assert.deepEqual(result.category.formSchema, fixture.category.formSchema);
    assert.equal(result.category.formSchemaVersion, 3);
    assert.deepEqual(result.product.category.formSchema, fixture.category.formSchema);
    assert.deepEqual(result.product.printVariants, [fixture.variant]);
    for (const qty of [10, 1000000])
        assert.equal(priceVariant(result.product.printVariants, undefined, { variantId: 'blue' }, qty)?.unitPricePaise, 125);
});
