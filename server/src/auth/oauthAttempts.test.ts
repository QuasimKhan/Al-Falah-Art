import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { beginAttempt, takeAttempt, OAuthAttempt } from './oauthAttempts';
import { createCsrfToken, signAppToken, readAppToken } from './authService';
import { logoutAdmin } from '../controllers/authController';
import { serverEnvironment as env } from '../config/env';
import jwt from 'jsonwebtoken';

function browser(cookies: Record<string, string> = {}) {
    const cleared: string[] = [];
    const headers: Record<string, string> = { origin: env.CLIENT_URL };
    let status = 200, data: {cleanup?: string} = {};
    const req = { cookies, query: {}, get: (key: string) => headers[key] } as unknown as Request;
    const res = {
        cookie(name: string, value: string, options: {maxAge: number; httpOnly: boolean}) {
            assert.ok(options.httpOnly && options.maxAge === 600000);
            cookies[name] = value;
        },
        clearCookie(name: string) { cleared.push(name); delete cookies[name]; },
        set() { return this; },
        status(n: number) { status = n; return this; },
        json(v: typeof data) { data = v; return this; },
    } as unknown as Response;
    return { req, res, headers, cookies, cleared, result: () => ({ status, data }) };
}

for (const existing of [false, true]) for (const reverse of [false, true]) {
    test('independent attempts, existing=' + existing + ', reverse=' + reverse, async t => {
        const rows = new Map<string, {expiresAt: Date; returnTo: string}>();
        t.mock.method(OAuthAttempt, 'create', async (row: { _id: string; expiresAt: Date; returnTo: string }) =>
            rows.set(row._id, row));
        t.mock.method(OAuthAttempt, 'findOneAndDelete', async (where: { _id: string; expiresAt: { $gt: Date } }) => {
            const row = rows.get(where._id);
            if (!row || row.expiresAt <= where.expiresAt.$gt) return null;
            rows.delete(where._id);
            return row;
        });
        const jar: Record<string, string> = existing ? { 'al-falah.oauth': 'old', jwt: 'existing' } : {};
        const tabs = [browser({ ...jar }), browser({ ...jar })];
        const paths = ['/enquiry', '/account/orders'];
        const states = await Promise.all(tabs.map((tab, i) => {
            tab.req.query.returnTo = paths[i];
            return beginAttempt(tab.req, tab.res, 1000);
        }));
        const callback = browser({ ...tabs[0].cookies, ...tabs[1].cookies });
        const stranger = browser();
        stranger.req.query.state = states[0];
        assert.equal(await takeAttempt(stranger.req, stranger.res, 1001), null);
        for (const i of reverse ? [1, 0] : [0, 1]) {
            callback.req.query.state = states[i];
            const replay = browser({ ...callback.cookies });
            replay.req.query.state = states[i];
            const pair = await Promise.all([takeAttempt(callback.req, callback.res, 1001), takeAttempt(replay.req, replay.res, 1001)]);
            assert.deepEqual(pair.filter(Boolean).map(item => item?.returnTo), [paths[i]]);
        }
        assert.equal(rows.size, 0);
        const failed = await beginAttempt(callback.req, callback.res, 1000);
        const next = await beginAttempt(callback.req, callback.res, 1000);
        callback.req.query = { state: failed, error: 'access_denied' };
        assert.ok(await takeAttempt(callback.req, callback.res, 1001));
        callback.req.query = { state: next };
        assert.ok(await takeAttempt(callback.req, callback.res, 1002));
        callback.req.query.state = await beginAttempt(callback.req, callback.res, 1000);
        assert.equal(await takeAttempt(callback.req, callback.res, 601000), null);
        for (let i = 0; i < 8; i++) await beginAttempt(callback.req, callback.res);
        await assert.rejects(beginAttempt(callback.req, callback.res), /ten minutes/);
    });
}

test('logout verifies origin and current proof before clearing cookies and survives a failed store', async t => {
    const csrf = createCsrfToken('user', env.csrfSecret);
    const b = browser({ jwt: signAppToken('user', 'customer', env.JWT_SECRET), 'al-falah.csrf': csrf,
        'al-falah.oauth': 'legacy', ['al-falah.oauth.' + 'a'.repeat(64)]: 'b'.repeat(64) });
    await assert.rejects(logoutAdmin(b.req, b.res), { code: 'CSRF_MISMATCH' });
    b.headers['x-csrf-token'] = createCsrfToken('user', env.csrfSecret);
    await assert.rejects(logoutAdmin(b.req, b.res), { code: 'CSRF_MISMATCH' });
    b.headers['x-csrf-token'] = csrf;
    b.headers.origin = 'https://unrelated.example';
    await assert.rejects(logoutAdmin(b.req, b.res), /storefront/);
    assert.equal(b.cleared.length, 0);
    b.headers.origin = env.CLIENT_URL;
    let calls = 0;
    t.mock.method(OAuthAttempt, 'deleteMany', async () => { if (!calls++) throw Error('offline'); });
    await logoutAdmin(b.req, b.res);
    assert.equal(b.result().status, 503);
    assert.deepEqual(b.cookies, {});
    const cleanup = b.result().data.cleanup;
    assert.ok(cleanup);
    assert.equal(readAppToken(cleanup, env.JWT_SECRET), null);
    const retry = browser({ jwt: 'new-session' });
    retry.req.body = { cleanup };
    await logoutAdmin(retry.req, retry.res);
    assert.equal(retry.cookies.jwt, 'new-session');
    assert.equal(calls, 2);
    for (const token of [undefined, jwt.sign({ role: 'customer' }, env.JWT_SECRET,
        { subject: 'user', issuer: 'al-falah-art', expiresIn: -1 })]) {
        const expired = browser(token ? { jwt: token } : {});
        await logoutAdmin(expired.req, expired.res);
        await logoutAdmin(expired.req, expired.res);
        assert.deepEqual(expired.cookies, {});
        assert.equal(expired.result().status, 200);
    }
});
