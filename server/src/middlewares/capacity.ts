import { serviceEvent } from '../services/diagnostics';
import { createHmac, randomUUID } from 'node:crypto';
import { model, Schema } from 'mongoose';
import type { RequestHandler, Response } from 'express';
import { readAppToken } from '../auth/authService';
import { serverEnvironment as env } from '../config/env';
import { AppError } from '../utils/AppError';

const counters = model('RequestCapacity', new Schema({
    _id: { type: String, required: true },
    count: Number,
    owner: String,
    expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false }));

type Limits = typeof env.REQUESTS_PER_MINUTE;
const windowMs = 60000;
const leaseMs = 90000;

function operation(path: string, method: string): keyof Limits {
    if (path === '/events/batch') return 'analytics';
    if (path.startsWith('/reviews') && method !== 'GET') return 'reviews';
    if (path === '/cart') return 'checkout';
    if (path === '/cart/estimate') return 'estimate';
    if (path === '/auth/google') return 'signIn';
    if (path === '/auth/google/callback') return 'callback';
    if (path === '/orders/estimate' || path === '/enquiries/calculate-price') return 'estimate';
    if (path.startsWith('/catalog/')) return 'catalog';
    if (path === '/payments/verify') return 'verify';
    if (path === '/payments/create-order' || /^\/orders\/[^/]+\/payments$/.test(path)) return 'checkout';
    if (path.startsWith('/records/receipt/')) return 'receipt';
    if (path === '/records/export') return 'export';
    if (path === '/orders/events') return 'stream';
    if (path.startsWith('/enquiries/track/') && method === 'GET') return 'tracking';
    if (method === 'POST' && (/^\/(orders|enquiries)$/.test(path) || /\/(proofs?|artwork|uploads?|templates\/upload)$/.test(path)))
        return 'upload';
    return method === 'GET' || method === 'HEAD' ? 'read' : 'write';
}

export const sharedCapacity = {
    async increment(id: string, expiresAt: Date) {
        const row = await counters.findOneAndUpdate({ _id: id }, {
            $inc: { count: 1 }, $setOnInsert: { expiresAt },
        }, { upsert: true, returnDocument: 'after' }).lean();
        return row!.count!;
    },
    async take(slot: string, owner: string, now: number) {
        try {
            await counters.updateOne({ _id: slot, expiresAt: { $lte: new Date(now) } },
                { $set: { owner, expiresAt: new Date(now + leaseMs) } }, { upsert: true });
            return true;
        } catch (err) {
            // A non-expired slot already owns this unique key.
            if ((err as { code?: number }).code === 11000) return false;
            throw err;
        }
    },
    async renew(slot: string, owner: string) {
        const result = await counters.updateOne({ _id: slot, owner, expiresAt: { $gt: new Date() } },
            { $set: { expiresAt: new Date(Date.now() + leaseMs) } });
        return result.matchedCount === 1;
    },
    async release(slot: string, owner: string) {
        await counters.deleteOne({ _id: slot, owner });
    },
};

function busy(res: Response, seconds: number) {
    res.set({ 'Retry-After': String(seconds), 'Cache-Control': 'private, no-store' });
    return res.status(429).json({ success: false, message: 'Please wait before trying again.', retryAfter: seconds });
}
const unavailable = () => new AppError('Service temporarily busy. Please retry shortly.', 503);

export interface RateStore { increment(id: string, expiresAt: Date): Promise<number> }
export class MemoryAdapter implements RateStore {
    private windows = new Map<string, {count: number; expires: number}>();
    async increment(id: string, expiresAt: Date) {
        const now = Date.now();
        for (const [key,row] of this.windows) {
            if (row.expires > now) break;
            this.windows.delete(key);
        }
        let row = this.windows.get(id);
        if (!row) {
            if (this.windows.size >= 10000) throw unavailable();
            row = {count: 0, expires: +expiresAt};
            this.windows.set(id,row);
        }
        return ++row.count;
    }
}
const rateStore: RateStore = env.RATE_STORE === 'mongo' ? sharedCapacity : new MemoryAdapter();
export function requestBudget(store: RateStore = rateStore, limits = env.REQUESTS_PER_MINUTE, clock = Date.now): RequestHandler {
    return async (req, res, next) => {
        const path = req.path.toLowerCase().replace(/\/$/, '');
        // Logout must be available even when temporary storage is offline.
        if (path === '/health' || path === '/auth/logout') return next();
        const group = operation(path, req.method === 'HEAD' ? 'GET' : req.method);
        const claims = readAppToken(req.cookies?.jwt, env.JWT_SECRET);
        const actor = claims ? 'user:' + claims.sub : 'ip:' + (req.ip || req.socket.remoteAddress);
        const key = createHmac('sha256', env.JWT_SECRET).update(actor).digest('hex');
        const now = clock(), minute = Math.floor(now / windowMs);
        const end = (minute + 1) * windowMs;
        try {
            const count = await store.increment(group + ':' + minute + ':' + key, new Date(end + windowMs));
            if (count > limits[group]) return busy(res, Math.ceil((end - now) / 1000));
        } catch { return next(unavailable()); }
        return next();
    };
}

export function reserveUpload(store = sharedCapacity, slots = env.UPLOAD_CONCURRENCY): RequestHandler {
    return async (req, res, next) => {
        if (!req.is('multipart/form-data')) return next();
        const owner = randomUUID();
        for (let i = 0; i < slots; i++) {
            const slot = 'upload:' + i;
            try {
                if (!await store.take(slot, owner, Date.now())) continue;
            } catch { return next(unavailable()); }
            let finished = false;
            function release() {
                if (finished) return;
                finished = true;
                clearInterval(heartbeat);
                void store.release(slot, owner).catch(() => serviceEvent('UPLOAD_RELEASE'));
            }
            const heartbeat = setInterval(() => {
                void store.renew(slot, owner).catch(() => false).then(valid => {
                    if (!valid && !finished) res.destroy();
                });
            }, leaseMs / 3);
            heartbeat.unref();
            res.once('finish', release);
            res.once('close', release);
            if (res.destroyed) { release(); return; }
            return next();
        }
        return busy(res, 5);
    };
}

export const uploadSlot = reserveUpload();
