import { availablePoll, pollLease, runPaymentCheck } from './paymentWorker';
import { verifiedRetention } from './fees';
import { workerControl } from './workerControl';
import mongoose, { type ClientSession, type Types } from 'mongoose';
import { bounded, getRazorpayInstance } from '../config/razorpay';
import Payment, { type IPayment, type Reversal } from '../models/Payment';
import Enquiry, { type IEnquiry } from '../models/Enquiry';
import type { IOrder } from '../models/Order';
import { ledger, money, receiptMovements, refreshSummary, voidStates } from './finance';
import Order from '../models/Order';
import { transitionOrder } from './orderTransitions';
import { lockOrder } from './orderLocks';
import { AppError } from '../utils/AppError';

type Receipt = Pick<IPayment, 'amount' | 'amountPaise' | 'razorpayPaymentId' | 'razorpayOrderId' |
    'refundSignals' | 'reversals'>;
type ProviderPayment = {
    id: string; order_id?: string | null; currency: string; amount: number | string;
    amount_refunded?: number | string; captured: boolean; status: string;
};
type ProviderRefund = { id: string; payment_id: string; currency: string; amount?: number; status: string };
type Evidence = { payment: ProviderPayment; refunds: ProviderRefund[] };
type Plan = { additions: Reversal[]; issue?: string; remaining: string[] };

const active: IPayment['status'][] = ['verified', 'Success'];
const checkAgain = 60_000;
const regularInterval = 6 * 60 * 60_000;

async function lockReceipt(parent: Pick<IPayment, 'orderId' | 'enquiryId'>, session: ClientSession) {
    if (Boolean(parent.orderId) === Boolean(parent.enquiryId)) throw new AppError('Check payment parent', 409);
    if (parent.orderId) return lockOrder(parent.orderId, session);
    const job = await Enquiry.findOneAndUpdate({ _id: parent.enquiryId }, { $inc: { settlementRevision: 1 } },
        { session, returnDocument: 'after', timestamps: false });
    if (!job) throw new AppError('Enquiry not found', 404);
    return job;
}

async function updateJob(job: IOrder | IEnquiry, session: ClientSession) {
    const parent = 'state' in job ? { orderId: job._id } : { enquiryId: job._id };
    const result = await ledger(parent, session);
    job.$locals.reconcilingRefund = true;
    refreshSummary(job, result);
    await job.save({ session });
}

// Signed webhook data can trigger a hold but cannot change money. Persist the
// signal before acknowledging. The provider may report the refund later.
export async function signalRefund(paymentId: string, refundId: string) {
    const initial = await Payment.findOne({ razorpayPaymentId: paymentId }).lean();
    if (!initial) return false;
    if (!active.includes(initial.status) || initial.provider === 'offline' ||
        initial.reversals?.some(r => r.refundId === refundId) || initial.refundSignals?.includes(refundId)) return true;
    await mongoose.connection.transaction(async session => {
        await lockReceipt(initial, session);
        await Payment.updateOne({
            _id: initial._id, razorpayPaymentId: paymentId, status: { $in: active },
            'reversals.refundId': { $ne: refundId },
        }, { $addToSet: { refundSignals: refundId }, $set: { refundCheckAfter: new Date() } }, { session });
    });
    return true;
}

// Read from the provider before acquiring the write lock. Never issue a refund.
async function fetchEvidence(receipt: Receipt): Promise<Evidence> {
    const id = receipt.razorpayPaymentId;
    if (!id) throw new AppError('Missing payment reference', 409);
    const gateway = getRazorpayInstance().payments;
    const payment = await bounded(gateway.fetch(id));
    const refunds: ProviderRefund[] = [];
    if (Number(payment.amount_refunded) || receipt.refundSignals?.length || receipt.reversals?.length) {
        for (let skip = 0; ; skip += 100) {
            const page = await bounded(gateway.fetchMultipleRefund(id, { count: 100, skip }));
            refunds.push(...page.items);
            if (page.items.length < 100) break;
            if (refunds.length >= 10000) throw new AppError('Refund history requires review', 409);
        }
    }
    return { payment, refunds };
}

export function planRefunds(receipt: Receipt, evidence: Evidence, now = new Date()): Plan {
    const { payment, refunds } = evidence;
    const signals = receipt.refundSignals ?? [];
    const hold = (issue: string): Plan => ({
        additions: [], remaining: signals,
        issue: issue + (Number.isSafeInteger(payment.amount_refunded)
            ? ' (provider total ' + payment.amount_refunded + ' paise, receipt ' + amount + ' paise)' : ''),
    });
    const amount = money(receipt);
    const refunded = Number(payment.amount_refunded);
    if (payment.id !== receipt.razorpayPaymentId || payment.currency !== 'INR' || payment.captured !== true ||
        !['captured', 'refunded'].includes(payment.status) || Number(payment.amount) !== amount ||
        (receipt.razorpayOrderId && payment.order_id !== receipt.razorpayOrderId) ||
        payment.amount_refunded == null || !Number.isSafeInteger(refunded) || refunded < 0 || refunded > amount)
        return hold('Provider payment or refund total does not match the receipt');

    const confirmed = new Map<string, number>();
    const seen = new Map<string, ProviderRefund>();
    let sum = 0, pending = false;
    for (const r of refunds) {
        if (r.payment_id !== payment.id || r.currency !== 'INR' || typeof r.id !== 'string' ||
            !/^[a-zA-Z0-9_-]{1,128}$/.test(r.id) || !Number.isSafeInteger(r.amount) || !r.amount || r.amount < 0)
            return hold('Check provider refund details');
        const previous = seen.get(r.id);
        if (previous && (previous.status !== r.status || previous.amount !== r.amount))
            return hold('Conflicting provider refund evidence');
        seen.set(r.id, r);
        if (r.status === 'failed') continue;
        if (r.status === 'pending') { pending = true; continue; }
        if (r.status !== 'processed') return hold('Unknown provider refund status');
        if (confirmed.has(r.id)) continue;
        sum += r.amount;
        if (!Number.isSafeInteger(sum) || sum > amount) return hold('Refunds exceed the original receipt');
        confirmed.set(r.id, r.amount);
    }
    if (sum !== refunded) return hold('Waiting for matching provider totals');
    for (const existing of receipt.reversals ?? []) {
        if (confirmed.get(existing.refundId) !== existing.amountPaise)
            return hold('Previously confirmed refund missing or changed');
        confirmed.delete(existing.refundId);
    }
    const remaining = signals.filter(id => !seen.has(id) || seen.get(id)?.status === 'pending');
    return {
        additions: Array.from(confirmed, ([refundId, amountPaise]) => ({
            refundId, amountPaise, at: now, outcome: 'review',
        })),
        remaining,
        issue: pending || remaining.length ? 'Waiting for final refund evidence' : undefined,
    };
}

export async function reconcileReceipt(initial: IPayment, claim?: string) {
    const evidence = await fetchEvidence(initial);
    if (!initial.refundIssue && !initial.refundSignals?.length && !initial.reversals?.length &&
        Number(evidence.payment.amount_refunded) === 0 && !planRefunds(initial, evidence).issue) {
        // No financial change. A concurrent signal owns the next check if it has arrived.
        await Payment.updateOne({ _id: initial._id, ...(claim && { pollClaim: claim }), 'refundSignals.0': { $exists: false },
            'reversals.0': { $exists: false }, refundIssue: { $exists: false } },
            { $set: { refundCheckAfter: new Date(Date.now() + regularInterval) } }, { timestamps: false });
        return;
    }
    await mongoose.connection.transaction(async session => {
        const job = await lockReceipt(initial, session);
        const receipt = await Payment.findById(initial._id).session(session);
        if (!receipt || (claim && receipt.pollClaim !== claim) || !active.includes(receipt.status) || receipt.provider === 'offline') return;
        if (!receiptMovements(receipt)) throw new AppError('Invalid payment evidence', 409);
        const plan = planRefunds(receipt, evidence);
        const changed = Boolean(plan.additions.length || receipt.refundIssue !== plan.issue ||
            plan.remaining.length !== (receipt.refundSignals?.length ?? 0));
        receipt.refundCheckAfter = new Date(Date.now() + (plan.issue ? checkAgain : regularInterval));
        if (changed) {
            receipt.refundIssue = plan.issue;
            receipt.refundSignals = plan.remaining.length ? plan.remaining : undefined;
            if (plan.additions.length) receipt.reversals = [...(receipt.reversals ?? []), ...plan.additions];
        }
        await receipt.save({ session, timestamps: changed });
        if (changed) await updateJob(job, session);
    });
}

function canRecollect(stage: string) {
    return ['CONFIRMED','ARTWORK_REVIEW', 'ARTWORK_CHANGES_REQUIRED', 'DESIGNING', 'PROOF_SHARED',
        'REVISION_REQUESTED', 'APPROVED_FOR_PRINT', 'PRINTING', 'QUALITY_CHECK',
        'READY_FOR_DISPATCH', 'READY_FOR_PICKUP', 'Awaiting Payment', 'Payment Confirmed'].includes(stage);
}

export function decideReversal(reversal: Reversal, stage: string, choice: string, reason: string, actor: Types.ObjectId) {
    if (!['waive', 'recollect'].includes(choice) || !reason.trim() || reason.trim().length > 500)
        throw new AppError('Select an outcome and enter a reason of up to 500 characters', 400);
    if (reversal.outcome !== 'review') {
        if (reversal.outcome === choice && reversal.reason === reason.trim() && reversal.decidedBy?.equals(actor))
            return false;
        throw new AppError('Refund already reviewed. Refresh the dashboard.', 409);
    }
    if ([...voidStates, 'CANCELLATION_REQUESTED', 'Cancelled'].includes(stage))
        throw new AppError('Use the cancellation workflow for this job', 409);
    if (choice === 'recollect' && !canRecollect(stage))
        throw new AppError('Collection is unavailable at this stage', 409);
    Object.assign(reversal, { outcome: choice, reason: reason.trim(), decidedBy: actor, decidedAt: new Date() });
    return true;
}

export async function resolveReversal(id: string, input: Record<string, unknown>, actor: Types.ObjectId) {
    if (!mongoose.isObjectIdOrHexString(id) || typeof input.refundId !== 'string' ||
        typeof input.choice !== 'string' || typeof input.reason !== 'string')
        throw new AppError('Invalid refund decision', 400);
    const { refundId, choice, reason } = input;
    const initial = await Payment.findById(id).lean();
    if (!initial) throw new AppError('Receipt not found', 404);
    await mongoose.connection.transaction(async session => {
        const job = await lockReceipt(initial, session);
        const receipt = await Payment.findById(id).session(session);
        const reversal = receipt?.reversals?.find(r => r.refundId === refundId);
        if (!receipt || !reversal || receipt.refundIssue || receipt.refundSignals?.length ||
            !active.includes(receipt.status) || !receiptMovements(receipt) || reversal.amountPaise !== input.amountPaise)
            throw new AppError('Check the latest refund evidence before deciding', 409);
        if (!decideReversal(reversal, 'state' in job ? job.state : job.status, choice, reason, actor)) return;
        await receipt.save({ session });
        await updateJob(job, session);
    });
}

export async function reconcileRefunds(limit = 8) {
    for (let i = 0; !workerControl.stopping && i < limit; i++) {
        const now = new Date();
        const due = { $and: [availablePoll(now)], status: { $in: active }, provider: { $ne: 'offline' as const },
            razorpayPaymentId: { $type: 'string' as const },
            $or: [{ refundCheckAfter: { $exists: false } }, { refundCheckAfter: { $lte: now } }] };
        const lease = { $set: { ...pollLease(now), refundCheckAfter: new Date(now.getTime() + checkAgain) } };
        const options = { sort: { refundCheckAfter: 1 as const, _id: 1 as const },
            returnDocument: 'after' as const, timestamps: false };
        const receipt = await Payment.findOneAndUpdate({ ...due, 'refundSignals.0': { $exists: true } }, lease, options)
            ?? await Payment.findOneAndUpdate(due, lease, options);
        if (!receipt) break;
        await runPaymentCheck(receipt, 'refund', reconcileReceipt);
    }
}

// Cancellation remains a separate, explicit staff action. No decision on an
// unexpected refund can replace provider evidence for every refundable paise.
export async function verifyCancellation(id: string, actor: Types.ObjectId) {
    if (!mongoose.isObjectIdOrHexString(id) || !await Order.exists({ _id: id, state: 'REFUND_PENDING' }))
        throw new AppError('A pending cancellation is required', 409);
    const receipts = await Payment.find({ orderId: id, status: { $in: active } });
    if (!receipts.length) throw new AppError('No payment to refund', 409);
    for (const receipt of receipts) {
        if (receipt.provider === 'offline' || !receipt.razorpayPaymentId) throw new AppError('Check payment evidence', 409);
        await reconcileReceipt(receipt);
    }
    await mongoose.connection.transaction(async session => {
        const order = await lockOrder(id, session);
        const current = await Payment.find({ orderId: order._id, status: { $in: active } }).session(session);
        const expected = new Set(receipts.map(r => String(r._id)));
        if (current.length !== expected.size || current.some(r => !expected.has(String(r._id))))
            throw new AppError('Payment changed. Refresh and retry.', 409);
        const now = new Date();
        for (const receipt of current) {
            const movements = receiptMovements(receipt);
            if (!movements || receipt.refundIssue || receipt.refundSignals?.length || !receipt.reversals?.length ||
                !verifiedRetention(receipt.feeBreakdownSnapshot,movements.reduce((sum, m) => sum + m.amountPaise, 0)))
                throw new AppError('Verify the refundable amount on every payment', 409);
            for (const r of receipt.reversals) {
                if (r.outcome === 'review') Object.assign(r, { outcome: 'cancellation',
                    decidedBy: actor, decidedAt: now, reason: 'Full cancellation verified' });
            }
            // A retained charge is still a net cash receipt with a partial reversal.
            if (movements.reduce((sum,m)=>sum+m.amountPaise,0) === 0) {
                receipt.status = 'refunded';
                receipt.refundedAt = now;
            }
            await receipt.save({ session });
        }
        transitionOrder(order, 'REFUNDED', { type: 'admin', id: actor.toString() }, 'Refund verified with Razorpay');
        refreshSummary(order, await ledger({ orderId: order._id }, session));
        await order.save({ session });
    });
}

export async function refundQueue() {
    const rows = await Payment.find({
        status: { $in: active },
        $or: [{ 'reversals.outcome': 'review' }, { refundIssue: { $exists: true } }, { 'refundSignals.0': { $exists: true } }],
    }).sort({ updatedAt: 1, _id: 1 }).limit(50).lean();
    const orders = await Order.find({ _id: { $in: rows.flatMap(r => r.orderId ? [r.orderId] : []) } })
        .select('state orderNumber').lean();
    const enquiries = await Enquiry.find({ _id: { $in: rows.flatMap(r => r.enquiryId ? [r.enquiryId] : []) } })
        .select('status').lean();
    return rows.flatMap<{
        id: Types.ObjectId; orderId?: Types.ObjectId; paymentId?: string; job: string; stage?: string;
        pendingIds?: string[];
        issue?: string; refundId?: string; amountPaise?: number; canRecollect?: boolean;
    }>(row => {
        const order = orders.find(o => o._id.equals(row.orderId));
        const stage = order?.state ?? enquiries.find(e => e._id.equals(row.enquiryId))?.status;
        const info = { id: row._id, orderId: row.orderId, paymentId: row.razorpayPaymentId,
            job: order?.orderNumber ?? String(row.enquiryId ?? row.orderId), stage };
        const issue = row.refundIssue || (row.refundSignals?.length ? 'Checking provider evidence' : undefined);
        if (issue || !stage || !receiptMovements(row)) return [{ ...info, pendingIds: row.refundSignals, issue: issue || 'Check receipt and job' }];
        return (row.reversals ?? []).filter(r => r.outcome === 'review').map(r => ({ ...info,
            refundId: r.refundId, amountPaise: r.amountPaise, canRecollect: canRecollect(stage) }));
    });
}
