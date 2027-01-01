import { Router, type Request } from 'express';
import { readAppToken } from '../auth/authService';
import { serverEnvironment } from '../config/env';
import { z } from 'zod';
import { protectAdmin, requireCsrf } from '../middlewares/authMiddleware';
import { slabPrice, checkedPaise } from '../services/money';
import { Promotion, allocate, campaign, currentPromos, type Campaign } from '../services/promotions';
import SiteSettings, { getSiteSettingsSingleton } from '../models/SiteSettings';
import { saveWithAssets } from '../services/assetLifecycle';
import { AppError } from '../utils/AppError';
import Product from '../models/Product';
const router = Router();
const available = (req: Request) =>
    currentPromos(new Date(), readAppToken(req.cookies?.jwt, serverEnvironment.JWT_SECRET)?.sub);
router.get('/promotions', async (req, res) => {
    const rows = await available(req);
    const data = rows.map((r) => ({ ...r.rule, id: r._id, updatedAt: r.updatedAt }));
    res.json({ success: true, data });
});
router.get('/admin/promotions', protectAdmin, async (_req, res) => {
    const rows = await Promotion.find().sort({ updatedAt: -1 }).limit(100).lean();
    res.json({ success: true, data: rows.map((r) => ({ id: r._id, version: r.__v, rule: r.rule, uses: r.uses })) });
});
// A preview simulates the start of the campaign. It never creates a use.
router.post('/admin/promotions/preview', protectAdmin, requireCsrf, async (req, res) => {
    const p = campaign.parse(req.body);
    const filter = p.products.length
        ? { _id: { $in: p.products } }
        : p.kind === 'category'
          ? { categoryId: p.category }
          : {};
    const products = await Product.find({ ...filter, isActive: true })
        .select('name categoryId pricingSlabs compareAtPaise variants')
        .sort({ _id: 1 })
        .limit(p.products.length || 1)
        .lean();
    if (!products.length || products.length < p.products.length)
        throw new AppError('Select active products for the preview', 400);
    const lines = products.map((row) => {
        if (row.variants?.length || !row.pricingSlabs.length)
            throw new AppError('Size-dependent prices require a custom quote', 400);
        const id = String(row._id);
        const minimum = p.kind === 'quantity' || (p.kind === 'buy-get' && id === p.products[0]) ? p.minimum : 1;
        const quantity = Math.max(minimum, row.pricingSlabs[0].minQty);
        const tier = row.pricingSlabs.find(
            (t) => t.minQty <= quantity && (t.maxQty == null || t.maxQty >= quantity),
        );
        if (!tier) throw new AppError('No tier for the selected quantity', 400);
        const price = slabPrice(tier);
        return {
            name: row.name,
            id,
            quantity,
            category: String(row.categoryId),
            price,
            coupon: 0,
            offer: (row.compareAtPaise ?? 0) > price,
            hasCoupon: false,
        };
    });
    const discounts = allocate({ ...p, active: true }, lines, new Date(p.startsAt));
    const before = checkedPaise(lines.reduce((n, l) => n + l.quantity * l.price, 0));
    const after = before - (discounts?.reduce((a, b) => a + b, 0) ?? 0);
    res.json({ success: true, data: { before, after, items: lines.map((l) => l.name + ' × ' + l.quantity) } });
});
router.post('/admin/promotions', protectAdmin, requireCsrf, async (req, res) => {
    const { id, version, rule } = z
        .strictObject({
            id: z
                .string()
                .regex(/^[a-f0-9]{24}$/i)
                .optional(),
            version: z.number().int().nonnegative().optional(),
            rule: campaign,
        })
        .parse(req.body);
    if (id && version === undefined) throw new AppError('Reload before editing an offer', 409);
    const settings = await getSiteSettingsSingleton();
    const doc = {
        rule,
        startsAt: new Date(rule.startsAt),
        endsAt: new Date(rule.endsAt),
        active: rule.active,
        priority: rule.priority,
    };
    if ((await Product.countDocuments({ _id: { $in: rule.products } })) !== rule.products.length)
        throw new AppError('Check product IDs', 400);
    const result = await saveWithAssets(
        { imageUrl: rule.imageUrl, previewUrl: rule.mobileImage },
        req.user!._id,
        async (session) => {
            const row = id
                ? await Promotion.findOneAndUpdate(
                      { _id: id, __v: version },
                      { $set: doc, $inc: { __v: 1 } },
                      { session, returnDocument: 'after' },
                  )
                : await new Promotion(doc).save({ session });
            if (!row) throw new AppError('Offer changed. Reload it before saving.', 409);
            await SiteSettings.updateOne({ _id: settings._id }, { $set: { hasPromotions: true } }, { session });
            return row;
        },
        true,
    );
    res.json({ success: true, data: { id: result._id } });
});
router.get('/promotions/:id/bundle', async (req, res) => {
    const row = (await available(req)).find((r) => String(r._id) === req.params.id);
    if (!row || (row.rule.globalLimit && row.uses >= row.rule.globalLimit)) throw new AppError('Offer ended', 404);
    const rule = row.rule as Campaign;
    const products = await Product.find({ _id: { $in: rule.products }, isActive: true })
        .select('name slug pricingSlabs fulfillmentType')
        .limit(10)
        .lean();
    if (!['combo', 'buy-get'].includes(rule.kind) || products.length !== rule.products.length)
        throw new AppError('Bundle unavailable', 404);
    res.json({
        success: true,
        data: products.map((p) => ({
            id: p._id,
            slug: p.slug,
            name: p.name,
            type: p.fulfillmentType,
            quantity: Math.max(
                p.pricingSlabs[0]?.minQty ?? 1,
                rule.kind === 'buy-get' && String(p._id) === rule.products[0] ? rule.minimum : 1,
            ),
        })),
    });
});
export default router;
