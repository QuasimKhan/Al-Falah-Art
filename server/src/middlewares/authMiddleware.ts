import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { serverEnvironment } from '../config/env';
import { AUTH_COOKIE_NAME, authCookieOptions } from '../auth/cookies';
import { readAppToken, signAppToken, verifyCsrfToken } from '../auth/authService';
import { isAdminAllowlisted } from '../auth/passport';
import User, { IUser } from '../models/User';
import { AppError } from '../utils/AppError';

interface AuthMiddlewareDependencies {
    jwtSecret: string;
    csrfSecret: string;
    findUserById: (id: string) => Promise<IUser | null>;
    isAdminAllowlisted: (email: string) => Promise<boolean>;
}

export function createAuthMiddleware(dependencies: AuthMiddlewareDependencies) {
    const loadCurrentUser = async (req: Request, res: Response): Promise<IUser> => {
        const claims = readAppToken(req.cookies?.[AUTH_COOKIE_NAME], dependencies.jwtSecret);
        if (!claims) throw new AppError('Not authorized', 401);

        const user = await dependencies.findUserById(claims.sub);
        if (!user || !user.isActive) throw new AppError('Not authorized', 401);

        // The current allowlist is authoritative so removing an admin takes effect
        // without waiting for the browser's signed session to expire.
        const role = await dependencies.isAdminAllowlisted(user.email) ? 'admin' : 'customer';
        if (user.role !== role) {
            user.role = role;
            await user.save();
        }
        req.user = user;

        // Refresh a signed role claim after a legitimate allowlist change.
        if (claims.role !== role) {
            res.cookie(AUTH_COOKIE_NAME, signAppToken(user._id.toString(), role, dependencies.jwtSecret), authCookieOptions());
        }
        return user;
    };

    const requireUser = async (req: Request, _res: Response, next: NextFunction) => {
        try {
            await loadCurrentUser(req, _res);
            next();
        } catch (error) {
            next(error);
        }
    };

    const protectAdmin = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const user = await loadCurrentUser(req, res);
            if (user.role !== 'admin') throw new AppError('Administrator access required', 403);
            next();
        } catch (error) {
            next(error);
        }
    };

    const requireCsrf = (req: Request, _res: Response, next: NextFunction) => {
        const cookieToken = req.cookies?.['al-falah.csrf'];
        const headerToken = req.get('x-csrf-token');
        const userId = req.user?._id.toString();

        if (!userId || !cookieToken || !headerToken) {
            return next(new AppError('CSRF token required', 403));
        }

        const cookieBuffer = Buffer.from(cookieToken);
        const headerBuffer = Buffer.from(headerToken);
        const matches = cookieBuffer.length === headerBuffer.length && crypto.timingSafeEqual(cookieBuffer, headerBuffer);
        if (!matches || !verifyCsrfToken(cookieToken, userId, dependencies.csrfSecret)) {
            return next(new AppError('Invalid CSRF token', 403));
        }

        next();
    };

    return { requireUser, protectAdmin, requireCsrf };
}

const authMiddleware = createAuthMiddleware({
    jwtSecret: serverEnvironment.JWT_SECRET,
    csrfSecret: serverEnvironment.csrfSecret,
    findUserById: (id) => User.findById(id),
    isAdminAllowlisted,
});

export const requireUser = authMiddleware.requireUser;
export const protectAdmin = authMiddleware.protectAdmin;
export const requireCsrf = authMiddleware.requireCsrf;
