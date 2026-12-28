import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import { createAuthMiddleware } from './authMiddleware';
import { createCsrfToken, signAppToken } from '../auth/authService';
import type { IUser } from '../models/User';
import { AppError } from '../utils/AppError';

const secret = 't'.repeat(40);

function makeUser(role: 'customer' | 'admin', id = 'user-123'): IUser {
    return {
        _id: { toString: () => id },
        email: role === 'admin' ? 'owner@example.com' : 'customer@example.com',
        role,
        isActive: true,
        save: async () => undefined,
    } as unknown as IUser;
}

function makeResponse() {
    const cookies: Array<{ name: string; value: string }> = [];
    return {
        response: {
            cookie: (name: string, value: string) => cookies.push({ name, value }),
        } as unknown as Response,
        cookies,
    };
}

test('admin API middleware rejects a signed-in customer', async () => {
    const customer = makeUser('customer');
    const middleware = createAuthMiddleware({
        jwtSecret: secret,
        csrfSecret: secret,
        findUserById: async () => customer,
        isAdminAllowlisted: async () => false,
    });
    const req = { cookies: { jwt: signAppToken('user-123', 'customer', secret) } } as unknown as Request;
    const { response } = makeResponse();
    let receivedError: unknown;

    await middleware.protectAdmin(req, response, (error?: unknown) => { receivedError = error; });

    assert.ok(receivedError instanceof AppError);
    assert.equal(receivedError.statusCode, 403);
});

test('admin API middleware rejects missing and inactive accounts', async () => {
    const inactiveCustomer = { ...makeUser('customer'), isActive: false } as IUser;
    const middleware = createAuthMiddleware({
        jwtSecret: secret,
        csrfSecret: secret,
        findUserById: async () => inactiveCustomer,
        isAdminAllowlisted: async () => false,
    });
    const req = { cookies: { jwt: signAppToken('user-123', 'customer', secret) } } as unknown as Request;
    const { response } = makeResponse();
    let receivedError: unknown;

    await middleware.protectAdmin(req, response, (error?: unknown) => { receivedError = error; });

    assert.ok(receivedError instanceof AppError);
    assert.equal(receivedError.statusCode, 401);

    const missingUserMiddleware = createAuthMiddleware({
        jwtSecret: secret,
        csrfSecret: secret,
        findUserById: async () => null,
        isAdminAllowlisted: async () => false,
    });
    const missingUserReq = { cookies: { jwt: signAppToken('user-123', 'customer', secret) } } as unknown as Request;
    receivedError = undefined;
    await missingUserMiddleware.protectAdmin(missingUserReq, response, (error?: unknown) => { receivedError = error; });
    assert.ok(receivedError instanceof AppError);
    assert.equal(receivedError.statusCode, 401);
});

test('admin role is checked against the current allowlist and refreshed after revocation', async () => {
    const formerAdmin = makeUser('admin');
    const middleware = createAuthMiddleware({
        jwtSecret: secret,
        csrfSecret: secret,
        findUserById: async () => formerAdmin,
        isAdminAllowlisted: async () => false,
    });
    const req = { cookies: { jwt: signAppToken('user-123', 'admin', secret) } } as unknown as Request;
    const { response, cookies } = makeResponse();
    let receivedError: unknown;

    await middleware.protectAdmin(req, response, (error?: unknown) => { receivedError = error; });

    assert.equal(formerAdmin.role, 'customer');
    assert.ok(receivedError instanceof AppError);
    assert.equal(receivedError.statusCode, 403);
    assert.equal(cookies.length, 1);
});

test('admin mutation middleware requires the matching user-bound CSRF cookie and header', () => {
    const middleware = createAuthMiddleware({
        jwtSecret: secret,
        csrfSecret: secret,
        findUserById: async () => null,
        isAdminAllowlisted: async () => false,
    });
    const user = makeUser('admin');
    const csrf = createCsrfToken('user-123', secret);
    const req = {
        user,
        cookies: { 'al-falah.csrf': csrf },
        get: (header: string) => header.toLowerCase() === 'x-csrf-token' ? csrf : undefined,
    } as unknown as Request;
    let receivedError: unknown;

    middleware.requireCsrf(req, {} as Response, (error?: unknown) => { receivedError = error; });
    assert.equal(receivedError, undefined);

    const missingHeader = { ...req, get: () => undefined } as unknown as Request;
    const csrfError: { value: unknown } = { value: undefined };
    middleware.requireCsrf(missingHeader, {} as Response, (error?: unknown) => { csrfError.value = error; });
    assert.ok(csrfError.value instanceof AppError);
    assert.equal(csrfError.value.statusCode, 403);
    assert.equal((csrfError.value as AppError & { code: string }).code, 'CSRF_MISMATCH');
});
