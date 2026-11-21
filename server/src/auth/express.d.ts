import { IUser } from '../models/User';

declare global {
    namespace Express {
        interface User extends IUser {}
        interface Request {
            user?: IUser;
        }
    }
}

declare module 'express-session' {
    interface SessionData {
        googleOAuthState?: {
            value: string;
            expiresAt: number;
            returnTo?: string;
        };
        googleOAuthReturnTo?: string;
    }
}

export {};
