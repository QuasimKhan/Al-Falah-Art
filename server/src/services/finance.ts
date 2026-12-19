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
export const money = (p: Pick<IPayment, 'amountPaise' | 'amount'>) =>
    p.amountPaise ?? Math.round((p.amount ?? 0) * 100);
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
export function summaryFor(
    job: Pick<IOrder, 'state' | 'priceSnapshot'> | Pick<IEnquiry, 'status' | 'pricingSnapshot'>,
    paid: number,
) {
    return 'state' in job
        ? financials(
              job.priceSnapshot.totalPaise,
              job.priceSnapshot.advancePaise,
              paid,
              ['CANCELLED', 'REFUNDED', 'REFUND_PENDING'].includes(job.state),
          )
        : financials(
              Math.round(job.pricingSnapshot.totalPayable * 100),
              Math.round(job.pricingSnapshot.advanceRequired * 100),
              paid,
              job.status === 'Cancelled',
          );
}
export function refreshSummary(job: IOrder | IEnquiry, paid: number) {
    const summary = summaryFor(job, paid);
    job.set(summary);
    if ('state' in job) {
        job.status = ['CANCELLED', 'REFUNDED', 'REFUND_PENDING'].includes(job.state)
            ? job.state
            : summary.balanceDue === 0
              ? 'Payment Confirmed'
              : summary.paymentStatus;
    } else if (['Awaiting Payment', 'Payment Confirmed'].includes(job.status)) {
        job.status = summary.balanceDue === 0 ? 'Payment Confirmed' : 'Awaiting Payment';
    }
    return summary;
}
type Entry = Pick<
    IPayment,
    | 'status'
    | 'amount'
    | 'amountPaise'
    | 'verifiedAt'
    | 'refundedAt'
    | 'createdAt'
    | 'method'
    | 'provider'
    | 'razorpayPaymentId'
    | 'razorpayOrderId'
> & { _id: unknown };
type Failure = { paymentId?: string | null; amountPaise?: number | null; createdAt: Date };
export function paymentHistory(rows: Entry[], failures: Failure[]) {
    const history: { reference: string; method: string; at: Date; status: string; amountPaise: number }[] = [];
    for (const p of rows) {
        const entry = {
            reference: p.razorpayPaymentId || p.razorpayOrderId || String(p._id),
            method: p.method || p.provider,
            at: p.verifiedAt ?? p.createdAt,
            status: p.status,
            amountPaise: money(p),
        };
        if (p.status === 'refunded' && p.refundedAt) {
            history.push(
                { ...entry, status: 'verified' },
                { ...entry, at: p.refundedAt, amountPaise: -entry.amountPaise },
            );
        } else history.push(entry);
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
    return history.sort((a, b) => Number(a.at) - Number(b.at));
}
export async function ledger(
    filter: { orderId: Types.ObjectId } | { enquiryId: Types.ObjectId },
    session?: ClientSession,
) {
    const rows = await Payment.find(filter)
        .session(session ?? null)
        .sort({ createdAt: 1, _id: 1 })
        .lean();
    const failures = await GatewayEvent.find({ ...filter, kind: 'payment.failed' })
        .session(session ?? null)
        .sort({ createdAt: 1 })
        .lean();
    return summarizeLedger(rows, failures);
}
export function summarizeLedger(rows: Entry[], failures: Failure[]) {
    const history = paymentHistory(rows, failures);
    const paid = rows.reduce((sum, p) => sum + (['verified', 'Success'].includes(p.status) ? money(p) : 0), 0);
    return { history, paid };
}
