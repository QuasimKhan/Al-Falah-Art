import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { afterLogin, loginPath, staffReturn } from '../../../shared/returnPath.mjs';
import {
    createCsrfToken,
    isAllowlistedEmail,
    normalizeClientReturnTo,
    readAppToken,
    signAppToken,
    verifyCsrfToken,
} from './authService';

const secret = 's'.repeat(32);

test('issues and reads a signed app session for a verified user', () => {
    const token = signAppToken('user-123', 'customer', secret);
    const claims = readAppToken(token, secret);

    assert.equal(claims?.sub, 'user-123');
    assert.equal(claims?.role, 'customer');
});

test('return paths never accept other origins', () => {
    assert.equal(normalizeClientReturnTo('https://attacker.example'), undefined);
    assert.equal(normalizeClientReturnTo('//attacker.example'), undefined);
});

test('admin access is limited to normalized allowlisted email addresses', () => {
    assert.equal(isAllowlistedEmail(' Owner@Example.com ', ['owner@example.com']), true);
    assert.equal(isAllowlistedEmail('customer@example.com', ['owner@example.com']), false);
});

test('missing, expired, and tampered app sessions are rejected', () => {
    assert.equal(readAppToken(undefined, secret), null);
    assert.equal(readAppToken(signAppToken('user-123', 'admin', secret), 'wrong-secret'), null);
    assert.equal(readAppToken(jwt.sign(
        { role: 'admin' }, secret, { subject: 'user-123', issuer: 'al-falah-art', expiresIn: -1 },
    ), secret), null);
});

test('CSRF tokens are bound to their signed-in user and cannot be forged', () => {
    const token = createCsrfToken('user-123', secret);
    assert.equal(verifyCsrfToken(token, 'user-123', secret), true);
    assert.equal(verifyCsrfToken(token, 'another-user', secret), false);
    assert.equal(verifyCsrfToken(token, 'user-123', 'x'.repeat(32)), false);
    assert.equal(verifyCsrfToken(`${token.slice(0, -1)}x`, 'user-123', secret), false);
});

test('a typed return survives staff login and a failed retry and never grants an unauthorized role', () => {
    const id = 'a'.repeat(24);
    for (const path of ['/admin/orders?state=PRINTING%2CQUALITY_CHECK&payment=Advance+Paid&page=2&q=A%26B',
        '/admin/enquiry/' + id + '?queue=legacy&q=A%2BB&status=Revision+Requested&page=2',
        '/admin/orders?queue=legacy&q=A%2BB&status=Revision+Requested&page=2',
        '/admin/enquiry/' + id, '/admin/catalog?tab=print&product=' + id, '/admin/customers/' + id]) {
        for (const link of [loginPath(path), afterLogin(path)]) {
            const target = new URL(link, 'https://shop.test');
            assert.equal(target.pathname, '/admin/login');
            assert.equal(staffReturn(target.searchParams.get('returnTo')), path);
        }
        assert.equal(afterLogin(path, 'admin'), path);
        assert.equal(afterLogin(path, 'customer'), '/admin/login?auth=unauthorized');
    }
    for (const path of ['/account/orders/' + id, '/enquiry', '/enquiry?intent=custom&productId=' + id,
        '/products/card?quantity=100']) {
        assert.equal(afterLogin(path, 'admin'), path);
        assert.equal(afterLogin(path, 'customer'), path);
        assert.ok(afterLogin(path).endsWith('auth=failed'));
    }
    for (const unsafe of ['//other.test', 'https://other.test', '/admin/enquiry/not-an-id', '/admin/../admin',
        '/admin/orders?state=invalid', '/admin/orders?page=2&page=3', '/admin/login?returnTo=//other.test',
        '/admin/orders?q=%0D', '/products/%2f', '/admin/orders?page=0', '/account/profile#other']) {
        assert.equal(afterLogin(unsafe, 'admin'), '/admin');
        assert.equal(afterLogin(unsafe, 'customer'), '/');
    }
});
