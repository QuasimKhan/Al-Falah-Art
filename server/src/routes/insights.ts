import { closeUserStreams } from '../services/orderStream';
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { protectAdmin, requireCsrf, matchesCsrf } from '../middlewares/authMiddleware';
import { Activity, Audit } from '../models/Activity';
import { readAppToken } from '../auth/authService';
import { isAdminAllowlisted } from '../auth/passport';
import { serverEnvironment as env } from '../config/env';
import { activityStore, batch, businessDay } from '../services/activity';
import { report } from '../services/report';
import User from '../models/User';
import Customer from '../models/Customer';
import Order from '../models/Order';
import Payment from '../models/Payment';
import { Review } from '../models/Review';
import { AppError } from '../utils/AppError';
const router = Router();
const offset = (page: unknown) => (Number(page || 1) - 1) * 25;
router.post('/events/batch', async (req, res) => {
    const data = batch.parse(req.body);
    const token = readAppToken(req.cookies?.jwt, env.JWT_SECRET);
    const linked =
        token &&
        matchesCsrf(req, token.sub, env.csrfSecret) &&
        (await User.exists({ _id: token.sub, isActive: true, sessionVersion: token.sessionVersion ?? 0 }));
    await activityStore.append(data, linked && token ? token.sub : undefined);
    res.status(202).json({ success: true });
});
router.get('/admin/audit', protectAdmin, async (req, res) => {
    const data = await Audit.find().sort({ at: -1 }).skip(offset(req.query.page)).limit(25).lean();
    res.json({ success: true, data });
});
const userColumns = { name: 1, email: 1, isActive: 1, role: 1, createdAt: 1, lastLoginAt: 1 };
router.get('/admin/users', protectAdmin, async (req, res) => {
    const { segment, q } = req.query,
        pattern =
            typeof q === 'string' && q ? new RegExp(q.replace(/[.*+?^{}$()|[\]\\]/g, '\\$&'), 'i') : undefined;
    const where = {
        ...(pattern && { $or: [{ name: pattern }, { email: pattern }] }),
        ...(segment === 'suspended' && { isActive: false }),
        ...(segment === 'new' && { createdAt: { $gte: new Date(Date.now() - 30 * 86400000) } }),
    };
    const data = await User.aggregate([
        { $match: where },
        { $project: userColumns },
        {
            $lookup: {
                from: Order.collection.name,
                localField: '_id',
                foreignField: 'userId',
                as: 'summary',
                pipeline: [
                    {
                        $group: {
                            _id: { $ifNull: ['$checkoutId', '$_id'] },
                            amountPaid: { $sum: '$amountPaid' },
                            balanceDue: { $sum: '$balanceDue' },
                            createdAt: { $max: '$createdAt' },
                        },
                    },
                    {
                        $group: {
                            _id: null,
                            ltv: { $sum: '$amountPaid' },
                            purchases: { $sum: { $cond: [{ $gt: ['$amountPaid', 0] }, 1, 0] } },
                            pending: { $sum: { $cond: [{ $gt: ['$balanceDue', 0] }, 1, 0] } },
                            latest: { $max: '$createdAt' },
                        },
                    },
                ],
            },
        },
        {
            $set: {
                ltv: { $ifNull: [{ $first: '$summary.ltv' }, 0] },
                purchases: { $ifNull: [{ $first: '$summary.purchases' }, 0] },
            },
        },
        ...(segment === 'repeat'
            ? [{ $match: { purchases: { $gt: 1 } } }]
            : segment === 'pending'
              ? [{ $match: { 'summary.pending': { $gt: 0 } } }]
              : []),
        ...(segment === 'abandoned'
            ? [
                  {
                      $lookup: {
                          from: Activity.collection.name,
                          localField: '_id',
                          foreignField: 'userId',
                          as: 'last',
                          pipeline: [
                              { $match: { name: { $in: ['add_to_cart', 'remove_from_cart'] } } },
                              { $sort: { at: -1 } },
                              { $limit: 1 },
                          ],
                      },
                  },
                  {
                      $match: {
                          'last.name': 'add_to_cart',
                          $expr: {
                              $gt: [
                                  { $first: '$last.at' },
                                  { $ifNull: [{ $first: '$summary.latest' }, new Date(0)] },
                              ],
                          },
                      },
                  },
              ]
            : []),
        { $sort: segment === 'top' ? { ltv: -1, _id: -1 } : { createdAt: -1, _id: -1 } },
        { $skip: offset(req.query.page) },
        { $limit: 25 },
        { $project: { ...userColumns, ltv: 1, purchases: 1 } },
    ] as mongoose.PipelineStage[]).option({ maxTimeMS: 8000 });
    res.json({ success: true, data });
});
router.get('/admin/users/:id', protectAdmin, async (req, res) => {
    const userId = String(req.params.id);
    const user = await User.findById(userId)
        .select({ ...userColumns, internalNotes: 1, assistance: 1, suspensionReason: 1, __v: 1 })
        .lean();
    if (!user) throw new AppError('Account missing', 404);
    const customer = await Customer.findOne({ userId }).select('addresses._id phone').lean();
    const orders = await Order.find({ userId })
        .select('orderNumber state productSnapshot.productName amountPaid balanceDue createdAt')
        .sort({ createdAt: -1 })
        .limit(40)
        .lean();
    const payments = await Payment.find({ userId })
        .select('amountPaise status reversals.amountPaise createdAt')
        .sort({ createdAt: -1 })
        .limit(40)
        .lean();
    const reviews = await Review.find({ userId, deletedAt: null })
        .select('rating title body status')
        .sort({ createdAt: -1 })
        .limit(25)
        .lean();
    const events = await Activity.find({ userId })
        .select('at name term productId promoId')
        .sort({ at: -1 })
        .limit(50)
        .lean();
    const [totals] = await Order.aggregate([
        { $match: { userId: user._id } },
        { $group: { _id: null, ltv: { $sum: '$amountPaid' }, count: { $sum: 1 } } },
    ]);
    res.json({
        success: true,
        data: {
            user,
            orders,
            payments,
            reviews,
            events,
            phone: customer?.phone,
            addressCount: customer?.addresses?.length ?? 0,
            totals,
        },
    });
});
router.patch('/admin/users/:id', protectAdmin, requireCsrf, async (req, res) => {
    const note = z
        .string()
        .trim()
        .max(1000)
        .regex(/^[^<>]*$/);
    const patch = z
        .strictObject({
            version: z.number().int().nonnegative(),
            isActive: z.boolean(),
            suspensionReason: note,
            internalNotes: note,
            assistance: note,
        })
        .parse(req.body);
    const user = await User.findById(req.params.id);
    if (!user) throw new AppError('Account missing', 404);
    const changed = user.isActive !== patch.isActive;
    if (
        changed &&
        (user._id.equals(req.user!._id) || user.role === 'admin' || (await isAdminAllowlisted(user.email)))
    )
        throw new AppError('Administrator accounts are protected.', 403);
    if (!patch.isActive && !patch.suspensionReason) throw new AppError('Enter a suspension reason', 400);
    const { version, ...fields } = patch;
    const result = await User.updateOne(
        { _id: user._id, __v: version, isActive: user.isActive, role: user.role },
        { $set: fields, $inc: { __v: 1, ...(changed && { sessionVersion: 1 }) } },
    );
    if (!result.modifiedCount) throw new AppError('Account changed. Reload first.', 409);
    if (changed) closeUserStreams(String(user._id));
    res.json({ success: true });
});
router.get('/admin/analytics', protectAdmin, async (req, res) => {
    const end = new Date((req.query.to || businessDay(new Date())) + 'T00:00:00+05:30');
    end.setUTCDate(end.getUTCDate() + 1);
    const start = req.query.from ? new Date(req.query.from + 'T00:00:00+05:30') : new Date(+end - 30 * 86400000);
    const span = +end - +start;
    if (!Number.isFinite(span) || span <= 0 || span > 366 * 86400000)
        throw new AppError('Choose a range of 1 to 366 days.', 400);
    const current = await report(start, end, true);
    const previous = await report(new Date(+start - span), start, false);
    res.json({ success: true, data: { ...current, previous: previous.kpi } });
});
export default router;
