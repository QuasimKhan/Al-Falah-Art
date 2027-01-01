import {Audit} from '../models/Activity';
import {serviceEvent} from '../services/diagnostics';
import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { serverEnvironment } from '../config/env';
import { AUTH_COOKIE_NAME, authCookieOptions } from '../auth/cookies';
import { readAppToken, signAppToken, verifyCsrfToken } from '../auth/authService';
import { isAdminAllowlisted } from '../auth/passport';
import User, { IUser } from '../models/User';
import { AppError, SessionError } from '../utils/AppError';

interface AuthMiddlewareDependencies {
    jwtSecret: string;
    csrfSecret: string;
    findUserById: (id: string) => Promise<IUser | null>;
    isAdminAllowlisted: (email: string) => Promise<boolean>;
}

export function matchesCsrf(req: Request, userId: string, secret: string) {
    const cookie = req.cookies?.['al-falah.csrf'];
    const header = req.get('x-csrf-token');
    if (typeof cookie !== 'string' || !header || !verifyCsrfToken(cookie, userId, secret)) return false;
    const a = Buffer.from(cookie), b = Buffer.from(header);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function createAuthMiddleware(dependencies: AuthMiddlewareDependencies) {
    const loadCurrentUser = async (req: Request, res: Response): Promise<IUser> => {
        const claims = readAppToken(req.cookies?.[AUTH_COOKIE_NAME], dependencies.jwtSecret);
        if (!claims) throw new SessionError('AUTH_REQUIRED');

        const user = await dependencies.findUserById(claims.sub);
        if (!user || !user.isActive || (claims.sessionVersion??0)!==(user.sessionVersion??0)) throw new SessionError('AUTH_REQUIRED');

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
            res.cookie(AUTH_COOKIE_NAME, signAppToken(user._id.toString(), role, dependencies.jwtSecret,user.sessionVersion), authCookieOptions());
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
        const userId = req.user?._id.toString();
        if (!userId || !matchesCsrf(req, userId, dependencies.csrfSecret)) {
            return next(new SessionError('CSRF_MISMATCH'));
        }

        if(req.user?.role==='admin'&&/^(?:\/api\/v1\/(admin|records|mail|enquiries\/admin))/.test(req.originalUrl)){
            const target=req.params.id||req.body?.id||req.body?.productId;
            const requestId=String(_res.getHeader('X-Request-ID')??'');
            const record={actor:req.user._id,requestId,target:typeof target==='string'&&/^[a-f0-9]{24}$/i.test(target)?target:undefined,
                action:req.method+' '+_res.locals.mount+req.route.path};
            void Audit.create(record).then(()=>{
                _res.once('finish',()=>{void Audit.create({...record,status:_res.statusCode}).catch(()=>serviceEvent('AUDIT_FAILED','error'))});
                next()
            },next);
            return;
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
