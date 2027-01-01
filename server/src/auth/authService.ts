import crypto from 'node:crypto';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { UserRole } from '../models/User';

export interface AppTokenClaims extends JwtPayload {
    sub: string;
    role: UserRole;
}

const CSRF_TOKEN_DOMAIN = 'al-falah-art:csrf:v1';

export function normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
}

export function isAllowlistedEmail(email: string, allowlist: readonly string[]): boolean {
    const normalizedEmail = normalizeEmail(email);
    return allowlist.some((entry) => normalizeEmail(entry) === normalizedEmail);
}

export { normalizeClientReturnTo } from '../../../shared/returnPath.mjs';

export function signAppToken(userId: string, role: UserRole, secret: string, sessionVersion=0): string {
    return jwt.sign({ role,sessionVersion }, secret, {
        subject: userId,
        issuer: 'al-falah-art',
        expiresIn: '7d',
    });
}

export function readAppToken(token: string | undefined, secret: string): AppTokenClaims | null {
    if (!token) return null;

    try {
        const decoded = jwt.verify(token, secret, { issuer: 'al-falah-art' });
        if (typeof decoded === 'string' || typeof decoded.sub !== 'string') return null;
        if (decoded.role !== 'customer' && decoded.role !== 'admin') return null;
        return decoded as AppTokenClaims;
    } catch {
        return null;
    }
}

export function createCsrfToken(userId: string, secret: string): string {
    const subject = Buffer.from(userId, 'utf8').toString('base64url');
    const nonce = crypto.randomBytes(32).toString('base64url');
    const payload = `${subject}.${nonce}`;
    const signature = crypto.createHmac('sha256', secret)
        .update(`${CSRF_TOKEN_DOMAIN}:${payload}`)
        .digest('base64url');
    return `${payload}.${signature}`;
}

export function verifyCsrfToken(token: string | undefined, userId: string, secret: string): boolean {
    if (!token) return false;

    const [subject, nonce, signature, ...extra] = token.split('.');
    if (!subject || !nonce || !signature || extra.length > 0) return false;

    let decodedSubject: string;
    try {
        decodedSubject = Buffer.from(subject, 'base64url').toString('utf8');
    } catch {
        return false;
    }
    if (decodedSubject !== userId) return false;

    const payload = `${subject}.${nonce}`;
    const expected = Buffer.from(crypto.createHmac('sha256', secret)
        .update(`${CSRF_TOKEN_DOMAIN}:${payload}`)
        .digest('base64url'));
    const received = Buffer.from(signature);
    return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}
