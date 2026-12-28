import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { requestBudget, reserveUpload, sharedCapacity } from './capacity';
import { serverEnvironment as env } from '../config/env';
import { signAppToken } from '../auth/authService';
import { catalogImageUpload, privateReferenceUpload } from '../config/cloudinary';
import { errorHandler } from './errorHandler';

test('two listeners share actor windows, reserve before multipart and preserve callback capacity', async () => {
    const rows = new Map<string, number>();
    const slots = new Map<string, string>();
    const store: typeof sharedCapacity = {
        async increment(key) {
            rows.set(key, 1 + (rows.get(key) ?? 0));
            return rows.get(key)!;
        },
        async take(key, owner) {
            if (slots.has(key)) return false;
            slots.set(key, owner);
            return true;
        },
        async renew(key, owner) { return slots.get(key) === owner; },
        async release(key, owner) { if (slots.get(key) === owner) slots.delete(key); },
    };
    let now = 1000, processed = 0, held = false;
    const listeners = [1, 2].map(() => {
        const app = express();
        app.use(cookieParser());
        app.use(requestBudget(store, { ...env.REQUESTS_PER_MINUTE, estimate: 2, signIn: 1 }, () => now));
        app.post('/orders', reserveUpload(store, 1), privateReferenceUpload.array('attachments', 5), (req, res) => {
            processed++;
            if (!held) {
                held = true;
                setTimeout(() => res.json({ count: req.files?.length }), 200);
            } else res.end();
        });
        app.use((_req, res) => { processed++; res.sendStatus(200); });
        app.use(errorHandler);
        return app.listen(0, '127.0.0.1');
    });
    try {
        await Promise.all(listeners.map(listener => once(listener, 'listening')));
        const [a, b] = listeners.map(listener => {
            const addr = listener.address();
            assert.ok(addr && typeof addr !== 'string');
            return 'http://127.0.0.1:' + addr.port;
        });
        const estimate = (base: string, id = 'one') => fetch(base + '/orders/estimate', { method: 'POST',
            headers: { cookie: 'jwt=' + signAppToken(id, 'customer', env.JWT_SECRET) } });
        assert.equal((await estimate(a)).status, 200);
        assert.equal((await estimate(b)).status, 200);
        const busy = await estimate(a);
        assert.equal(busy.status, 429);
        assert.equal(busy.headers.get('retry-after'), '59');
        assert.equal(processed, 2);
        assert.equal((await estimate(b, 'two')).status, 200);
        now += 60000;
        assert.equal((await estimate(b)).status, 200);
        assert.equal((await fetch(a + '/auth/google')).status, 200);
        assert.equal((await fetch(b + '/auth/google')).status, 429);
        for (const path of ['/auth/google/callback', '/health', '/orders/events', '/payments/verify', '/enquiries/track/test'])
            assert.equal((await fetch(b + path)).status, 200);
        const data = new FormData();
        for (let i = 0; i < 5; i++) data.append('attachments', new Blob(['test'], { type: 'image/png' }), i + '.png');
        const request = (host: string, body: FormData) => fetch(host + '/orders', { method: 'POST', body });
        const pending = request(a, data);
        for (let i = 0; !held && i < 100; i++) await new Promise(r => setTimeout(r, 5));
        assert.ok(held);
        assert.equal((await request(b, data)).status, 429);
        assert.deepEqual(await (await pending).json(), { count: 5 });
        assert.equal(slots.size, 0);
        const tooLarge = new FormData();
        tooLarge.append('fields', 'a'.repeat(131073));
        assert.equal((await request(b, tooLarge)).status, 400);
        assert.equal((await request(b, data)).status, 200);
        const source = readFileSync(resolve(__dirname, '../server.ts'), 'utf8');
        assert.ok(source.indexOf('settleRazorpayWebhook);') < source.indexOf('requestBudget()'));
    } finally {
        listeners.forEach(listener => listener.close());
    }
});

test('multipart boundaries count file bytes separately from the entire request', async () => {
    const app = express();
    const accepted: express.RequestHandler = (req, res) => {
        res.json({ bytes: Number(req.get('content-length')) });
    };
    app.post('/photos', catalogImageUpload.single('image'), accepted);
    app.post('/proof', privateReferenceUpload.single('proof'), accepted);
    app.post('/orders', privateReferenceUpload.array('attachments', 5), accepted);
    app.use(errorHandler);
    const server = app.listen(0, '127.0.0.1');
    try {
        await once(server, 'listening');
        const address = server.address();
        assert(address && typeof address !== 'string');
        const mib = 1024 * 1024;
        for (const [path, key, size, count, expected] of [
            ['photos','image',10*mib,1,200], ['photos','image',10*mib+1,1,413],
            ['proof','proof',20*mib,1,200], ['proof','proof',20*mib+1,1,413],
            ['proof','proof',10,2,400], ['orders','attachments',10,6,400],
            ['orders','attachments',15*mib,2,200], ['orders','attachments',20*mib,5,200],
        ] as const) {
            const form = new FormData();
            const file = new Blob([new Uint8Array(size)], { type:'image/png' });
            for (let i=0; i<count; i++) form.append(key, file, i + '.png');
            const response: Response = await fetch('http://127.0.0.1:' + address.port + '/' + path, { method:'POST', body:form });
            assert.equal(response.status, expected);
            const result = await response.json();
            if (expected === 200) assert.ok(result.bytes > size*count && result.bytes < 102*mib);
            if (expected === 413) assert.ok(result.message.includes((path === 'photos' ? '10' : '20') + ' MiB'));
        }
    } finally { server.close(); }
});
