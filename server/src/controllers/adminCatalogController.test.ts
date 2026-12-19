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
    const [{ default: router }, { protectAdmin }] = await Promise.all([
        import('../routes/adminCatalogRoutes'),
        import('../middlewares/authMiddleware'),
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
        const expectedHandlers = upload ? 3 : mutation ? 2 : 1;
        assert.equal(route.stack.length, expectedHandlers, `${route.path} has unexpected middleware`);
    }

    const unauthorized = await invoke(protectAdmin, { cookies: {}, headers: {}, get: () => undefined });
    assert.equal((unauthorized.error as { statusCode?: number } | undefined)?.statusCode, 401);
});
