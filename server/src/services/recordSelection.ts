import type { ClientSession } from 'mongoose';
import { createHash } from 'node:crypto';
import Order, { type IOrder } from '../models/Order';
import Enquiry, { type IEnquiry } from '../models/Enquiry';
import { AppError } from '../utils/AppError';
import { jobFilter } from './jobFilters';
import { paymentPage } from './paymentReporting';

export const exportLimit = 500;
type Job = IOrder | IEnquiry;
const sort = { createdAt: -1, _id: -1 } as const;

// The middleware validates calendar dates, scope, states and bounded search input.
// All formats and the preview use this same ordered, snapshot-consistent selection.
export async function selectRecords(query: Record<string, unknown>, session: ClientSession) {
    const { id, scope = 'orders', from, to, state, payment, q } = query;
    const selected: Job[] = [];
    const states = state ? String(state).split(',') : [];
    for (const legacy of [false, true]) {
        if (scope !== 'all' && (scope === 'enquiries') !== legacy) continue;
        const available = exportLimit + 1 - selected.length;
        if (!available) break;
        const filter = await jobFilter(legacy, states, String(q ?? ''), session);
        if (id) filter._id = id;
        if (from || to) filter.createdAt = {
            ...(from ? { $gte: new Date(from + 'T00:00:00+05:30') } : {}),
            ...(to ? { $lt: new Date(Date.parse(to + 'T00:00:00+05:30') + 86400000) } : {}),
        };
        if (payment) {
            const candidates = legacy
                ? Enquiry.find(filter).select('status pricingSnapshot').session(session).sort(sort).lean().cursor()
                : Order.find(filter).select('state priceSnapshot').session(session).sort(sort).lean().cursor();
            filter._id = { $in: await paymentPage(candidates, String(payment), 0, available, session) };
        }
        const jobs = legacy ? await Enquiry.find(filter).session(session).sort(sort).limit(available)
            : await Order.find(filter).session(session).sort(sort).limit(available);
        selected.push(...jobs);
    }
    const selection = createHash('sha256').update(JSON.stringify(selected.map(job =>
        ['state' in job ? 'order' : 'enquiry', String(job._id), job.get('__v')]))).digest('hex');
    const preview = { scope, selection, count: selected.length, overLimit: selected.length > exportLimit };
    if (query.preview !== '1') {
        if (query.selection && selection !== query.selection)
            throw new AppError('Results changed. Preview the export again.', 409);
        if (preview.overLimit) throw new AppError('Choose a shorter range of at most 500 records.', 400);
        if (!selected.length) throw new AppError('No matching records.', 404);
    }
    return { preview, selected };
}
