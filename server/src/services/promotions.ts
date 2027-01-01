import { z } from 'zod';
import { Schema, model, type ClientSession, type Types } from 'mongoose';
import { localized, feeSchedule } from './fees';
import { AppError } from '../utils/AppError';
import { checkedPaise, percentageOf } from './money';
import { createHash } from 'node:crypto';
import type { Quote } from '../../../shared/print';
import type { ISiteSettings } from '../models/SiteSettings';
import { normalizeClientReturnTo } from '../../../shared/returnPath.mjs';

const id = z.string().regex(/^[a-f\d]{24}$/i);
const positive = z.number().int().positive();
const image = z.union([
    z.literal(''),
    z
        .string()
        .max(2048)
        .regex(/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/[^<>\s]+$/),
]);
export function safeTarget(path: string) {
    return /^\/(?:$|catalog(?:\?|$)|products\/|cart$)/.test(path) && !!normalizeClientReturnTo(path);
}
export const campaign = z
    .strictObject({
        title: localized,
        subtitle: localized,
        badge: localized,
        cta: localized,
        active: z.boolean(),
        priority: z.number().int().min(0).max(1000),
        startsAt: z.iso.datetime(),
        endsAt: z.iso.datetime(),
        kind: z.enum(['product', 'category', 'threshold', 'combo', 'buy-get', 'quantity']),
        products: z.array(id).max(10),
        category: z.union([id, z.literal('')]),
        minimum: positive,
        mode: z.enum(['percent', 'flat', 'bundle']),
        value: positive,
        cap: positive.nullable(),
        globalLimit: positive.nullable(),
        userLimit: positive.nullable(),
        allowStackWithOfferPrice: z.boolean(),
        allowStackWithCoupon: z.boolean(),
        layout: z.enum(['floating-bottom-card', 'centered-promo-modal', 'corner-offer-drawer']),
        frequency: z.enum(['session', 'day', 'week', 'forever']),
        theme: z.enum(['wine', 'paper']),
        audience: z.enum(['all', 'guests', 'logged-in']),
        device: z.enum(['mobile', 'desktop', 'both']),
        route: z.enum(['home', 'catalog', 'both']),
        threshold: positive.max(100),
        target: z.string().refine(safeTarget),
        imageUrl: image,
        mobileImage: image,
    })
    .refine(
        (p) =>
            p.endsAt > p.startsAt &&
            Date.parse(p.endsAt) > Date.parse(p.startsAt) &&
            (p.mode !== 'percent' || p.value <= 100) &&
            new Set(p.products).size === p.products.length &&
            (p.kind === 'category'
                ? !!p.category
                : p.kind === 'threshold' || p.products.length >= (['combo', 'buy-get'].includes(p.kind) ? 2 : 1)) &&
            (p.mode !== 'bundle' || p.kind === 'combo') &&
            (p.kind !== 'buy-get' || p.products.length === 2),
    );
export type Campaign = z.infer<typeof campaign>;
const schema = new Schema(
    {
        active: Boolean,
        startsAt: Date,
        endsAt: Date,
        priority: Number,
        uses: { type: Number, default: 0 },
        rule: { type: Schema.Types.Mixed, required: true },
    },
    { timestamps: true },
);
schema.index({ active: 1, priority: -1, _id: 1, endsAt: 1 });
export const Promotion = model('Promotion', schema);
const usage = new Schema({ promotionId: Schema.Types.ObjectId, userId: Schema.Types.ObjectId, count: Number });
usage.index({ promotionId: 1, userId: 1 }, { unique: true });
export const PromoUse = model('PromoUse', usage);
export async function currentPromos(now = new Date(), userId?: string) {
    const rows = await Promotion.find({ active: true, startsAt: { $lte: now }, endsAt: { $gt: now } })
        .sort({ priority: -1, _id: 1 })
        .limit(50)
        .lean();
    const limited = rows.filter((p) => p.rule.userLimit).map((p) => p._id);
    const uses =
        userId && limited.length
            ? await PromoUse.find({ userId, promotionId: { $in: limited } })
                  .select('promotionId count')
                  .limit(50)
                  .lean()
            : [];
    return rows.filter((row) => {
        const rule = row.rule as Campaign;
        const count = uses.find((use) => String(use.promotionId) === String(row._id))?.count ?? 0;
        return (!rule.globalLimit || row.uses < rule.globalLimit) && (!rule.userLimit || count < rule.userLimit);
    });
}
type Line = {
    id: string;
    category: string;
    quantity: number;
    price: number;
    coupon: number;
    offer: boolean;
    hasCoupon: boolean;
};
export function allocate(p: Campaign, lines: Line[], now = new Date(), participants?: Set<number>) {
    if (!p.active || now.getTime() < Date.parse(p.startsAt) || now.getTime() >= Date.parse(p.endsAt)) return;
    if (!p.allowStackWithCoupon && lines.some((l) => l.hasCoupon)) return;
    const eligible = lines.map(
        (l) =>
            (p.allowStackWithOfferPrice || !l.offer) &&
            (p.kind === 'threshold' ||
                (p.kind === 'category' ? l.category === p.category : p.products.includes(l.id))),
    );
    const count = (id: string) => lines.reduce((n, l, i) => n + (eligible[i] && l.id === id ? l.quantity : 0), 0);
    const bundle = p.kind === 'combo',
        gift = p.kind === 'buy-get';
    const sets = bundle ? Math.min(...p.products.map(count)) : 0;
    if (bundle && !sets) return;
    const remaining = new Map(p.products.map((id) => [id, sets]));
    if (gift) remaining.set(p.products[1], Math.floor(count(p.products[0]) / p.minimum));
    const bases = lines.map((l, i) => {
        if (!eligible[i] || (p.kind === 'quantity' && count(l.id) < p.minimum)) return 0;
        const qty = bundle || gift ? Math.min(l.quantity, remaining.get(l.id) ?? 0) : l.quantity;
        remaining.set(l.id, (remaining.get(l.id) ?? 0) - qty);
        return Math.min(checkedPaise(l.price * qty), checkedPaise(l.price * l.quantity - l.coupon));
    });
    const total = checkedPaise(bases.reduce((a, b) => a + b, 0));
    if (!total || (p.kind === 'threshold' && total < p.minimum)) return;
    let discount = gift
        ? total
        : p.mode === 'bundle'
          ? total - checkedPaise(sets * p.value)
          : p.mode === 'percent'
            ? percentageOf(total, p.value)
            : p.value;
    discount = Math.min(discount, total, p.cap ?? total);
    if (discount <= 0) return;
    let running = 0,
        allocated = 0;
    return bases.map((base, i) => {
        if (base || (gift && eligible[i] && lines[i].id === p.products[0])) participants?.add(i);
        running += base;
        const to = Number((BigInt(discount) * BigInt(running)) / BigInt(total));
        const share = to - allocated;
        allocated = to;
        return share;
    });
}
type Priced = Quote & {
    product: { _id: Types.ObjectId; categoryId: Types.ObjectId };
    quantity: number;
    couponSnapshot?: unknown;
    promotionVersion?: number;
};
export async function promote(quotes: Priced[], settings: ISiteSettings, userId?: string) {
    if (!settings.hasPromotions) return;
    const lines = quotes.map((q) => ({
        id: String(q.product._id),
        category: String(q.product.categoryId),
        quantity: q.quantity,
        price: q.unitPricePaise,
        coupon: q.discountPaise,
        offer: !!q.compareAtPaise,
        hasCoupon: !!q.couponSnapshot,
    }));
    for (const row of await currentPromos(new Date(), userId)) {
        const p = row.rule as Campaign;
        const participants = new Set<number>();
        const amounts = allocate(p, lines, new Date(), participants);
        if (!amounts) continue;
        for (const [i, q] of quotes.entries()) {
            const share = amounts[i];
            const linked = participants.size > 1 && participants.has(i) &&
                ['combo', 'buy-get', 'threshold', 'quantity'].includes(p.kind);
            if (!share && !linked) continue;
            if (linked) q.promotionGroupSize = participants.size;
            q.promotionId = String(row._id);
            q.promotionDiscountPaise = share;
            q.promotionVersion = row.__v;
            q.discountPaise += share;
            Object.assign(
                q,
                feeSchedule(
                    q.subtotalPaise,
                    q.discountPaise,
                    q.deliveryChargePaise,
                    settings,
                    q.feeBreakdownSnapshot?.offlineBalance,
                ),
            );
            q.revision = createHash('sha256')
                .update(JSON.stringify([q.revision, q.promotionId, row.__v, share, q.promotionGroupSize]))
                .digest('hex');
        }
        return;
    }
}
export async function redeem(q: Quote, userId: Types.ObjectId, session: ClientSession) {
    if (!q.promotionId) return;
    const now = new Date(),
        where = {
            _id: q.promotionId,
            __v: q.promotionVersion,
            active: true,
            startsAt: { $lte: now },
            endsAt: { $gt: now },
        };
    const row = await Promotion.findOne(where).session(session);
    const changed = () => new AppError('Offer unavailable. Refresh your quote.', 409);
    if (!row) throw changed();
    const { globalLimit, userLimit } = row.rule as Campaign;
    const result = await Promotion.updateOne(
        { ...where, ...(globalLimit && { uses: { $lt: globalLimit } }) },
        { $inc: { uses: 1 } },
        { session, timestamps: false },
    );
    if (!result.modifiedCount) throw changed();
    if (userLimit) {
        const match = { promotionId: row._id, userId };
        const used = await PromoUse.findOne(match).session(session);
        if ((used?.count ?? 0) >= userLimit) throw changed();
        await PromoUse.updateOne(
            { ...match, ...(used && { count: used.count }) },
            { $inc: { count: 1 } },
            { session, upsert: !used },
        );
    }
}
