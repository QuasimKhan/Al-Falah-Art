import { observeItem, retryEvent } from './diagnostics';
import { randomUUID } from 'node:crypto';
import Payment, { type IPayment } from '../models/Payment';
import { retryAt } from './workerControl';

export function pollLease(now = new Date()) {
    return { pollClaim: randomUUID(), pollUntil: new Date(now.getTime() + 120000) };
}

export function availablePoll(now = new Date()) {
    return { $or: [{ pollUntil: { $exists: false } }, { pollUntil: { $lte: now } }] };
}

export async function runPaymentCheck(row: IPayment, task: 'capture' | 'refund',
    work: (row: IPayment, claim?: string) => Promise<void>) {
    observeItem(row.createdAt);
    const guard = { _id: row._id, pollClaim: row.pollClaim };
    const release = { pollClaim: 1, pollUntil: 1 };
    try {
        await work(row, row.pollClaim);
    } catch {
        const attempts = (row.pollFailures ?? 0) + 1;
        const field = task === 'refund' ? 'refundCheckAfter' : 'checkAfter';
        await Payment.updateOne({ ...guard, status: row.status }, {
            $set: { pollFailures: attempts, pollError: task, [field]: retryAt(attempts) },
            $unset: release,
        }, { timestamps: false });
        retryEvent(task === 'capture' ? 'CAPTURE_DEFERRED' : 'REFUND_DEFERRED');
        return;
    }
    await Payment.updateOne(guard, { $unset: { ...release, pollError: 1, pollFailures: 1 } }, { timestamps: false });
}
