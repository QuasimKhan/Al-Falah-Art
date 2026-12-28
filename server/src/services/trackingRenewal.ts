import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import Order from '../models/Order';
import Enquiry from '../models/Enquiry';
import { AppError } from '../utils/AppError';

const request = z.strictObject({ legacy: z.boolean(), expectedVersion: z.number().int().nonnegative() });

export async function renewTracking(id: string, body: unknown, actor: string) {
    const parsed = request.safeParse(body);
    if (!parsed.success || !actor) throw new AppError('Refresh the record and confirm renewal.', 400);
    const { legacy, expectedVersion } = parsed.data;
    const filter = { _id: id, ...(expectedVersion === 0
        ? { $or: [{ __v: 0 }, { __v: { $exists: false } }] } : { __v: expectedVersion }) };
    // Change and audit in one CAS, without firing milestone hooks or storing old links.
    const update = {
        $set: { trackingToken: randomBytes(24).toString('hex') },
        $inc: { __v: 1 },
        $push: { trackingRenewals: { actor, at: new Date(), version: expectedVersion + 1 } },
    };
    const options = { returnDocument: 'after' as const, projection: { trackingToken: 1, __v: 1 } };
    const row = legacy ? await Enquiry.findOneAndUpdate(filter, update, options)
        : await Order.findOneAndUpdate(filter, update, options);
    if (!row) throw new AppError('The record changed or is unavailable. Refresh and review its current link.', 409);
    return { trackingToken: row.trackingToken, version: row.__v };
}
