import { Router, type Response } from 'express';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { protectAdmin, requireCsrf } from '../middlewares/authMiddleware';
import Order from '../models/Order';
import Enquiry from '../models/Enquiry';
import { getSiteSettingsSingleton } from '../models/SiteSettings';
import { records, printHtml, csv, pdf } from '../services/records';
import { AppError } from '../utils/AppError';
import { lockOrder, voidStates } from '../services/orderLocks';

const router = Router();
const invalid = () => new AppError('Record unavailable', 404);
const visits = new Map<string, number>();
setInterval(() => visits.clear(), 60000).unref();
function headers(res: Response) {
    res.set({
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
            "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-ancestors 'none'",
    });
}
const day = (v: unknown) => {
    if (
        typeof v !== 'string' ||
        !/^\d{4}-\d\d-\d\d$/.test(v) ||
        !Number.isFinite(Date.parse(v)) ||
        new Date(v).toISOString().slice(0, 10) !== v
    )
        throw new AppError('Enter a valid calendar date', 400);
    return v;
};
router.get('/receipt/:token', async (req, res) => {
    const key = req.ip || 'local';
    visits.set(key, (visits.get(key) ?? 0) + 1);
    if (visits.get(key)! > 60) throw new AppError('Too many requests. Try again in a minute.', 429);
    headers(res);
    const trackingToken = req.params.token;
    if (!/^[a-zA-Z0-9_-]{12,128}$/.test(trackingToken)) throw invalid();
    const settings = await getSiteSettingsSingleton();
    const data = await mongoose.connection.transaction(
        async (session) => {
            const job =
                (await Order.findOne({ trackingToken }).session(session)) ??
                (await Enquiry.findOne({ trackingToken }).session(session));
            if (!job) throw invalid();
            return { id: job._id, rows: await records([job], settings, session) };
        },
        { readConcern: { level: 'snapshot' } },
    );
    const html = await printHtml(data.rows, '');
    if (req.query.format === 'pdf')
        res.attachment('receipt-' + data.id + '.pdf')
            .type('application/pdf')
            .send(await pdf(html));
    else res.type('html').send(html);
});
router.use(protectAdmin);
router.post('/:id/renew', requireCsrf, async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) throw invalid();
    const trackingToken = crypto.randomBytes(24).toString('hex');
    const job =
        (await Order.findByIdAndUpdate(req.params.id, { trackingToken })) ??
        (await Enquiry.findByIdAndUpdate(req.params.id, { trackingToken }));
    if (!job) throw invalid();
    res.set('Cache-Control', 'no-store').json({ success: true, data: { trackingToken } });
});
router.patch('/:id/dates', requireCsrf, async (req, res) => {
    const ready = day(req.body.ready);
    const reason = String(req.body.reason ?? '').trim();
    if (!reason || reason.length > 500) throw new AppError('Give a short reason for the change', 400);
    await mongoose.connection.transaction(async (session) => {
        if (!mongoose.isObjectIdOrHexString(req.params.id)) throw invalid();
        const id = String(req.params.id);
        const job =
            req.body.legacy === true ? await Enquiry.findById(id).session(session) : await lockOrder(id, session);
        if (!job) throw invalid();
        const closed =
            'state' in job
                ? [...voidStates, 'COMPLETED', 'DISPATCHED', 'CANCELLATION_REQUESTED'].includes(job.state)
                : ['Completed', 'Cancelled', 'Out for Delivery'].includes(job.status);
        if (closed || !Number.isSafeInteger(req.body.version) || req.body.version !== job.get('__v'))
            throw new AppError('Order closed or changed. Refresh the order.', 409);
        const courier = 'state' in job ? job.fulfillmentMode === 'courier' : job.deliveryMode === 'Delivery';
        const delivery = courier ? day(req.body.delivery) : undefined;
        if (delivery && delivery < ready) throw new AppError('Delivery cannot be before readiness', 400);
        if (ready === job.estimatedReadyDate && delivery === job.estimatedDeliveryDate)
            throw new AppError('Dates are unchanged', 400);
        job.dateChanges = [
            ...(job.dateChanges ?? []),
            {
                fromReady: job.estimatedReadyDate,
                fromDelivery: job.estimatedDeliveryDate,
                ready,
                delivery,
                actor: String(req.user!._id),
                reason,
                at: new Date(),
            },
        ];
        job.estimatedReadyDate = ready;
        job.estimatedDeliveryDate = delivery;
        await job.save({ session });
    });
    res.json({ success: true });
});
router.get('/export', async (req, res) => {
    headers(res);
    const { id, from, to, state, payment } = req.query;
    if (id && !mongoose.isObjectIdOrHexString(id)) throw invalid();
    const filter: Record<string, unknown> = {};
    if (id) filter._id = id;
    if (payment) filter.paymentStatus = String(payment);
    if (from || to) {
        const start = from ? Date.parse(day(from) + 'T00:00:00+05:30') : 0;
        const end = to ? Date.parse(day(to) + 'T00:00:00+05:30') + 86400000 : Date.now() + 1;
        if (end <= start) throw new AppError('Invalid date range', 400);
        filter.createdAt = { $gte: new Date(start), $lt: new Date(end) };
    }
    const settings = await getSiteSettingsSingleton();
    const query: Record<string, unknown> = state ? { state: { $in: String(state).split(',') } } : {};
    const rows = await mongoose.connection.transaction(
        async (session) => {
            const orders = await Order.find({ ...filter, ...query })
                .session(session)
                .limit(501)
                .sort({ _id: 1 });
            const enquiries = await Enquiry.find({ ...filter, ...(state ? { status: String(state) } : {}) })
                .session(session)
                .limit(501)
                .sort({ _id: 1 });
            if (orders.length + enquiries.length > 500)
                throw new AppError('Choose a shorter range of at most 500 orders', 400);
            return records([...orders, ...enquiries], settings, session);
        },
        { readConcern: { level: 'snapshot' } },
    );
    if (!rows.length) throw invalid();
    const format = req.query.format === 'csv' ? 'csv' : req.query.format === 'print' ? 'print' : 'pdf';
    const label = [
        'Created (Asia/Kolkata)',
        from || 'start',
        to || 'today',
        state,
        payment,
        'as of',
        new Date().toISOString(),
    ]
        .filter(Boolean)
        .join(' · ');
    const audit = mongoose.connection.collection('record_exports');
    const { insertedId } = await audit.insertOne({
        actor: req.user?._id,
        label,
        id,
        format,
        at: new Date(),
        count: rows.length,
        result: 'started',
    });
    try {
        const html = format !== 'csv' ? await printHtml(rows, label, true) : '';
        const output = format === 'csv' ? csv(rows, label) : format === 'pdf' ? await pdf(html) : html;
        await audit.updateOne({ _id: insertedId }, { $set: { result: 'rendered' } });
        if (format === 'print') res.type('html').send(output);
        else
            res.attachment('orders-' + insertedId + '.' + format)
                .type(format === 'csv' ? 'text/csv' : 'application/pdf')
                .send(output);
    } catch (error) {
        await audit
            .updateOne({ _id: insertedId }, { $set: { result: 'failed' } })
            .catch(() => console.warn('[EXPORT] Could not mark report failure'));
        throw error;
    }
});
export default router;
