import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import {
    consumeOAuthState,
    createOAuthState,
    createCsrfToken,
    isAllowlistedEmail,
    normalizeClientReturnTo,
    readAppToken,
    signAppToken,
    verifyCsrfToken,
} from './authService';
import type { OAuthStateSession } from './authService';

const secret = 's'.repeat(32);

test('issues and reads a signed app session for a verified user', () => {
    const token = signAppToken('user-123', 'customer', secret);
    const claims = readAppToken(token, secret);

    assert.equal(claims?.sub, 'user-123');
    assert.equal(claims?.role, 'customer');
});

test('OAuth state is accepted once and invalid state is rejected', () => {
    const session: OAuthStateSession = {};
    const state = createOAuthState(session, 1000, '/enquiry');
    assert.equal(session.googleOAuthState?.returnTo, '/enquiry');

    assert.equal(consumeOAuthState(session, state, 1500), true);
    assert.equal(consumeOAuthState(session, state, 1600), false);

    const secondSession = {};
    createOAuthState(secondSession, 1000);
    assert.equal(consumeOAuthState(secondSession, 'attacker-controlled-state', 1500), false);
    assert.equal(normalizeClientReturnTo('https://attacker.example'), undefined);
    assert.equal(normalizeClientReturnTo('//attacker.example'), undefined);
});

test('OAuth state expires after its short-lived session window', () => {
    const session = {};
    const state = createOAuthState(session, 1000);

    assert.equal(consumeOAuthState(session, state, 1000 + 10 * 60 * 1000 + 1), false);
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
