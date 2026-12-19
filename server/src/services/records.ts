import { readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import type { IOrder } from '../models/Order';
import type { IEnquiry } from '../models/Enquiry';
import Proof from '../models/Proof';
import Payment from '../models/Payment';
import GatewayEvent from '../models/GatewayEvent';
import { summarizeLedger, summaryFor } from './finance';
import { identity } from './identity';
import type { ISiteSettings } from '../models/SiteSettings';
import { serverEnvironment } from '../config/env';
import type { ClientSession } from 'mongoose';
import { AppError } from '../utils/AppError';

export const escapeText = (v: unknown) =>
    String(v ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
const rs = (n: number) => '₹' + (n / 100).toFixed(2);
function byJob<T extends { orderId?: unknown; enquiryId?: unknown }>(entries: T[]) {
    const grouped = new Map<string, T[]>();
    for (const entry of entries) {
        const key = String(entry.orderId ?? entry.enquiryId);
        const values = grouped.get(key) ?? [];
        values.push(entry);
        grouped.set(key, values);
    }
    return grouped;
}

// Bound database round trips even when a report contains hundreds of orders.
// Read sequentially because a MongoDB transaction shares one session.
export async function records(jobs: (IOrder | IEnquiry)[], settings: ISiteSettings, session: ClientSession) {
    if (!jobs.length) return [];
    const ids = jobs.map((job) => job._id);
    const match = { $or: [{ orderId: { $in: ids } }, { enquiryId: { $in: ids } }] };
    const payments = byJob(await Payment.find(match).sort({ createdAt: 1, _id: 1 }).session(session).lean());
    const failures = byJob(
        await GatewayEvent.find({ ...match, kind: 'payment.failed' })
            .sort({ createdAt: 1 })
            .session(session)
            .lean(),
    );
    const approvals = byJob(
        await Proof.find({ orderId: { $in: ids } })
            .select('-storageKey')
            .session(session)
            .sort({ version: 1 })
            .lean(),
    );
    return jobs.map((job) => {
        const id = String(job._id);
        const modern = 'state' in job;
        const ref = modern ? job.orderNumber : id;
        const { history, paid } = summarizeLedger(payments.get(id) ?? [], failures.get(id) ?? []);
        const summary = summaryFor(job, paid);
        const snapshot = job.recordSnapshot;
        const shop = snapshot?.shop ?? identity(settings);
        const customer = snapshot?.customer;
        const price = modern
            ? job.priceSnapshot
            : {
                  unitPricePaise: Math.round(job.pricingSnapshot.unitPrice * 100),
                  subtotalPaise: Math.round(job.pricingSnapshot.subtotal * 100),
                  totalPaise: Math.round(job.pricingSnapshot.totalPayable * 100),
                  discountPaise: Math.round((job.pricingSnapshot.discount ?? 0) * 100),
                  platformFeePaise: Math.round((job.pricingSnapshot.platformFee ?? 0) * 100),
                  deliveryChargePaise: Math.round((job.pricingSnapshot.deliveryCharge ?? 0) * 100),
              };
        const pickup = modern ? job.fulfillmentMode === 'pickup' : job.deliveryMode === 'Pickup';
        const product = snapshot?.product ?? (modern ? job.productSnapshot.productName : 'Historical item unavailable');
        const options = modern ? job.printSpecificationsSnapshot : undefined;
        const details = job.printChoice
            ? [job.printChoice.label, job.printChoice.basis].join(' · ')
            : [
                  modern && job.productSnapshot.sizeLabel,
                  options?.dimension?.label,
                  options?.paperGsm && options.paperGsm + ' GSM',
                  options?.finish,
                  modern && job.stockVariant,
              ]
                  .filter(Boolean)
                  .join(' · ');
        const stages = modern
            ? job.stateHistory.map((h) => [h.occurredAt, h.toState, h.actorType, h.actorId])
            : (job.stages ?? []).map((h) => [h.at, h.status]);
        const proofs = approvals.get(id) ?? [];
        return {
            ref,
            created: job.createdAt,
            stage: modern ? job.state : job.status,
            shop,
            legacyBrand: !snapshot,
            customer,
            product,
            details,
            quantity: job.quantity,
            price,
            pickup,
            summary,
            history,
            stages,
            proofs,
            changes: job.dateChanges ?? [],
            ready: job.estimatedReadyDate,
            delivery: job.estimatedDeliveryDate,
        };
    });
}
type RecordData = Awaited<ReturnType<typeof records>>[number];
export function csv(rows: RecordData[], filters: string) {
    const lines: unknown[][] = [
        ['Report', filters],
        [
            'Type',
            'Order',
            'Date (UTC)',
            'Status',
            'Product',
            'Options',
            'Quantity',
            'Unit INR',
            'Subtotal',
            'Discount',
            'Delivery',
            'Fee',
            'Total',
            'Paid',
            'Remaining',
            'Payment status',
            'Customer',
            'Phone',
            'Email',
            'Ready',
            'Delivery date',
            'Reference',
            'Method',
            'Transaction INR',
            'Actor',
        ],
    ];
    for (const r of rows) {
        const p = r.price;
        lines.push([
            'Sale',
            r.ref,
            r.created,
            r.stage,
            r.product,
            r.details,
            r.quantity,
            ...[
                p.unitPricePaise,
                p.subtotalPaise,
                p.discountPaise,
                p.deliveryChargePaise,
                p.platformFeePaise,
                p.totalPaise,
                r.summary.amountPaid,
                r.summary.balanceDue,
            ].map((v) => v / 100),
            r.summary.paymentStatus,
            r.customer?.name,
            r.customer?.phone,
            r.customer?.email,
            r.ready,
            r.delivery,
        ]);
        for (const h of r.history)
            lines.push([
                'Transaction',
                r.ref,
                h.at,
                h.status,
                ...Array(17),
                h.reference,
                h.method,
                h.amountPaise / 100,
            ]);
        for (const [date, status, role, actor] of r.stages)
            lines.push(['Stage', r.ref, date, status, ...Array(20), actor || role]);
        for (const p of r.proofs)
            lines.push([
                'Proof ' + p.version,
                r.ref,
                p.decidedAt || p.createdAt,
                p.customerDecision,
                ...Array(20),
                p.decidedBy,
            ]);
        for (const d of r.changes)
            lines.push(['ETA', r.ref, d.at, d.reason, ...Array(15), d.ready, d.delivery, ...Array(3), d.actor]);
    }
    return (
        '\uFEFF' +
        lines
            .map((row) =>
                row
                    .map((v) => {
                        let t = v instanceof Date ? v.toISOString() : String(v ?? '');
                        if (typeof v === 'string' && /^[\s\u0000-\u001f]*[+=@-]/.test(t)) t = "'" + t;
                        return '"' + t.replaceAll('"', '""') + '"';
                    })
                    .join(','),
            )
            .join('\r\n')
    );
}
const fonts = [
    ['noto-sans', 'latin'],
    ['noto-naskh-arabic', 'arabic'],
    ['noto-sans-devanagari', 'devanagari'],
]
    .map(([name, range]) => {
        const bytes = readFileSync(
            require.resolve('@fontsource/' + name + '/files/' + name + '-' + range + '-400-normal.woff2'),
        );
        return '@font-face{font-family:' + name + ';src:url(data:font/woff2;base64,' + bytes.toString('base64') + ')}';
    })
    .join('');
async function logo(url?: string) {
    if (!url || !serverEnvironment.CLOUDINARY_CLOUD_NAME) return '';
    try {
        const u = new URL(url);
        if (
            u.origin !== 'https://res.cloudinary.com' ||
            !u.pathname.startsWith('/' + serverEnvironment.CLOUDINARY_CLOUD_NAME + '/image/upload/')
        )
            return '';
        const response = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(3000) });
        if (!response.ok || !response.body) return '';
        const chunks: Buffer[] = [];
        let len = 0;
        for await (const bytes of response.body) {
            if ((len += bytes.length) > 10485760) return '';
            chunks.push(Buffer.from(bytes));
        }
        const png = await sharp(Buffer.concat(chunks), { limitInputPixels: 64000000 })
            .resize(180, 90, { fit: 'inside' })
            .png()
            .toBuffer();
        return '<img alt="Logo" height="55" src="data:image/png;base64,' + png.toString('base64') + '">';
    } catch {
        return '';
    }
}
export async function printHtml(rows: RecordData[], title: string, audit = false) {
    const e = escapeText;
    const logos = new Map<string, string>();
    let html =
        '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Order receipt</title><style>' +
        fonts +
        'body{margin:24px auto;padding:0 20px;max-width:720px;font:15px/1.6 noto-sans,noto-naskh-arabic,noto-sans-devanagari,sans-serif;color:#2c2321;overflow-wrap:anywhere}article+article{break-before:page}h1,h2{color:#782738;margin:12px 0}strong{background:#eef6ee;padding:6px}table{width:100%;border-collapse:collapse;margin:14px 0}td{border-bottom:1px solid #ddd;padding:6px}td:last-child{text-align:right}tr{break-inside:avoid}small{color:#604d48}img{float:right}</style></head><body>';
    for (const r of rows) {
        const s = r.shop,
            p = r.price;
        if (s.shopLogoUrl && !logos.has(s.shopLogoUrl)) logos.set(s.shopLogoUrl, await logo(s.shopLogoUrl));
        const line = (k: string, v: string) => '<tr><td>' + e(k) + '</td><td dir="auto">' + e(v) + '</td></tr>';
        html +=
            '<article>' +
            (logos.get(s.shopLogoUrl || '') || '') +
            '<h1 dir="auto">' +
            e(s.shopName) +
            '</h1><div dir="auto">' +
            [s.tagline, s.ownerName, s.shopPhone, s.shopEmail, s.shopAddress, s.gstNumber && 'GST ' + s.gstNumber]
                .filter(Boolean)
                .map(e)
                .join(' · ') +
            '</div>' +
            (r.legacyBrand ? '<small>Current shop letterhead · Original details unavailable</small>' : '') +
            '<h2>Order receipt · ' +
            e(r.ref) +
            '</h2><small>' +
            e(r.created?.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })) +
            ' IST · ' +
            e(r.stage) +
            '</small><p dir="auto">' +
            [r.customer?.name, r.customer?.phone, r.customer?.email].filter(Boolean).map(e).join(' · ') +
            '</p><p dir="auto">' +
            e(r.product) +
            ' · ' +
            e(r.details) +
            '</p><table>' +
            line(r.quantity + ' × ' + rs(p.unitPricePaise), rs(p.subtotalPaise)) +
            line('Discount', rs(p.discountPaise)) +
            line(r.pickup ? 'Shop Pickup' : 'Home Delivery', r.pickup ? 'Free (₹0)' : rs(p.deliveryChargePaise)) +
            line('Platform fee', rs(p.platformFeePaise)) +
            line('Total', rs(p.totalPaise)) +
            line('Paid', rs(r.summary.amountPaid)) +
            line('Remaining', rs(r.summary.balanceDue)) +
            '</table><strong>' +
            e(r.summary.paymentStatus) +
            '</strong><p>' +
            e(
                [r.ready && 'Ready by ' + r.ready, r.delivery && 'Delivery by ' + r.delivery]
                    .filter(Boolean)
                    .join(' · '),
            ) +
            '</p>' +
            '<h3>Transaction History</h3>' +
            r.history
                .map((t) =>
                    [t.at?.toISOString(), t.method, t.reference, t.status, rs(t.amountPaise)].map(e).join(' · '),
                )
                .join('<br>');
        if (audit)
            html +=
                '<h3>History and approvals</h3>' +
                [
                    ...r.stages,
                    ...r.proofs.map((p) => [
                        p.decidedAt || p.createdAt,
                        'Proof ' + p.version,
                        p.customerDecision,
                        p.decidedBy,
                    ]),
                    ...r.changes.map((d) => [d.at, d.reason, d.ready, d.delivery, d.actor]),
                ]
                    .map((a) => a.map(e).join(' · '))
                    .join('<br>');
        html += '<p><small>' + e(title) + '</small></p></article>';
    }
    return html + '</body></html>';
}
let active = 0;
export async function pdf(html: string) {
    if (active >= 2) throw new AppError('PDF service busy. Use the print view or retry shortly.', 503);
    active++;
    try {
        const browser = await chromium.launch({
            executablePath: ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].find(
                existsSync,
            ),
            timeout: 12000,
        });
        try {
            const page = await browser.newPage({ javaScriptEnabled: false, offline: true });
            await page.route('**/*', (route) => route.abort());
            await page.setContent(html, { timeout: 15000 });
            await page.evaluate(() => document.fonts.ready.then(() => true));
            return await page.pdf({
                format: 'A4',
                margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' },
                printBackground: true,
            });
        } finally {
            await browser.close();
        }
    } finally {
        active--;
    }
}
