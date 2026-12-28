import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { AppError } from '../utils/AppError';

export type AdminFilters = Record<string, unknown>;
export const adminSort = { createdAt: -1, _id: -1 } as const;
export function searchPattern(value: unknown) {
    if (typeof value !== 'string' || !value.trim()) return undefined;
    return new RegExp(value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}

// Read one extra row. Bind the boundary to this list and filters so a stale
// continuation can never quietly skip the first page of a different search.
export function adminWindow(resource: string, query: AdminFilters = {}, filter: AdminFilters = {}) {
    const { cursor, limit, ...params } = query;
    const size = Number(limit ?? 50);
    if (!Number.isSafeInteger(size) || size < 1 || size > 100) throw new AppError('Invalid page size', 400);
    const scope = createHash('sha256').update(JSON.stringify([resource,
        Object.keys(params).sort().map(key => [key, params[key]])])).digest('hex').slice(0, 24);
    let where = filter;
    if (cursor !== undefined) {
        try {
            const [signature, time, id] = JSON.parse(Buffer.from(String(cursor), 'base64url').toString('utf8'));
            if (signature !== scope || typeof id !== 'string' || !Types.ObjectId.isValid(id) ||
                (time !== null && (!Number.isSafeInteger(time) || !Number.isFinite(new Date(time).getTime()))))
                throw Error();
            const createdAt = time == null ? null : new Date(time);
            where = { $and: [filter, { $or: [
                ...(createdAt ? [{ createdAt: { $lt: createdAt } }, { createdAt: null }] : []),
                { createdAt, _id: { $lt: new Types.ObjectId(id) } },
            ] }] };
        } catch {
            throw new AppError('List changed. Start from the first page.', 400);
        }
    }
    function page<T extends { _id: unknown }>(records: T[]) {
        const data = records.slice(0, size);
        const last = data.at(-1) as (T & { createdAt?: Date }) | undefined;
        const nextCursor = records.length > size && last ? Buffer.from(JSON.stringify([
            scope, last.createdAt?.getTime() ?? null, String(last._id),
        ])).toString('base64url') : null;
        return { data, pagination: { nextCursor, hasMore: nextCursor !== null } };
    }
    return { where, limit: size + 1, page };
}
