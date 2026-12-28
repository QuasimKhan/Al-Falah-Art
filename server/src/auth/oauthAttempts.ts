import { createHmac, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { model, Schema } from 'mongoose';
import type { Request, Response } from 'express';
import { serverEnvironment as env } from '../config/env';
import { normalizeClientReturnTo } from './authService';
import { authCookieOptions, OAUTH_SESSION_COOKIE_NAME } from './cookies';
import { AppError } from '../utils/AppError';

const ttl = 600_000;
const limit = 8;
const prefix = OAUTH_SESSION_COOKIE_NAME + '.';
const key = env.OAUTH_SESSION_SECRET ?? env.JWT_SECRET;
const cleanupIssuer = 'al-falah-art:oauth-cleanup';
const hex = /^[0-9a-f]{64}$/;
const cookieOptions = { ...authCookieOptions(), path: '/api/v1/auth', sameSite: 'lax' as const };
const schema = new Schema({
    _id: { type: String, required: true },
    returnTo: String,
    expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false });
export const OAuthAttempt = model('OAuthAttempt', schema, 'oauth_attempts');

function identity(state: string, nonce: string) {
    return createHmac('sha256', key).update('attempt:' + state + ':' + nonce).digest('hex');
}

function pending(req: Request) {
    return Object.entries(req.cookies ?? {}).flatMap(([name, nonce]) => {
        const state = name.slice(prefix.length);
        return name.startsWith(prefix) && hex.test(state) && typeof nonce === 'string' && hex.test(nonce)
            ? [{ name, id: identity(state, nonce) }] : [];
    });
}

// Each tab gets an independent cookie, including two simultaneous first visits.
// A bearer state alone cannot identify the record without its browser nonce.
export async function beginAttempt(req: Request, res: Response, now = Date.now()) {
    if (pending(req).length >= limit)
        throw new AppError('Finish an open sign-in or wait ten minutes before trying again.', 429);
    const state = randomBytes(32).toString('hex');
    const nonce = randomBytes(32).toString('hex');
    await OAuthAttempt.create({ _id: identity(state, nonce), expiresAt: new Date(now + ttl),
        returnTo: normalizeClientReturnTo(req.query.returnTo) });
    res.cookie(prefix + state, nonce, { ...cookieOptions, maxAge: ttl });
    return state;
}

export async function takeAttempt(req: Request, res: Response, now = Date.now()) {
    const state = req.query.state;
    if (typeof state !== 'string' || !hex.test(state)) return null;
    const name = prefix + state;
    const nonce = req.cookies?.[name];
    if (typeof nonce !== 'string' || !hex.test(nonce)) return null;
    const attempt = await OAuthAttempt.findOneAndDelete({
        _id: identity(state, nonce), expiresAt: { $gt: new Date(now) },
    });
    res.clearCookie(name, cookieOptions);
    return attempt;
}

// A retry can only discard these already-detached attempts. It cannot sign a
// user in, clear a newer session, or affect attempts started after logout.
export async function discardAttempts(req: Request, res: Response, retry?: unknown) {
    let ids: string[];
    if (retry !== undefined) {
        try {
            if (typeof retry !== 'string' || retry.length > 8192) throw Error();
            const payload = jwt.verify(retry, key, { issuer: cleanupIssuer, algorithms: ['HS256'] });
            if (typeof payload === 'string' || !Array.isArray(payload.ids) || !payload.ids.every(id => hex.test(id))) throw Error();
            ids = payload.ids;
        } catch { throw new AppError('Cleanup expired. Temporary sign-ins expire after ten minutes.', 400); }
    } else {
        ids = pending(req).map(({ name, id }) => {
            res.clearCookie(name, cookieOptions);
            return id;
        });
    }
    if (!ids.length) return;
    try {
        await OAuthAttempt.deleteMany({ _id: { $in: ids } });
    } catch {
        return retry ?? jwt.sign({ ids }, key, { issuer: cleanupIssuer, expiresIn: ttl / 1000 });
    }
}
