import type { IOrder } from '../models/Order';
import type { IEnquiry } from '../models/Enquiry';
import { randomUUID } from 'node:crypto';

const milestones: Record<string, string> = {
    CONFIRMED:'Order confirmed. Ready to pack',
    ARTWORK_REVIEW: 'Artwork in review',
    DESIGNING: 'Design in progress',
    PROOF_SHARED: 'Your proof is ready',
    APPROVED_FOR_PRINT: 'Design approved',
    REVISION_REQUESTED: 'Revision requested',
    PRINTING: 'In production',
    READY_FOR_PICKUP: 'Ready for pickup',
    READY_FOR_DISPATCH: 'Ready for dispatch',
    DISPATCHED: 'Out for delivery',
    COMPLETED: 'Order completed',
    'Content/Design Approved': 'Your proof is ready',
    'Awaiting Payment': 'Design approved',
};
export function queueUpdate(job: IOrder | IEnquiry) {
    if (job.$locals.reconcilingRefund) return;
    const modern = 'state' in job;
    const stage = modern ? job.state : job.status;
    let title = '';
    if (job.isNew) title = modern ? 'Order received' : 'Enquiry received';
    else if (job.isModified('dateChanges')) title = 'Estimated date updated';
    else if (job.isModified('amountPaid') && job.amountPaid) title = 'Payment confirmed';
    else if (job.isModified(modern ? 'state' : 'status')) title = milestones[stage] ?? stage.replaceAll('_', ' ');
    if (!title) return;
    job.queuedUpdates ??= [];
    job.queuedUpdates.push({ key: randomUUID(), queuedAt: new Date(), title, paid: job.amountPaid ?? 0, due: job.balanceDue ?? 0 });
}
