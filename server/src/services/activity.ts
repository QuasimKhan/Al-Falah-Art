import { demand } from '../../../shared/demand.mjs';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Activity, DailyMetric } from '../models/Activity';
export const businessDay = (date: Date) => new Date(+date + 19800000).toISOString().slice(0, 10);
const id = z.string().regex(/^[a-f0-9]{24}$/i);
const name = z.enum([
    'page_view',
    'product_view',
    'search_query',
    'add_to_cart',
    'remove_from_cart',
    'promo_impression',
    'promo_click',
    'promo_dismiss',
    'checkout_started',
    'payment_initiated',
    'payment_succeeded',
    'payment_failed',
    'review_submitted',
    'whatsapp_click',
]);
const event = z
    .strictObject({
        name,
        productId: id.optional(),
        promoId: id.optional(),
        term: z
            .string()
            .trim()
            .max(48)
            .regex(/^[\p{L}\p{M} ]+$/u)
            .optional(),
        resultCount: z.number().int().nonnegative().max(100000).optional(),
    })
    .refine((v) =>
        v.name === 'search_query'
            ? !!demand(v.term) && v.resultCount !== undefined
            : !v.term && v.resultCount === undefined,
    );
export const batch = z.strictObject({ sessionId: z.uuid(), events: z.array(event).min(1).max(20) });
export interface ActivityAdapter {
    append(input: z.infer<typeof batch>, userId?: string): Promise<void>;
}
export const activityStore: ActivityAdapter = {
    async append({ events, sessionId }, userId) {
        const at = new Date(),
            day = businessDay(at);
        const grouped = new Map<string, { name: string; key: string; count: number; zero: number }>();
        for (const ev of events) {
            const key = ev.term?.toLowerCase() ?? ev.promoId ?? ev.productId ?? '';
            const group = ev.name + ':' + key;
            const row = grouped.get(group) ?? { name: ev.name, key, count: 0, zero: 0 };
            row.count++;
            if (ev.resultCount === 0) row.zero++;
            grouped.set(group, row);
        }
        await mongoose.connection.transaction(async (session) => {
            await Activity.insertMany(
                events.map((ev) => ({ ...ev, userId, sessionId, at })),
                { session, ordered: true },
            );
            await DailyMetric.bulkWrite(
                [...grouped.values()].map(({ name, key, count, zero }) => ({
                    updateOne: { filter: { day, name, key }, update: { $inc: { count, zero } }, upsert: true },
                })),
                { session },
            );
        });
    },
};
