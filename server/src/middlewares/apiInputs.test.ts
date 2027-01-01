import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { validateParams, validateQuery } from './apiInputs';
import { errorHandler } from './errorHandler';
import { encodeProductCursor } from '../services/catalogReadContract';

test('reject malformed route inputs before business handlers and keep private responses uncacheable', async () => {
    const app = express();
    app.use('/api/v1', validateQuery);
    const id = 'a'.repeat(24);
    const cursor = encodeProductCursor({ key: 'Card', id, sort: 'name_desc' });
    const fixtures = [
        ['admin', '/catalog/products/:id', '/catalog/products/malformed'],
        ['admin/orders', '/:id/proofs/:proofId/url', '/' + id + '/proofs/invalid/url'],
        ['orders', '/:id/attachments/:index/url', '/' + id + '/attachments/-1/url'],
        ['orders', '/:id', '/123'],
        ['catalog', '/products/:slug', '/products/card%2Fother'],
        ['enquiries', '/track/:trackingToken', '/track/x'],
        ['notifications', '/:id/read', '/bad/read'],
        ['records', '/receipt/:token', '/receipt/x'],
        ['mail', '/unsubscribe/:token', '/unsubscribe/' + id + '.bad'],
        ['admin', '/customers/:id', '/customers/wrong'],
    ];
    for (const [family, path] of fixtures) {
        const router = express.Router();
        const prefix = '/api/v1/' + family;
        validateParams(router, prefix);
        router.all(path, (_req, res) => res.sendStatus(204));
        app.use(prefix, router);
    }
    app.use((_req, res) => res.sendStatus(204));
    app.use(errorHandler);
    const listener = app.listen(0, '127.0.0.1');
    try {
        await once(listener, 'listening');
        const addr = listener.address();
        assert.ok(addr && typeof addr !== 'string');
        const port = addr.port;
        async function check(path: string, expected: number) {
            const response = await fetch('http://127.0.0.1:' + port + '/api/v1/' + path);
            assert.equal(response.status, expected, path);
            if (expected !== 204 || !path.startsWith('catalog/'))
                assert.match(response.headers.get('cache-control') ?? '', /private, no-store/);
            if (expected !== 204) assert.equal((await response.json()).success, false);
        }
        for (const [family, , path] of fixtures) await check(family + path, 404);
        for (const path of [
            'auth/google?returnTo=a&returnTo=b', 'auth/google/callback?state=a&state=b', 'payments/verify?id=x',
            'customers/me?fields=*', 'notifications?limit=99', 'mail/status?id=1', 'mail/status?page=0', 'mail/status?campaignPage=1&campaignPage=2', 'enquiries/admin?sort=x',
            'orders/me?page=0', 'admin/metrics?month=2026-13', 'admin/inventory?history=maybe',
            'records/export?from=2026-02-29', 'records/export?from=2026-03-02&to=2026-03-01',
            'records/export?scope=all&state=PRINTING', 'records/export?scope=enquiries&state=PRINTING',
            'records/export?scope=all&q=customer', 'records/export?scope=invalid',
            'records/export?format=unknown', 'admin/orders?payment=unknown', 'admin/orders?page=NaN',
            'admin/orders?state=COMPLETED,other', 'admin/orders?q=one&q=two', 'catalog/products?sort=unknown',
            'catalog/recent?ids=abc', 'catalog/products?cursor=invalid', 'catalog/products?cursor=' + cursor,
            'catalog/products?limit=51', 'catalog/products?sort=newest&cursor=' + encodeProductCursor({ key: 'no date', id }),
        ]) await check(path, 400);
        for (const path of ['mail/status?page=2&campaignPage=1', 'orders/' + id, 'orders/' + id + '/attachments/5/url', 'auth/google/callback?state=a&scope=profile&code=test',
            'catalog/products?search=&category=&limit=24', 'catalog/products?sort=name_desc&cursor=' + cursor,
            'records/export?scope=enquiries&state=Under+Review&preview=1',
            'records/export?scope=orders&q=A%2BB&state=PRINTING,QUALITY_CHECK',
            'records/export?scope=all&format=print', 'admin/orders?q=&state=PRINTING,QUALITY_CHECK&payment=&page=1', 'records/export?state=&from=&to=&format=csv',
            'admin/orders/' + id + '/proofs/' + id + '/url?download=0']) await check(path, 204);
    } finally { listener.close(); }
});

test('an unconfigured Google route returns a traceable 503 before initiating a provider request', async t => {
    const { googleOAuthConfigured } = await import('../auth/passport');
    if (googleOAuthConfigured) return t.skip('Requires the isolated unconfigured test profile');
    const { app } = await import('../server');
    const { sharedCapacity } = await import('./capacity');
    t.mock.method(sharedCapacity,'increment',async () => 1);
    t.mock.method(console,'log',() => {});
    const listener = app.listen(0,'127.0.0.1');
    t.after(() => { listener.close(); });
    await once(listener,'listening');
    const address = listener.address();
    assert.ok(address && typeof address !== 'string');
    const response = await fetch('http://127.0.0.1:'+address.port+'/api/v1/auth/google',{redirect:'manual'});
    assert.equal(response.status,503);
    assert.ok(response.headers.get('x-request-id'));
    assert.equal(response.headers.get('set-cookie'),null);
    assert.match(response.headers.get('cache-control') ?? '',/no-store/);
});

// Use the actual mounted application with in-memory identities and terminal
// sentinels. This verifies who reaches a controller, independently of the
// controller-level owner, signed-link and payload tests.
test('all mounted API boundaries match the expected role and CSRF policy', async t => {
    const { app } = await import('../server');
    const { sharedCapacity } = await import('./capacity');
    const { serverEnvironment: env } = await import('../config/env');
    const { createCsrfToken, signAppToken } = await import('../auth/authService');
    const { default: User } = await import('../models/User');
    const { default: Allowlist } = await import('../models/AdminAllowlist');
    const {Audit}=await import('../models/Activity');
    t.mock.method(Audit,'create',async()=>({}));
    t.mock.method(sharedCapacity, 'increment', async () => 1);
    t.mock.method(console, 'log', () => {});
    const people = ['guest','customer','other','disabled','admin','revoked'];
    const ids = people.map((_,i) => String(i+1).repeat(24));
    t.mock.method(User, 'findById', async (id: string) => ({
        _id: id, isActive: id !== ids[3], email: people[ids.indexOf(id)] + '@example.test',
        role: id === ids[4] || id === ids[5] ? 'admin' : 'customer', save: async () => {},
    }));
    t.mock.method(Allowlist, 'findOne', ({ email }: { email: string }) => ({
        lean: async () => ({ isActive: email === 'admin@example.test' }),
    }));
    const mounts = ['mail','records','catalog','admin','enquiries','auth','payments','orders','admin/orders',
        'notifications','customers','admin','cart','','',''];
    type Layer = {
        handle: express.RequestHandler & { stack?: Layer[] };
        route?: { path: string; methods: Record<string,boolean>; stack: Layer[] };
    };
    let reached = 0;
    const requests: { path:string; method:string; staff:boolean; user:boolean }[] = [];
    function register(layer: Layer, prefix:string) {
        if (!layer.route) return;
        const { path, methods, stack } = layer.route;
        const full = (prefix+path).replace(/\/$/,'');
        const staff = /^\/api\/v1\/(admin\/|enquiries\/admin|mail\/(status|retry|resolve|campaigns)|records\/(renew|export|:id))/.test(full);
        const user = /^\/api\/v1\/(customers|notifications|mail\/preference|auth\/me|payments\/verify|enquiries$|reviews(?!\/product)|cart$|orders(?!\/estimate))/.test(full);
        const route = full.replace(/:id|:proofId/g, ids[1]).replace(':slug','cards').replace(':index','0')
            .replace(':trackingToken','valid_reference').replace(':token',prefix.endsWith('/mail') ? ids[1]+'.'+'b'.repeat(64) : 'valid_reference')
            + (full.endsWith('/catalog/recent') ? '?ids='+ids[1] : '');
        const method = methods._all ? 'GET' : Object.keys(methods)[0].toUpperCase();
        const sentinel: express.RequestHandler = (_req,res) => { reached++; res.sendStatus(204); };
        // OAuth configuration is covered separately. Avoid a live redirect.
        const terminal = stack[full.includes('/auth/google') ? 0 : stack.length-1];
        t.mock.method(terminal, 'handle', sentinel);
        requests.push({ path:route, method, staff, user });
    }
    for (const layer of app.router.stack as unknown as Layer[]) {
        if (layer.route) register(layer,'');
        else if (layer.handle.stack) {
            const prefix = ('/api/v1/'+mounts.shift()).replace(/\/$/,'');
            for (const item of layer.handle.stack) register(item,prefix);
        }
    }
    assert.equal(mounts.length,0);
    assert.equal(requests.length,123);
    const listener = app.listen(0,'127.0.0.1');
    try {
        await once(listener, 'listening');
        const address = listener.address();
        assert(address && typeof address !== 'string');
        const origin = 'http://127.0.0.1:'+address.port;
        let checked = 0;
        for (const [i, person] of people.entries()) {
            const csrf = createCsrfToken(ids[i],env.csrfSecret);
            const token = signAppToken(ids[i],i>=4?'admin':'customer',env.JWT_SECRET);
            const cookie = 'jwt='+token+'; al-falah.csrf='+csrf;
            for (const {path,method,staff,user} of requests) {
                const expected = !(user||staff) ? 204 : i===0||i===3 ? 401 : staff && i!==4 ? 403 : 204;
                async function check(signed:boolean, status:number) {
                    const before = reached;
                    const response = await fetch(origin+path, {method,redirect:'manual',
                        headers: i===0?{}:{cookie,...(signed && {'x-csrf-token':csrf})}});
                    const name = [method,path,person,signed].join(' ');
                    assert.equal(response.status,status,name);
                    assert.equal(reached-before,status===204?1:0,name);
                    if (!path.startsWith('/api/v1/catalog/'))
                        assert.match(response.headers.get('cache-control') ?? '', /no-store/, name);
                    const text = await response.text();
                    assert.ok(!text.includes(token) && !text.includes(csrf),name);
                    checked++;
                }
                if ((staff || user) && expected===204 && method!=='GET') await check(false,403);
                await check(true,expected);
            }
        }
        t.diagnostic(checked+' synthetic identity/CSRF checks across '+requests.length+' registrations');
    } finally { listener.close(); }
});
