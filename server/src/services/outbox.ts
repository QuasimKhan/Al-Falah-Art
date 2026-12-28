import { observeItem, retryEvent, serviceEvent } from './diagnostics';
import { randomUUID } from 'node:crypto';
import type { Model } from 'mongoose';
import Order from '../models/Order';
import Enquiry from '../models/Enquiry';
import { workerControl, retryAt, retryLimit, type WorkState } from './workerControl';
import { AppError } from '../utils/AppError';

const streams = {
    notifications: { model: Order, field: 'pendingMilestones', key: 'sequence' },
    orders: { model: Order, field: 'queuedUpdates', key: 'key' },
    enquiries: { model: Enquiry, field: 'queuedUpdates', key: 'key' },
} as const;
type Stream = keyof typeof streams;
type Item = WorkState & { key?: string; sequence?: number };
const due = (now: Date) => ({
    $and: [
        { $or: [{ retryAt: { $exists: false } }, { retryAt: { $lte: now } }] },
        { $or: [{ attempts: { $exists: false } }, { attempts: { $lt: retryLimit } }] },
    ],
});

export async function fanOut<T, E extends Item>(
    stream: Stream, publish: (parent: T, event: E) => Promise<void>,
) {
    const { field, key, model } = streams[stream];
    const source: Model<any> = model;
    const now = new Date();
    const jobs = await source.find({ [field]: { $elemMatch: due(now) } }).sort({ updatedAt: 1, _id: 1 }).limit(51);
    for (const job of jobs) for (const event of (job[field] ?? []) as E[]) {
        if (workerControl.stopping) return;
        if ((event.attempts ?? 0) >= retryLimit || (event.retryAt && event.retryAt > now)) continue;
        const claim = randomUUID();
        const match = { [key]: event[key] };
        const fence = { _id: job._id, [field]: { $elemMatch: { ...match, claim } } };
        try {
            const lease = await source.updateOne({
                _id: job._id, [field]: { $elemMatch: { ...match, ...due(now) } },
            }, { $set: { [field + '.$.claim']: claim, [field + '.$.retryAt']: new Date(Date.now() + 120000) } },
            { timestamps: false });
            if (!lease.modifiedCount) continue;
            observeItem(event.queuedAt ?? job.updatedAt);
            await publish(job, event);
            await source.updateOne(fence, { $pull: { [field]: { ...match, claim } } }, { timestamps: false });
        } catch {
            const attempts = (event.attempts ?? 0) + 1;
            await source.updateOne(fence, { $set: {
                [field + '.$.attempts']: attempts, [field + '.$.retryAt']: retryAt(attempts),
                [field + '.$.lastError']: 'PUBLISH_FAILED',
            }, $unset: { [field + '.$.claim']: 1 } }, { timestamps: false })
                .catch(() => serviceEvent('OUTBOX_STORAGE', 'error'));
            retryEvent('PUBLISH_FAILED');
        }
    }
}

export async function allRecipients<T>(recipients: Iterable<T>, work: (recipient: T) => Promise<void>) {
    // Leave completed recipient rows in place for replay with their deterministic keys.
    let failed = false;
    for (const recipient of recipients) {
        try { await work(recipient); } catch { failed = true; }
    }
    if (failed) throw Error('Recipient scheduling incomplete');
}

export async function outboxIncidents() {
    const result = [];
    for (const [stream, { field, model, key }] of Object.entries(streams)) {
        const source: Model<any> = model;
        const jobs = await source.find({ [field + '.attempts']: { $gte: retryLimit } }).select(field).limit(50).lean();
        for (const job of jobs) for (const event of (job[field] ?? []) as Item[]) {
            if ((event.attempts ?? 0) >= retryLimit) result.push({
                id: String(job._id), stream, event: event[key], attempts: event.attempts,
            });
        }
    }
    return result;
}

export async function retryOutbox(id: string, name: unknown, event: unknown) {
    const invalid = new AppError('Refresh the worker incident before retrying.', 409);
    if (typeof name !== 'string' || !Object.hasOwn(streams, name)) throw invalid;
    const { field, key, model } = streams[name as Stream];
    if (key === 'sequence' ? !Number.isSafeInteger(event) : typeof event !== 'string' || event.length > 160) throw invalid;
    const source: Model<any> = model;
    const result = await source.updateOne({ _id: id,
        [field]: { $elemMatch: { [key]: event, attempts: { $gte: retryLimit }, claim: { $exists: false } } } },
    { $unset: { [field + '.$.attempts']: 1, [field + '.$.retryAt']: 1, [field + '.$.lastError']: 1 } },
    { timestamps: false });
    if (!result.modifiedCount) throw invalid;
}
