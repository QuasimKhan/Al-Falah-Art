import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { missingRoute, requestDiagnostics } from './requestDiagnostics';
import { errorHandler } from './errorHandler';

const marker = 'test-secret-913589';
for (const production of [false, true]) {
    test('private values never enter HTTP diagnostics, production=' + production, async () => {
        const lines: string[] = [];
        const app = express();
        app.use(requestDiagnostics(production, line => lines.push(line)));
        app.use(express.json());
        app.get('/callback', (_req, res) => res.sendStatus(200));
        app.get('/receipt/:token', (_req, res) => res.sendStatus(204));
        app.get('/track/:token', (_req, _res, next) =>
            next(Object.assign(Error(marker), { name: 'CastError' })));
        app.get('/failure', (_req, _res, next) => next(Error(marker)));
        app.use(missingRoute);
        app.use(errorHandler);
        const listener = app.listen(0, '127.0.0.1');
        try {
            await once(listener, 'listening');
            const addr = listener.address();
            assert(addr && typeof addr !== 'string');
            for (const [path, status] of [
                ['/callback?code=' + marker + '&state=' + marker, 200],
                ['/receipt/' + marker, 204],
                ['/track/' + marker, 400],
                ['/failure', 500],
                ['/missing/' + marker, 404],
                ['/invalid', 400],
            ] as const) {
                const response: Response = await fetch('http://127.0.0.1:' + addr.port + path, {
                    headers: { cookie: 'jwt=' + marker, authorization: marker, 'content-type': 'application/json' },
                    ...(path === '/invalid' ? { method: 'POST', body: '{' + marker } : {}),
                });
                assert.equal(response.status, status);
                assert.equal((await response.text()).includes(marker), false);
                const id = response.headers.get('x-request-id');
                assert(id && lines.at(-1)?.includes(id));
                if (production) assert.equal(JSON.parse(lines.at(-1)!).status, status);
            }
            assert.equal(lines.length, 6);
            assert(!lines.join('').includes(marker));
            assert(lines[1].includes('/receipt/:token'));
            assert(lines[4].includes('unmatched'));
        } finally {
            listener.close();
        }
    });
}

test('provider rejection does not print request path, credentials or response body', async t => {
    process.env.BREVO_API_KEY = marker;
    const { brevo } = await import('../services/mail');
    const diagnostic = t.mock.method(console, 'error', () => {});
    t.mock.method(globalThis, 'fetch', async () => new Response(marker, { status: 503 }));
    await assert.rejects(brevo('/contacts/' + marker, { email: marker }), /unknown outcome/);
    const events = diagnostic.mock.calls.flatMap(call => call.arguments).join(' ');
    assert.match(events, /MAIL_PROVIDER_ERROR/);
    assert.match(events, /503/);
    assert.ok(!events.includes(marker));
});

test('both proxy profiles log only allowlisted fields on every virtual host', () => {
    for (const name of ['nginx.conf', 'nginx.bootstrap.conf']) {
        const source = readFileSync(resolve(__dirname, '../../..', name), 'utf8');
        const format = source.match(/log_format studio_safe escape=json '([^']+)'/)?.[1];
        assert(format);
        assert.deepEqual(format.match(/\$\w+/g),
            ['$request_id', '$upstream_http_x_request_id', '$request_method', '$status', '$request_time']);
        const hosts = source.split(/^server \{/m).slice(1);
        assert(hosts.length);
        for (const host of hosts) {
            assert.match(host, /access_log \/var\/log\/nginx\/access.log studio_safe;/);
            assert.match(host, /error_log \/dev\/null;/);
        }
    }
});

import { registerHealth } from './health';
test('lost database leaves process liveness up and rejects readiness without caching', async () => {
    let connected = false;
    const app = express();
    app.use(requestDiagnostics(true, () => {}));
    registerHealth(app, () => connected);
    const listener = app.listen(0, '127.0.0.1');
    try {
        await once(listener, 'listening');
        const addr = listener.address();
        assert(addr && typeof addr !== 'string');
        const origin = 'http://127.0.0.1:' + addr.port;
        assert.equal((await fetch(origin + '/api/health')).status, 200);
        const failed = await fetch(origin + '/api/v1/health');
        assert.equal(failed.status, 503);
        assert.equal(failed.headers.get('cache-control'), 'private, no-store');
        assert.equal((await failed.json()).database, 'disconnected');
        connected = true;
        assert.equal((await fetch(origin + '/api/v1/health')).status, 200);
    } finally { listener.close(); }
});
