import { rupeesToPaise } from './money';
import { readFileSync, existsSync } from 'node:fs';
import sharp from 'sharp';
import type { IOrder } from '../models/Order';
import type { IEnquiry } from '../models/Enquiry';
import Proof from '../models/Proof';
import Payment from '../models/Payment';
import GatewayEvent from '../models/GatewayEvent';
import { groupByParent, summarizeLedger, summaryFor } from './finance';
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
// Bound database round trips even when a report contains hundreds of orders.
// Read sequentially because a MongoDB transaction shares one session.
export async function records(jobs: (IOrder | IEnquiry)[], settings: ISiteSettings, session: ClientSession) {
    if (!jobs.length) return [];
    const ids = jobs.map((job) => job._id);
    const match = { $or: [{ orderId: { $in: ids } }, { enquiryId: { $in: ids } }] };
    const payments = groupByParent(await Payment.find(match).sort({ createdAt: 1, _id: 1 }).session(session).lean());
    const failures = groupByParent(
        await GatewayEvent.find({ ...match, kind: 'payment.failed' })
            .sort({ createdAt: 1 })
            .session(session)
            .lean(),
    );
    const approvals = groupByParent(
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
        const type = modern ? 'orders' : 'enquiries';
        const result = summarizeLedger(payments[type].get(id) ?? [], failures[type].get(id));
        const { history, review } = result;
        const summary = summaryFor(job, result);
        const snapshot = job.recordSnapshot;
        const shop = snapshot?.shop ?? identity(settings);
        const customer = snapshot?.customer;
        const price = modern
            ? job.priceSnapshot
            : {
                  unitPricePaise: rupeesToPaise(job.pricingSnapshot.unitPrice),
                  subtotalPaise: rupeesToPaise(job.pricingSnapshot.subtotal),
                  totalPaise: rupeesToPaise(job.pricingSnapshot.totalPayable),
                  discountPaise: rupeesToPaise(job.pricingSnapshot.discount ?? 0),
                  platformFeePaise: rupeesToPaise(job.pricingSnapshot.platformFee ?? 0),
                  deliveryChargePaise: rupeesToPaise(job.pricingSnapshot.deliveryCharge ?? 0),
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
                  modern && job.stockVariant !== "default" && job.stockVariant,
              ]
                  .filter(Boolean)
                  .join(' · ');
        const stages = modern
            ? job.stateHistory.map((h) => [h.occurredAt, h.toState, h.actorType, h.actorId])
            : (job.stages ?? []).map((h) => [h.at, h.status]);
        const proofs = modern ? approvals.orders.get(id) ?? [] : [];
        return {
            ref,offerLabel: modern ? job.productSnapshot.offerLabel?.en : undefined,compareAtPaise: modern ? job.productSnapshot.compareAtPaise : undefined,
            fee:job.feeBreakdownSnapshot,
            fulfillmentType:modern ? job.fulfillmentType : undefined,
            recordKind: modern ? 'Order' : 'Enquiry',
            created: job.createdAt,
            stage: modern ? job.state : job.status,
            shop,
            legacyBrand: !snapshot,
            customer,
            product,
            details,
            quantity: job.quantity,
            price,
            coupon: modern ? job.couponSnapshot?.code : undefined,
            pickup,
            summary,
            review,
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
            'Waived INR',
            'Record type',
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
            r.review ? 'Payment under review' : r.summary.paymentStatus,
            r.customer?.name,
            r.customer?.phone,
            r.customer?.email,
            r.ready,
            r.delivery,
            ...Array(4),
            r.summary.waivedPaise / 100,
            r.recordKind,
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
const receiptStyles = `
    *{box-sizing:border-box}
    body{margin:0;background:#f5f4f1;color:#292427;font:14px/1.55 noto-sans,noto-naskh-arabic,noto-sans-devanagari,sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
    article{margin:24px auto;padding:clamp(18px,5vw,44px);max-width:800px;background:white;border-top:5px solid #79253a}
    article+article{break-before:page}
    header,.pair,.meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:14px}
    header{border-bottom:1px solid #c6bfc1;padding-bottom:18px}
    header>div:first-child{flex:1;min-width:min(230px,100%)}
    h1,h2,h3,p{margin:0}h1{color:#79253a;font-size:24px;line-height:1.25}
    h2{font-size:18px}h3{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#69454d;margin-bottom:4px}
    small,footer{font-size:12px;color:#675d5f}img{max-width:120px;object-fit:contain;margin-bottom:6px}
    .reference{text-align:right}.meta{padding:18px 0}.meta>div{max-width:100%}
    .status{font-size:13px;font-weight:bold;color:#79253a;border:1px solid #cdb9bd;border-radius:4px;display:inline-block;padding:3px 9px;margin:5px 0}
    .item{background:#f8f5f2;padding:12px 14px;border-left:3px solid #79253a}
    table{width:100%;border-collapse:collapse;margin:8px 0 20px}
    th,td{padding:7px 4px;text-align:left;border-bottom:1px solid #e7e2e2}
    td:last-child,th:last-child{text-align:right;white-space:nowrap}
    .total td{font-size:16px;font-weight:bold;border-top:1.5px solid #8e7c80}
    .due{font-weight:bold;color:#79253a}
    .payment{display:grid;grid-template-columns:1fr auto;gap:6px;padding:8px 0;border-bottom:1px solid #e7e2e2;font-size:13px}
    .payment b{white-space:nowrap}
    footer{margin-top:20px;padding-top:12px;border-top:1px solid #c6bfc1}
    header,.meta,.item,.payment,tr,tfoot,footer{break-inside:avoid}h3{break-after:avoid}
    @media(max-width:520px){article{margin:0}.reference{text-align:left}}
    @media print{body{background:white;font-size:12px;print-color-adjust:exact}article{margin:0 auto;padding:5mm 2mm 0}td{padding:5px 4px}footer,small{font-size:10px}}
`;
const receiptTime = (value?: Date) => value?.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
}) ?? 'Date unavailable';
const displayStage = (stage: string) => stage.replaceAll('_', ' ').toLowerCase().replace(/^./, c => c.toUpperCase());

export async function printHtml(rows: RecordData[], title: string, audit = false) {
    const e = escapeText;
    const logos = new Map<string, string>();
    const line = (key: string, amount: string, style = '') =>
        `<tr class="${style}"><td>${e(key)}</td><td>${e(amount)}</td></tr>`;
    let html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <title>Order receipt · ${e(rows.length === 1 ? rows[0].ref : title)}</title>
        <style>${fonts}${receiptStyles}</style></head><body>`;
    for (const r of rows) {
        const s = r.shop, p = r.price;
        if (s.shopLogoUrl && !logos.has(s.shopLogoUrl)) logos.set(s.shopLogoUrl, await logo(s.shopLogoUrl));
        const closed = ['CANCELLED', 'Cancelled', 'REFUNDED', 'REFUND_PENDING'].includes(r.stage);
        const contact = [s.ownerName, s.shopPhone, s.shopEmail, s.shopAddress, s.gstNumber && 'GSTIN ' + s.gstNumber];
        const customer = [r.customer?.name, r.customer?.phone, r.customer?.email].filter(Boolean);
        const dates = [r.ready && 'Ready by ' + r.ready, r.delivery && 'Delivery by ' + r.delivery];
        html += `<article>
            <header><div>
                ${logos.get(s.shopLogoUrl || '') || ''}
                <h1 dir="auto">${e(s.shopName)}</h1>
                ${s.tagline ? '<p dir="auto">' + e(s.tagline) + '</p>' : ''}
                <small dir="auto">${contact.filter(Boolean).map(e).join(' · ')}</small>
                ${r.legacyBrand ? '<p><small>Current shop letterhead · Original details unavailable</small></p>' : ''}
            </div><div class="reference">
                <h3>${e(r.recordKind)} receipt</h3><h2>${e(r.ref)}</h2>
                <small>${e(receiptTime(r.created))} IST</small><br>
                <span class="status">${e(r.review ? 'Payment under review' : closed ? displayStage(r.stage) : r.summary.paymentStatus)}</span>
            </div></header>
            <div class="meta"><div><h3>Customer</h3>
                <p dir="auto">${customer.length ? customer.map(e).join('<br>') : 'Historical details unavailable'}</p>
            </div><div><h3>${r.pickup ? 'Shop pickup' : 'Home delivery'}</h3>
                <p>${e(displayStage(r.stage))}</p>
                ${closed ? '' : '<small>' + dates.filter(Boolean).map(e).join('<br>') + '</small>'}
            </div></div>
            <div class="item"><b dir="auto">${e(r.product)}</b><p dir="auto">${e(r.details)}</p></div>
            <table><tbody>
                ${r.fulfillmentType==='READY_TO_SHIP'?line('Fulfillment','Ready to ship'):''}
                ${r.compareAtPaise && r.compareAtPaise>p.unitPricePaise?line('Compare at / unit' + (r.offerLabel ? ' · ' + r.offerLabel : ''),rs(r.compareAtPaise)+' · Save '+rs(r.compareAtPaise-p.unitPricePaise)):''}
                ${line('Subtotal · ' + r.quantity + ' × ' + rs(p.unitPricePaise), rs(p.subtotalPaise))}
                ${line('Discount' + (r.coupon ? ' · ' + r.coupon : ''), (p.discountPaise ? '−' : '') + rs(p.discountPaise))}
                ${line(r.pickup ? 'Shop Pickup' : 'Home Delivery', r.pickup ? 'Free (₹0)' : rs(p.deliveryChargePaise))}
                ${line(r.fee?.label.en??'Platform fee', rs(p.platformFeePaise))}
            </tbody><tfoot>
                ${line(closed ? 'Original order total' : 'Total', rs(p.totalPaise), 'total')}
                ${line('Paid', rs(r.summary.amountPaid))}
                ${r.summary.waivedPaise ? line('Waived', rs(r.summary.waivedPaise)) : ''}
                ${line('Remaining', rs(r.summary.balanceDue), 'due')}
            </tfoot></table>
            <h3>Transaction history</h3>
            ${r.history.map(t => `<div class="payment"><div>
                ${e(t.method)} · ${e(t.status)} · ${e(t.reference)}<br>
                <small>${e(receiptTime(t.at))} IST</small></div>
                <b>${e(rs(t.amountPaise))}</b></div>`).join('') || '<p>No payments recorded.</p>'}`;
        if (audit) {
            const history = [
                ...r.stages,
                ...r.proofs.map(p => [p.decidedAt || p.createdAt, 'Proof ' + p.version, p.customerDecision, p.decidedBy]),
                ...r.changes.map(d => [d.at, d.reason, d.ready, d.delivery, d.actor]),
            ];
            html += '<h3>History and approvals</h3>' + history.map(row =>
                '<p>' + row.map(value => e(value instanceof Date ? receiptTime(value) + ' IST' : value)).join(' · ') + '</p>'
            ).join('');
        }
        html += `<footer>${e(title || 'Please quote your order number when contacting the studio. All amounts in INR.')}</footer></article>`;
    }
    return html + '</body></html>';
}
let active = 0;
export async function pdf(html: string) {
    if (serverEnvironment.SERVER_PDF === 'off') throw new AppError('Use the print view and choose Save as PDF.', 503);
    if (active >= 1) throw new AppError('PDF service busy. Use the print view or retry shortly.', 503);
    active++;
    try {
        const { chromium } = await import('playwright-core');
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
