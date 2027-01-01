import type { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { ORDER_STATES } from '../models/Order';
import { ENQUIRY_STATES } from '../models/Enquiry';
import { statuses } from '../services/finance';
import { decodeProductCursor } from '../services/catalogReadContract';
import { AppError } from '../utils/AppError';

const id = z.string().regex(/^[0-9a-f]{24}$/i);
const token = z.string().regex(/^[a-zA-Z0-9_-]{12,128}$/);
const slug = z.string().max(200).regex(/^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u);
const text = (max: number) => z.string().max(max).regex(/^[^\p{Cc}\uFFFD]*$/u);
const optional = (rule: z.ZodType) => z.union([rule, z.literal('')]).optional();
const date = optional(z.iso.date());
const flag = z.enum(['0', '1']).optional();
const state = z.string().max(512).refine(value => {
    const parts = value.split(',');
    return new Set(parts).size === parts.length && parts.every(item => ORDER_STATES.some(s => s === item));
});
const payment = optional(z.enum(statuses));
const pageNumber = z.string().regex(/^(?:[1-9]\d{0,4}|100000)$/).optional();
const empty = z.strictObject({});
const adminList = {
    q: text(100).optional(), limit: z.string().regex(/^(?:[1-9]\d?|100)$/).optional(),
    cursor: z.string().max(300).regex(/^[A-Za-z0-9_-]+$/).optional(),
};
const catalogList = z.strictObject({ ...adminList, visibility: optional(z.enum(['visible', 'hidden'])) });
const byPath: Record<string, z.ZodType> = {
    '/catalog/products': z.strictObject({
        sort: z.enum(['newest', 'name_asc', 'name_desc']).optional(),
        search: text(120).optional(), category: optional(slug),
        limit: z.string().regex(/^(?:[1-9]|[1-4]\d|50)$/).optional(),
        cursor: z.string().max(2048).regex(/^[A-Za-z0-9_-]+$/).optional(),
    }).refine(query => {
        if (!query.cursor) return true;
        return Boolean(decodeProductCursor(query.cursor, query.sort ?? 'name_asc'));
    }),
    '/catalog/samples': z.strictObject({ category: optional(slug), product: optional(slug), sample: slug.optional() }),
    '/catalog/recent': z.strictObject({ ids: z.string().max(99).refine(value => {
        const ids = value.split(',');
        return ids.length <= 4 && ids.every(item => id.safeParse(item).success);
    }) }),
    '/mail/status': z.strictObject({ page: pageNumber, campaignPage: pageNumber }),
    '/notifications': z.strictObject({ cursor: adminList.cursor }),
    '/enquiries/admin': z.strictObject({
        status: optional(z.enum(ENQUIRY_STATES)), payment, q: text(100).optional(),
        page: pageNumber,
    }),
    '/admin/users':z.strictObject({q:text(80).optional(),page:pageNumber,segment:z.enum(['all','top','repeat','new','abandoned','pending','suspended']).optional()}),
    '/admin/analytics':z.strictObject({from:date,to:date}),
    '/admin/audit':z.strictObject({page:pageNumber}),
    '/admin/reviews':z.strictObject({page:pageNumber,status:z.enum(['PENDING','PUBLISHED','REJECTED','HIDDEN','flagged']).optional()}),
    '/orders/me': z.strictObject({page:pageNumber}),
    '/admin/orders': z.strictObject({
        state: optional(state), payment, page: pageNumber,
        q: text(100).optional(),
    }),
    '/admin/metrics': z.strictObject({ month: z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/).optional() }),
    '/admin/customers': z.strictObject(adminList),
    '/admin/catalog/categories': catalogList,
    '/admin/catalog/products': catalogList,
    '/admin/catalog/templates': catalogList.extend({ productId: id.optional() }),
    '/admin/catalog/samples': catalogList,
    '/admin/coupons': catalogList,
    '/admin/inventory': z.strictObject({ ...adminList, history: flag, productId: id.optional() }),
    '/records/export': z.strictObject({
        id: id.optional(), from: date, to: date, payment, q: text(100).optional(),
        scope: z.enum(['orders', 'enquiries', 'all']).optional(), preview: flag,
        selection: z.string().regex(/^[a-f0-9]{64}$/).optional(),
        state: optional(state.or(z.enum(ENQUIRY_STATES))),
        format: z.enum(['pdf', 'csv', 'print']).optional(),
    }).refine(query => {
        if (query.from && query.to && String(query.from) > String(query.to)) return false;
        if (query.scope === 'all') return !query.state && !query.id && !query.q && !query.payment;
        if (!query.state) return true;
        return query.scope === 'enquiries' ? z.enum(ENQUIRY_STATES).safeParse(query.state).success
            : state.safeParse(query.state).success;
    }),
    '/auth/google': z.strictObject({ returnTo: text(2048).optional() }),
    '/auth/google/callback': z.object({ state: text(128).optional(), code: text(4096).optional() })
        .catchall(text(2048)),
};

const receipt = z.strictObject({ format: z.enum(['pdf', 'print']).optional() });
const download = z.strictObject({ download: flag });
export const validateQuery: RequestHandler = (req, res, next) => {
    const path = req.path.toLowerCase().replace(/\/$/, '');
    const rule = /^\/reviews\/product\/[a-f0-9]{24}$/.test(path) ? z.strictObject({page:pageNumber,sort:z.enum(['recent','highest','lowest','helpful','verified']).optional()}) : path.startsWith('/records/receipt/') ? receipt :
        /^\/(?:admin\/)?orders\/[^/]+\/(?:template|(?:attachments|proofs)\/[^/]+)\/url$/.test(path)
            ? download : byPath[path] ?? empty;
    if (req.url.length > 8192 || Object.keys(req.query).length > 16 || !rule.safeParse(req.query).success)
        return next(new AppError('Check the request filters and try again.', 400));
    if (!path.startsWith('/catalog/')) res.set('Cache-Control', 'private, no-store');
    next();
};

export function validateParams(router: Router, prefix: string) {
    const rules = {
        id, proofId: id, index: z.string().regex(/^(?:0|[1-9]\d{0,5})$/), slug, trackingToken: token,
        token: prefix === '/api/v1/mail' ? z.string().regex(/^[0-9a-f]{24}\.[0-9a-f]{64}$/i) : token,
    };
    for (const [name, rule] of Object.entries(rules)) {
        router.param(name, (_req, _res, next, value) =>
            next(rule.safeParse(value).success ? undefined : new AppError('Record unavailable', 404)));
    }
}
