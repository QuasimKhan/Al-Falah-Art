import { hasUncertainReference, pendingStatuses } from './paymentAttempts';
import { AppError } from '../utils/AppError';
import { checkedPaise, rupeesToPaise } from './money';
import type { IPayment } from '../models/Payment';
import type { IOrder } from '../models/Order';
import type { IEnquiry } from '../models/Enquiry';
import type { ClientSession, Types } from 'mongoose';
import GatewayEvent from '../models/GatewayEvent';
import Payment from '../models/Payment';

export const statuses = ['Unpaid', 'Advance Paid', 'Partially Paid', 'Fully Paid'] as const;
export interface FinancialFields {
    amountPaid?: number;
    balanceDue?: number;
    paymentStatus?: (typeof statuses)[number];
}
export const financialFields = {
    amountPaid: { type: Number, min: 0, validate: Number.isSafeInteger },
    balanceDue: { type: Number, min: 0, validate: Number.isSafeInteger },
    paymentStatus: { type: String, enum: statuses },
};
export function money(p: Pick<IPayment, 'amountPaise' | 'amount'>) {
    const value = p.amountPaise == null ? rupeesToPaise(p.amount) : checkedPaise(p.amountPaise);
    if (value === 0 || (p.amount != null && value !== rupeesToPaise(p.amount)))
        throw new AppError('Payment evidence requires review', 409);
    return value;
}

export const voidStates = ['CANCELLED', 'REFUNDED', 'REFUND_PENDING'];
export function financials(total: number, advance: number, paid: number, closed = false) {
    if (![total, advance, paid].every((v) => Number.isSafeInteger(v) && v >= 0))
        throw new Error('Invalid monetary snapshot');
    const balanceDue = closed ? 0 : Math.max(0, total - paid);
    const paymentStatus: (typeof statuses)[number] =
        paid >= total && (!closed || paid > 0)
            ? 'Fully Paid'
            : !paid
              ? 'Unpaid'
              : paid === advance
                ? 'Advance Paid'
                : 'Partially Paid';
    return { amountPaid: paid, balanceDue, paymentStatus };
}
type Settlement = number | Pick<Ledger, 'paid' | 'waivedPaise' | 'review'>;
function positions(total: number, advance: number, result: Settlement, closed: boolean) {
    const { paid, waivedPaise, review } = typeof result === 'number'
        ? { paid: result, waivedPaise: 0, review: false } : result;
    const summary = financials(Math.max(0, total - waivedPaise), Math.max(0, advance - waivedPaise), paid, closed);
    return { ...summary, waivedPaise, collectiblePaise: review ? 0 : summary.balanceDue };
}

export function summaryFor(
    job: Pick<IOrder, 'state' | 'priceSnapshot'> | Pick<IEnquiry, 'status' | 'pricingSnapshot'>,
    paid: Settlement,
) {
    return 'state' in job
        ? positions(
              job.priceSnapshot.totalPaise,
              job.priceSnapshot.advancePaise,
              paid,
              voidStates.includes(job.state),
          )
        : positions(
              rupeesToPaise(job.pricingSnapshot.totalPayable),
              rupeesToPaise(job.pricingSnapshot.advanceRequired),
              paid,
              job.status === 'Cancelled',
          );
}
export function refreshSummary(job: IOrder | IEnquiry, paid: Settlement) {
    const summary = summaryFor(job, paid);
    job.set(summary);
    if (typeof paid !== 'number' && paid.review && !('state' in job && voidStates.includes(job.state)))
        return summary;
    if ('state' in job) {
        job.status = voidStates.includes(job.state)
            ? job.state
            : summary.balanceDue === 0
              ? 'Payment Confirmed'
              : summary.paymentStatus;
    } else if (['Awaiting Payment', 'Payment Confirmed'].includes(job.status)) {
        job.status = summary.balanceDue === 0 ? 'Payment Confirmed' : 'Awaiting Payment';
    }
    return summary;
}
type Parent = { orderId?: Types.ObjectId | null; enquiryId?: Types.ObjectId | null };
export type Entry = Pick<IPayment,
    'status' | 'amount' | 'amountPaise' | 'verifiedAt' | 'refundedAt' | 'createdAt' |
    'purpose' | 'debitClaim' | 'verificationPending' | 'expiresAt' | 'reversals' | 'refundIssue' | 'refundSignals' | 'method' | 'provider' | 'razorpayPaymentId' | 'razorpayOrderId' | 'recordedBy' | 'currency'
> & Parent & { _id: unknown };
type Failure = { paymentId?: string | null; amountPaise?: number | null; createdAt: Date };
type Movement = { reference: string; method: string; at: Date; status: string; amountPaise: number };
export const receiptStatuses = ['verified', 'Success', 'refunded'];

// Only unambiguous receipts can discharge debt. Keep suspicious records available
// for staff investigation without exposing another job's reference in a timeline.
export function receiptMovements(p: Entry): Movement[] | null {
    if (Boolean(p.orderId) === Boolean(p.enquiryId) || (p.currency != null && p.currency !== 'INR')) return null;
    const at = p.verifiedAt ?? p.createdAt;
    if (!(at instanceof Date) || !Number.isFinite(at.getTime())) return null;
    let amountPaise: number;
    try {
        amountPaise = money(p);
    } catch (error) {
        if (error instanceof AppError) return null;
        throw error;
    }
    const reference = p.razorpayPaymentId || p.razorpayOrderId || String(p._id);
    const entry = { reference, method: p.method || p.provider || 'legacy', at, status: p.status, amountPaise };
    if (!receiptStatuses.includes(p.status)) return [entry];
    if (p.provider === 'offline') {
        if (!p.recordedBy || !p.method || p.method === 'razorpay') return null;
    } else if (typeof p.razorpayPaymentId !== 'string' || !p.razorpayPaymentId.trim()) return null;
    if (p.reversals?.length) {
        const ids = new Set<string>();
        const movements: Movement[] = [{ ...entry, status: p.status === 'refunded' ? 'verified' : p.status }];
        let remaining = amountPaise;
        for (const r of p.reversals) {
            if (!r.refundId || ids.has(r.refundId) || !Number.isSafeInteger(r.amountPaise) ||
                r.amountPaise <= 0 || r.amountPaise > remaining || !(r.at instanceof Date) ||
                !Number.isFinite(r.at.getTime()) || !['review', 'waive', 'recollect', 'cancellation'].includes(r.outcome))
                return null;
            ids.add(r.refundId);
            remaining -= r.amountPaise;
            movements.push({ ...entry, reference: r.refundId, at: r.at, status: 'refunded', amountPaise: -r.amountPaise });
        }
        return p.status === 'refunded' && remaining ? null : movements;
    }
    if (p.status !== 'refunded') return p.refundedAt ? null : [entry];
    if (!(p.refundedAt instanceof Date) || !Number.isFinite(p.refundedAt.getTime())) return null;
    return [
        { ...entry, status: 'verified' },
        { ...entry, at: p.refundedAt, amountPaise: -amountPaise },
    ];
}

export function summarizeLedger(rows: Entry[], failures: Failure[] = []) {
    const history: Movement[] = [];
    const references: string[] = [];
    const reviewIds: string[] = [];
    let paid = 0;
    let waivedPaise = 0;
    for (const p of rows) {
        const movements = receiptMovements(p);
        if (!movements) {
            reviewIds.push(String(p._id));
            continue;
        }
        if (p.refundIssue || p.refundSignals?.length || p.reversals?.some(r => r.outcome === 'review')) reviewIds.push(String(p._id));
        history.push(...movements);
        if (!receiptStatuses.includes(p.status)) continue;
        for (const r of p.reversals ?? []) {
            if (r.outcome === 'waive') waivedPaise = checkedPaise(waivedPaise + r.amountPaise);
        }
        const net = movements.reduce((sum, m) => sum + m.amountPaise, 0);
        paid = checkedPaise(paid + checkedPaise(net));
        if (net && p.razorpayPaymentId) references.push(p.razorpayPaymentId);
    }
    const attempts = new Set<string>();
    for (const item of failures) {
        if (!item.paymentId || attempts.has(item.paymentId)) continue;
        attempts.add(item.paymentId);
        history.push({
            reference: item.paymentId,
            method: 'razorpay',
            at: item.createdAt,
            status: 'failed',
            amountPaise: item.amountPaise ?? 0,
        });
    }
    history.sort((a, b) => Number(a.at) - Number(b.at));
    const pending = rows.filter(p => pendingStatuses.includes(p.status));
    const review = reviewIds.length > 0 || pending.some(hasUncertainReference) || rows.some(p => p.debitClaim === 'review');
    return {
        history, paid, waivedPaise, references, reviewIds, review,
        checking: pending.some(p => p.verificationPending || p.debitClaim === 'checking'),
        active: pending.some(p => !p.debitClaim && p.expiresAt && p.expiresAt > new Date()),
        refundedAttempt: rows.some(p => p.debitClaim === 'refunded'),
    };
}

export type Ledger = ReturnType<typeof summarizeLedger>;
export function requireReconciled(result: Ledger) {
    if (result.review) throw new AppError('Payment evidence requires review. Do not collect again.', 409);
    // Only for comparing against the unadjusted original price. Revenue is always net cash.
    return checkedPaise(result.paid + result.waivedPaise);
}

export async function ledger(
    filter: { orderId: Types.ObjectId } | { enquiryId: Types.ObjectId },
    session?: ClientSession,
) {
    const rows = await Payment.find(filter).session(session ?? null).sort({ createdAt: 1, _id: 1 }).lean();
    const events = await GatewayEvent.find({ ...filter,
        $or: [{ kind: 'payment.failed' }, { outcome: { $in: ['review', 'refunded'] } }],
    })
        .session(session ?? null).sort({ createdAt: 1 }).lean();
    const result = summarizeLedger(rows, events.filter(e => e.kind === 'payment.failed'));
    result.review ||= events.some(e => e.outcome === 'review');
    result.refundedAttempt ||= events.some(e => e.outcome === 'refunded');
    return result;
}

// A legacy enquiry and an order can have identical ObjectIds in separate collections.
// A double-linked receipt must block both parents and credit neither.
export function groupByParent<T extends Parent>(rows: T[]) {
    const orders = new Map<string, T[]>();
    const enquiries = new Map<string, T[]>();
    function add(map: Map<string, T[]>, id: Types.ObjectId | null | undefined, row: T) {
        if (!id) return;
        const key = String(id);
        const group = map.get(key) ?? [];
        group.push(row);
        map.set(key, group);
    }
    for (const row of rows) {
        add(orders, row.orderId, row);
        add(enquiries, row.enquiryId, row);
    }
    return { orders, enquiries };
}

type OrderAmounts = {
    _id: Types.ObjectId;
    state: IOrder['state'];
    priceSnapshot: Pick<IOrder['priceSnapshot'], 'totalPaise' | 'advancePaise'>;
};

export function checkoutState(
    result: Ledger,
    stage: string,
    balance: number,
    holdExpiresAt?: Date,
) {
    const paymentReview = result.review;
    const verificationPending = !paymentReview && result.checking;
    const payable = ['PENDING_ADVANCE', 'READY_FOR_DISPATCH', 'READY_FOR_PICKUP', 'Awaiting Payment'].includes(stage);
    const allowed = payable && balance > 0 && (!holdExpiresAt || holdExpiresAt > new Date());
    return {
        paymentReview, verificationPending,
        checkoutActive: result.active && allowed && !paymentReview && !verificationPending,
        reviewedCaptureRefunded: result.refundedAttempt,
        paymentRetryAllowed: allowed && !paymentReview && !verificationPending,
    };
}

export function orderAmounts(order: OrderAmounts, result: Ledger) {
    const summary = positions(order.priceSnapshot.totalPaise, order.priceSnapshot.advancePaise,
        result, voidStates.includes(order.state));
    return {
        ...summary,
        paymentReview: result.review,
        paymentSummary: { settledPaise: result.paid, outstandingPaise: summary.balanceDue },
    };
}

export function accountTotals(orders: OrderAmounts[], receipts: Map<string, Entry[]>) {
    let settledPaise = 0, duesPaise = 0, paymentReview = false;
    for (const order of orders) {
        const result = summarizeLedger(receipts.get(String(order._id)) ?? []);
        paymentReview ||= result.review;
        if (voidStates.includes(order.state)) continue;
        const amounts = orderAmounts(order, result);
        settledPaise = checkedPaise(settledPaise + amounts.amountPaid);
        duesPaise = checkedPaise(duesPaise + amounts.collectiblePaise);
    }
    return { orderCount: orders.length, settledPaise, duesPaise, paymentReview };
}
