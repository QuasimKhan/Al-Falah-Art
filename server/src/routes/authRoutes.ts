import { NextFunction, Request, Response, Router } from 'express';
import { logoutAdmin, getMe } from '../controllers/authController';
import { requireUser } from '../middlewares/authMiddleware';
import { completeGoogleSignIn } from '../controllers/authController';
import passport, { googleOAuthConfigured } from '../auth/passport';
import { afterLogin } from '../../../shared/returnPath.mjs';
import { beginAttempt, takeAttempt } from '../auth/oauthAttempts';
import { serverEnvironment } from '../config/env';
import { AppError } from '../utils/AppError';

const router = Router();

const requireGoogleOAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!googleOAuthConfigured) {
        return res.status(503).json({ success: false, message: 'Google sign-in is not configured' });
    }
    if (req.protocol + '://' + req.get('host') !== serverEnvironment.apiOrigin)
        return next(new AppError('Check the public API address and forwarded HTTPS scheme.', 400));
    next();
};

const startGoogleSignIn = async (req: Request, res: Response, next: NextFunction) => {
    const state = await beginAttempt(req, res);
    return passport.authenticate('google', { scope: ['profile', 'email'], session: false, state })(req, res, next);
};

function signInFailure(res: Response, reason = 'failed') {
    const target = new URL(afterLogin(res.locals.googleOAuthReturnTo), serverEnvironment.CLIENT_URL);
    target.searchParams.set('auth', reason);
    return res.redirect(target.href);
}

const finishGoogleSignIn = async (req: Request, res: Response, next: NextFunction) => {
    const attempt = await takeAttempt(req, res);
    if (!attempt) return signInFailure(res, 'expired');
    res.locals.googleOAuthReturnTo = attempt.returnTo;
    if (req.query.error || typeof req.query.code !== 'string' || !req.query.code) return signInFailure(res);
    return passport.authenticate('google', { session: false }, (err: unknown, user?: Express.User) => {
        if (err || !user?.isActive) return signInFailure(res);
        req.user = user;
        return completeGoogleSignIn(req, res, next);
    })(req, res, next);
};

router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
router.post('/logout', logoutAdmin);
router.get('/me', requireUser, getMe);
router.get('/google', requireGoogleOAuth, startGoogleSignIn);
router.get('/google/failure', (_req, res) => signInFailure(res));
router.get('/google/callback', requireGoogleOAuth, finishGoogleSignIn);

export default router;
