import { NextFunction, Request, Response, Router } from 'express';
import { logoutAdmin, getMe } from '../controllers/authController';
import { requireUser } from '../middlewares/authMiddleware';
import { completeGoogleSignIn } from '../controllers/authController';
import passport, { googleOAuthConfigured } from '../auth/passport';
import { consumeOAuthState, createOAuthState, normalizeClientReturnTo } from '../auth/authService';
import { OAUTH_SESSION_COOKIE_NAME } from '../auth/cookies';
import { serverEnvironment } from '../config/env';
import { AppError } from '../utils/AppError';

const router = Router();

const requireGoogleOAuth = (_req: Request, res: Response, next: NextFunction) => {
    if (!googleOAuthConfigured) {
        return res.status(503).json({ success: false, message: 'Google sign-in is not configured' });
    }
    next();
};

const startGoogleSignIn = (req: Request, res: Response, next: NextFunction) => {
    const state = createOAuthState(req.session, Date.now(), req.query.returnTo);
    req.session.save((error) => {
        if (error) return next(error);
        return passport.authenticate('google', {
            scope: ['profile', 'email'],
            state,
        })(req, res, next);
    });
};

const validateGoogleState = (req: Request, res: Response, next: NextFunction) => {
    const returnTo = req.session.googleOAuthState?.returnTo;
    const validState = consumeOAuthState(req.session, req.query.state);
    if (!validState) {
        req.session.destroy(() => {
            res.clearCookie(OAUTH_SESSION_COOKIE_NAME, {
                httpOnly: true,
                secure: serverEnvironment.NODE_ENV === 'production',
                sameSite: 'lax',
                path: '/',
            });
            res.status(401).json({ success: false, message: 'Invalid or expired sign-in state' });
        });
        return;
    }

    req.session.googleOAuthReturnTo = returnTo;
    req.session.save(next);
};

const redirectGoogleSignInFailure = (req: Request, res: Response, next: NextFunction) => {
    const returnTo = normalizeClientReturnTo(req.session?.googleOAuthReturnTo) ?? '/';
    const destination = returnTo === '/admin/login' ? '/admin/login?auth=failed' : `${returnTo}?auth=failed`;

    if (!req.session) return res.redirect(`${serverEnvironment.CLIENT_URL}${destination}`);
    req.session.destroy((error) => {
        if (error) return next(error);
        res.clearCookie(OAUTH_SESSION_COOKIE_NAME, {
            httpOnly: true,
            secure: serverEnvironment.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
        });
        return res.redirect(`${serverEnvironment.CLIENT_URL}${destination}`);
    });
};

router.post('/logout', logoutAdmin);
router.get('/me', requireUser, getMe);
router.get('/google', requireGoogleOAuth, startGoogleSignIn);
router.get('/google/failure', redirectGoogleSignInFailure);
router.get(
    '/google/callback',
    requireGoogleOAuth,
    validateGoogleState,
    passport.authenticate('google', {
        session: false,
        failureRedirect: '/api/v1/auth/google/failure',
    }),
    completeGoogleSignIn,
);

export default router;
