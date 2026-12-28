import type { ClientSession, Types } from 'mongoose';
import Payment from '../models/Payment';
import Order, { type IOrder } from '../models/Order';
import Enquiry, { type IEnquiry } from '../models/Enquiry';
import { groupByParent, receiptMovements, receiptStatuses, summarizeLedger, summaryFor, type Entry } from './finance';
import { AppError } from '../utils/AppError';

type Period = { start: Date; end: Date };
type JoinedReceipt = Entry & { orders: { _id: Types.ObjectId }[]; enquiries: { _id: Types.ObjectId }[] };

// Stream indexed parent joins. Neither the cash report nor its review queue
// relies on a mutable customer link or a cached order payment status.
export async function salesTotals(rows: AsyncIterable<JoinedReceipt>, period?: Period) {
    let net = 0n;
    let reviewCount = 0;
    const reviewIds: string[] = [];
    for await (const row of rows) {
        if (!receiptStatuses.includes(row.status)) continue;
        const parent = row.orderId ?? row.enquiryId;
        const joined = row.orderId ? row.orders : row.enquiries;
        const movements = parent && joined.some(item => item._id.equals(parent)) ? receiptMovements(row) : null;
        if (!movements) {
            reviewCount++;
            if (reviewIds.length < 50) reviewIds.push(String(row._id));
            continue;
        }
        for (const movement of movements) {
            if (period && (movement.at < period.start || movement.at >= period.end)) continue;
            net += BigInt(movement.amountPaise);
        }
    }
    const revenuePaise = Number(net);
    if (!Number.isSafeInteger(revenuePaise)) throw new AppError('Report total exceeds the safe range', 409);
    return { revenuePaise, reviewCount, reviewIds };
}

export function allSales(period?: Period) {
    const window = period && { $gte: period.start, $lt: period.end };
    const cursor = Payment.aggregate<JoinedReceipt>([
        { $match: { status: { $in: receiptStatuses }, ...(window && {
            $or: [{ verifiedAt: window }, { verifiedAt: null, createdAt: window }, { refundedAt: window }, { 'reversals.at': window }],
        }) } },
        { $lookup: { from: Order.collection.name, localField: 'orderId', foreignField: '_id',
            pipeline: [{ $project: { _id: 1 } }], as: 'orders' } },
        { $lookup: { from: Enquiry.collection.name, localField: 'enquiryId', foreignField: '_id',
            pipeline: [{ $project: { _id: 1 } }], as: 'enquiries' } },
    ]).cursor({ batchSize: 250 });
    return salesTotals(cursor, period);
}

type Job = Pick<IOrder, '_id' | 'state' | 'priceSnapshot'> | Pick<IEnquiry, '_id' | 'status' | 'pricingSnapshot'>;

// Apply the filter before pagination, including for older jobs with absent or
// stale paymentStatus. Bound each receipt lookup and stop once the page is full.
export async function paymentPage(
    jobs: AsyncIterable<Job>, status: string, skip: number, limit: number, session?: ClientSession,
) {
    const ids: Types.ObjectId[] = [];
    let batch: Job[] = [];
    async function flush() {
        if (!batch.length) return;
        const key = 'state' in batch[0] ? 'orderId' : 'enquiryId';
        const groups = groupByParent(await Payment.find({ [key]: { $in: batch.map(j => j._id) } })
            .session(session ?? null).lean());
        for (const job of batch) {
            const receipts = 'state' in job ? groups.orders : groups.enquiries;
            const result = summarizeLedger(receipts.get(String(job._id)) ?? []);
            if (summaryFor(job, result).paymentStatus !== status) continue;
            if (skip > 0) skip--;
            else ids.push(job._id);
            if (ids.length === limit) break;
        }
        batch = [];
    }
    for await (const job of jobs) {
        batch.push(job);
        if (batch.length === 100) await flush();
        if (ids.length === limit) break;
    }
    await flush();
    return ids;
}
