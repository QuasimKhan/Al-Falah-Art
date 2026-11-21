import { CookieOptions, Response } from 'express';
import { serverEnvironment } from '../config/env';

export const AUTH_COOKIE_NAME = 'jwt';
export const OAUTH_SESSION_COOKIE_NAME = 'al-falah.oauth';
export const CSRF_COOKIE_NAME = 'al-falah.csrf';
const appCookieMaxAge = 7 * 24 * 60 * 60 * 1000;

export function authCookieOptions(): CookieOptions {
    return {
        httpOnly: true,
        secure: serverEnvironment.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: appCookieMaxAge,
    };
}

export function clearAuthCookies(res: Response): void {
    res.clearCookie(AUTH_COOKIE_NAME, {
        httpOnly: true,
        secure: serverEnvironment.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
    });
    res.clearCookie(OAUTH_SESSION_COOKIE_NAME, {
        httpOnly: true,
        secure: serverEnvironment.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
    });
    res.clearCookie(CSRF_COOKIE_NAME, {
        secure: serverEnvironment.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
    });
}

export function setCsrfCookie(res: Response, token: string): void {
    res.cookie(CSRF_COOKIE_NAME, token, {
        httpOnly: false,
        secure: serverEnvironment.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: appCookieMaxAge,
    });
}
