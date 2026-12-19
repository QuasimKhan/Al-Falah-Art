import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';
import { serverEnvironment } from '../config/env';
import { clearAuthCookies, authCookieOptions, setCsrfCookie, CSRF_COOKIE_NAME } from '../auth/cookies';
import { createCsrfToken, verifyCsrfToken, normalizeClientReturnTo, signAppToken } from '../auth/authService';

export const logoutAdmin = (req: Request, res: Response, next: NextFunction) => {
    const finishLogout = (error?: Error) => {
        if (error) return next(error);
        clearAuthCookies(res);
        return res.json({ success: true, message: 'Logged out successfully' });
    };

    if (req.session) {
        req.session.destroy((error) => finishLogout(error ?? undefined));
    } else {
        finishLogout();
    }
};

export const completeGoogleSignIn = (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !req.user.isActive) {
        return next(new AppError('Google account is not authorized', 403));
    }

    const token = signAppToken(req.user._id.toString(), req.user.role, serverEnvironment.JWT_SECRET);
    const csrfToken = createCsrfToken(req.user._id.toString(), serverEnvironment.csrfSecret);
    const returnTo = normalizeClientReturnTo(req.session?.googleOAuthReturnTo);
    const destination = req.user.role === 'admin'
        ? '/admin'
        : returnTo === '/admin/login' ? '/admin/login?auth=unauthorized' : returnTo ?? '/';
    const finish = (error?: Error) => {
        if (error) return next(error);
        clearAuthCookies(res);
        res.cookie('jwt', token, authCookieOptions());
        setCsrfCookie(res, csrfToken);
        return res.redirect(`${serverEnvironment.CLIENT_URL}${destination}`);
    };

    if (req.session) {
        req.session.destroy((error) => finish(error ?? undefined));
    } else {
        finish();
    }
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
                pictureUrl: req.user.pictureUrl,
                role: req.user.role,
                csrfToken: csrf,
            },
        });
    } else {
        res.status(401).json({ success: false, message: 'Not authorized' });
    }
};