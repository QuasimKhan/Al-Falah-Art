import { serviceEvent } from '../services/diagnostics';
import { selectRecords } from '../services/recordSelection';
import { Router, type Response } from 'express';
import mongoose from 'mongoose';
import { renewTracking } from '../services/trackingRenewal';
import { protectAdmin, requireCsrf } from '../middlewares/authMiddleware';
import Order from '../models/Order';
import Enquiry from '../models/Enquiry';
import { getSiteSettingsSingleton } from '../models/SiteSettings';
import { records, printHtml, csv, pdf } from '../services/records';
import { AppError } from '../utils/AppError';
import { lockOrder, voidStates } from '../services/orderLocks';

const router = Router();
const invalid = () => new AppError('Record unavailable', 404);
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
    const data = await renewTracking(String(req.params.id), req.body, String(req.user!._id));
    res.set('Cache-Control', 'private, no-store').json({ success: true, data });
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
    const { id, from, to, state, payment, scope = 'orders', q } = req.query;
    const settings = req.query.preview === '1' ? null : await getSiteSettingsSingleton();
    const result = await mongoose.connection.transaction(async session => {
        const { selected, preview } = await selectRecords(req.query, session);
        return { preview, rows: settings ? await records(selected, settings, session) : null };
    }, { readConcern: { level: 'snapshot' } });
    const { rows, preview } = result;
    if (!rows) {
        res.json({ success: true, data: preview });
        return;
    }
    const format = req.query.format === 'csv' ? 'csv' : req.query.format === 'print' ? 'print' : 'pdf';
    const label = [
        scope === 'all' ? 'Orders and enquiries' : scope === 'enquiries' ? 'Enquiries' : 'Orders',
        q && 'Filtered search',
        'Created (Asia/Kolkata)',
        from || 'start',
        to || 'end',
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
        selection: preview.selection,
        id,
        format,
        at: new Date(),
        count: rows.length,
        result: 'started',
    });
    try {
        const html = format !== 'csv' ? await printHtml(rows, q ? label + " · " + q : label, true) : '';
        const output = format === 'csv' ? csv(rows, q ? label + " · " + q : label) : format === 'pdf' ? await pdf(html) : html;
        await audit.updateOne({ _id: insertedId }, { $set: { result: 'rendered' } });
        if (format === 'print') res.type('html').send(output);
        else
            res.attachment('orders-' + insertedId + '.' + format)
                .type(format === 'csv' ? 'text/csv' : 'application/pdf')
                .send(output);
    } catch (error) {
        await audit
            .updateOne({ _id: insertedId }, { $set: { result: 'failed' } })
            .catch(() => serviceEvent('EXPORT_FAILED'));
        throw error;
    }
});
export default router;
