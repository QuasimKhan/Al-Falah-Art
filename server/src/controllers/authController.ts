import { Request, Response, NextFunction } from 'express';
import { AppError, SessionError } from '../utils/AppError';
import { serverEnvironment } from '../config/env';
import { clearAuthCookies, authCookieOptions, setCsrfCookie, CSRF_COOKIE_NAME } from '../auth/cookies';
import { discardAttempts } from '../auth/oauthAttempts';
import { matchesCsrf } from '../middlewares/authMiddleware';
import { afterLogin } from '../../../shared/returnPath.mjs';
import { readAppToken, createCsrfToken, verifyCsrfToken, signAppToken } from '../auth/authService';

export const logoutAdmin = async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.get('origin') !== serverEnvironment.CLIENT_URL)
        throw new AppError('Sign out from the storefront.', 403);
    const retry = req.body?.cleanup;
    if (retry === undefined) {
        const claims = readAppToken(req.cookies?.jwt, serverEnvironment.JWT_SECRET);
        if (claims && !matchesCsrf(req, claims.sub, serverEnvironment.csrfSecret))
            throw new SessionError('CSRF_MISMATCH');
        clearAuthCookies(res);
    }
    const cleanup = await discardAttempts(req, res, retry);
    if (cleanup) return res.status(503).json({ success: false, code: 'CLEANUP_PENDING', cleanup,
        message: 'Signed out. Temporary sign-in cleanup needs a retry.' });
    return res.json({ success: true });
};

export const completeGoogleSignIn = (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !req.user.isActive) {
        return next(new AppError('Google account is not authorized', 403));
    }

    const token = signAppToken(req.user._id.toString(), req.user.role, serverEnvironment.JWT_SECRET,req.user.sessionVersion);
    const csrfToken = createCsrfToken(req.user._id.toString(), serverEnvironment.csrfSecret);
    const destination = afterLogin(res.locals.googleOAuthReturnTo, req.user.role);
    res.cookie('jwt', token, authCookieOptions());
    setCsrfCookie(res, csrfToken);
    const target = new URL(destination, serverEnvironment.CLIENT_URL);
    if (!target.searchParams.has('auth')) target.searchParams.set('auth', 'signed-in');
    return res.redirect(target.href);
};

export const getMe = (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.user) {
        const userId = req.user._id.toString();
        let csrf = req.cookies?.[CSRF_COOKIE_NAME];
        if (typeof csrf !== 'string' || !verifyCsrfToken(csrf, userId, serverEnvironment.csrfSecret)) {
            csrf = createCsrfToken(userId, serverEnvironment.csrfSecret);
            setCsrfCookie(res, csrf);
        }
        res.json({
            success: true,
            data: {
                id: req.user._id,
                name: req.user.name,
                email: req.user.email,
                assistance:req.user.assistance,
                pictureUrl: req.user.pictureUrl,
                role: req.user.role,
                csrfToken: csrf,
            },
        });
    } else {
        res.status(401).json({ success: false, message: 'Not authorized' });
    }
};
