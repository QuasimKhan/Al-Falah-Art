import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { protectAdmin, requireCsrf, requireUser } from '../middlewares/authMiddleware';
import { Review, ReviewVote, publicFields, recount, visible } from '../models/Review';
import Order from '../models/Order';
import { readQuoteSettings } from '../models/SiteSettings';
import { AppError } from '../utils/AppError';
import { uploadSlot } from '../middlewares/capacity';
import { catalogImageUpload } from '../config/cloudinary';
import { uploadCatalogImage } from '../controllers/adminCatalogController';
import { linkAssets, ManagedAsset } from '../services/assetLifecycle';
const reviews = Router();
const id = z.string().regex(/^[a-f0-9]{24}$/i);
const text = z
    .string()
    .trim()
    .max(1000)
    .refine((s) => !/[<>]|https?:|www\.|\b(?:fuck|shit|scamlink)\b|(.)\1{12}/iu.test(s));
const content = z.strictObject({
    rating: z.number().int().min(1).max(5),
    title: z.string().max(100).pipe(text).default(''),
    body: text.default(''),
    mediaUrls: z.array(z.string().url().max(2048)).max(3).optional(),
});
const missing = () => new AppError('Review unavailable', 404);
const page = (v: unknown) => (Number(v || 1) - 1) * 10;
reviews.get('/reviews/product/:id', async (req, res) => {
    const field =
        {
            highest: 'rating',
            lowest: 'rating',
            helpful: 'helpfulCount',
            recent: 'createdAt',
            verified: 'createdAt',
        }[String(req.query.sort)] ?? 'createdAt';
    const filter = {
        ...visible,
        productId: req.params.id,
        ...(req.query.sort === 'verified' && { verifiedPurchase: true }),
    };
    const data = await Review.find(filter)
        .select(publicFields)
        .sort({ [field]: req.query.sort === 'lowest' ? 1 : -1, _id: -1 })
        .skip(page(req.query.page))
        .limit(11)
        .lean();
    res.json({ success: true, data: data.slice(0, 10), more: data.length > 10 });
});
reviews.get('/reviews/mine', requireUser, async (req, res) => {
    const data = await Review.find({ userId: req.user!._id, deletedAt: null })
        .select(publicFields + ' productId status')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
    res.json({ success: true, data });
});
reviews.get('/reviews/prompts', requireUser, async (req, res) => {
    const data = await Order.find({ userId: req.user!._id, state: 'COMPLETED' as const, reviewedAt: null })
        .select(
            'productSnapshot.productId productSnapshot.productName reviewPromptDismissedAt reviewSnoozeUntil orderNumber',
        )
        .sort({ createdAt: -1, _id: -1 })
        .limit(50)
        .lean();
    res.json({ success: true, data });
});
reviews.post('/reviews/prompts/:id', requireUser, requireCsrf, async (req, res) => {
    const { dismiss } = z.strictObject({ dismiss: z.boolean() }).parse(req.body);
    const where = { _id: req.params.id, userId: req.user!._id, state: 'COMPLETED' as const, reviewedAt: null };
    const order = await Order.findOne(where).select('checkoutId').lean();
    if (!order) throw missing();
    await Order.updateMany(
        dismiss && order.checkoutId ? { userId: req.user!._id, checkoutId: order.checkoutId } : where,
        {
            $set: dismiss
                ? { reviewPromptDismissedAt: new Date() }
                : { reviewSnoozeUntil: new Date(Date.now() + 7 * 86400000) },
        },
        { timestamps: false },
    );
    res.json({ success: true });
});
reviews.post(
    '/reviews/media',
    requireUser,
    requireCsrf,
    uploadSlot,
    catalogImageUpload.single('image'),
    uploadCatalogImage,
);
reviews.post('/reviews', requireUser, requireCsrf, async (req, res) => {
    const { orderId, ...input } = content.extend({ orderId: id }).parse(req.body);
    const userId = req.user!._id;
    const data = await mongoose.connection.transaction(async (session) => {
        const order = await Order.findOneAndUpdate(
            { _id: orderId, userId, state: 'COMPLETED' as const, reviewedAt: null },
            { $set: { reviewedAt: new Date() } },
            { session, timestamps: false },
        );
        if (!order) throw new AppError('A completed, unreviewed order is required.', 409);
        for (const url of input.mediaUrls ?? []) {
            const asset = await ManagedAsset.findOne({
                url,
                owner: userId,
                delivery: 'upload',
                state: 'ready',
            }).session(session);
            if (!asset) throw new AppError('Upload a new review image.', 400);
            await linkAssets([asset.id], userId, session);
        }
        const policy = await readQuoteSettings(session);
        const r = await new Review({
            ...input,
            productId: order.productSnapshot.productId,
            orderId,
            orderItemId: orderId,
            userId,
            status: policy.autoPublishVerified ? 'PUBLISHED' : 'PENDING',
        }).save({ session });
        await recount(r.productId, session);
        return { id: r.id, status: r.status };
    });
    res.status(201).json({ success: true, data });
});
reviews.post('/reviews/:id/vote', requireUser, requireCsrf, async (req, res) => {
    const { kind } = z.strictObject({ kind: z.enum(['helpful', 'flag']) }).parse(req.body);
    await mongoose.connection.transaction(async (session) => {
        const row = await Review.updateOne(
            { _id: req.params.id, ...visible },
            { $inc: { [kind === 'flag' ? 'flaggedCount' : 'helpfulCount']: 1 } },
            { session },
        );
        if (!row.matchedCount) throw missing();
        await new ReviewVote({ reviewId: req.params.id, userId: req.user!._id, kind }).save({ session });
    });
    res.json({ success: true });
});
reviews.get('/admin/reviews', protectAdmin, async (req, res) => {
    const status = z
        .enum(['PENDING', 'PUBLISHED', 'REJECTED', 'HIDDEN', 'flagged'])
        .optional()
        .parse(req.query.status);
    const data = await Review.find({
        deletedAt: null,
        ...(status === 'flagged' ? { flaggedCount: { $gt: 0 } } : status ? { status } : {}),
    })
        .sort({ createdAt: -1, _id: -1 })
        .skip(page(req.query.page))
        .limit(10)
        .lean();
    res.json({ success: true, data });
});
function change(action: 'moderate' | 'edit' | 'delete'): import('express').RequestHandler {
    return async (req, res) => {
        await mongoose.connection.transaction(async (session) => {
            const r = await Review.findOne({
                _id: req.params.id,
                deletedAt: null,
                ...(action !== 'moderate' && { userId: req.user!._id }),
            }).session(session);
            if (!r) throw missing();
            if (action === 'delete') r.deletedAt = new Date();
            else if (action === 'edit') {
                const v = content.omit({ mediaUrls: true }).parse(req.body);
                const approved =
                    r.status !== 'REJECTED' &&
                    r.status !== 'HIDDEN' &&
                    (await readQuoteSettings(session)).autoPublishVerified;
                Object.assign(r, v, {
                    editedAt: new Date(),
                    featured: false,
                    status: approved ? 'PUBLISHED' : 'PENDING',
                });
            } else {
                const v = z
                    .strictObject({
                        status: z.enum(['PENDING', 'PUBLISHED', 'HIDDEN', 'REJECTED']),
                        featured: z.boolean(),
                        reply: text.optional(),
                        version: z.number().int(),
                    })
                    .parse(req.body);
                if (r.__v !== v.version) throw new AppError('Review changed. Refresh first.', 409);
                r.status = v.status;
                r.featured = v.featured;
                if (v.reply !== undefined) r.adminReply = v.reply ? { body: v.reply, at: new Date() } : undefined;
            }
            await r.save({ session });
            await recount(r.productId, session);
        });
        res.json({ success: true });
    };
}
reviews.patch('/admin/reviews/:id', protectAdmin, requireCsrf, change('moderate'));
reviews.patch('/reviews/:id', requireUser, requireCsrf, change('edit'));
reviews.delete('/reviews/:id', requireUser, requireCsrf, change('delete'));
export default reviews;
