import { serviceEvent } from '../services/diagnostics';
import { serverEnvironment as env } from '../config/env';
import { getSiteSettingsSingleton } from '../models/SiteSettings';
import Enquiry from '../models/Enquiry';
import Order from '../models/Order';
import type { IEmailJob } from '../models/EmailJob';
import { escapeText as e } from './records';
import { identity } from './identity';

export async function brevo(path: string, body?: unknown) {
    if (!env.BREVO_API_KEY) throw Error('Brevo is not configured');
    const started = Date.now();
    let response: Response;
    try {
        response = await fetch('https://api.brevo.com/v3' + path, {
            method: body ? 'POST' : 'GET',
            headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
            body: body ? JSON.stringify(body) : undefined,
            signal: AbortSignal.timeout(10000),
            redirect: 'error',
        });
    } catch {
        throw Error('unknown outcome');
    }
    if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        serviceEvent('MAIL_PROVIDER_ERROR', 'error', Date.now() - started, response.status);
        throw Error(response.status >= 500 ? 'unknown outcome' : 'Provider rejected request');
    }
    if (response.status === 204) return {};
    try {
        return await response.json();
    } catch {
        throw Error('unknown outcome');
    }
}
export async function renderMessage(job: IEmailJob, origins: Pick<typeof env, "CLIENT_URL" | "apiOrigin"> = env) {
    const doc = !job.jobId ? null : job.legacy ? await Enquiry.findById(job.jobId) : await Order.findById(job.jobId);
    const shop = doc?.recordSnapshot?.shop ?? identity(await getSiteSettingsSingleton());
    const sender = { name: env.BREVO_SENDER_NAME || shop.shopName, email: env.BREVO_SENDER_EMAIL };
    if (!sender.email && env.BREVO_API_KEY && env.EMAIL_TRANSPORT !== 'smtp') throw Error('Missing sender');
    const url = origins.CLIENT_URL.replace(/\/$/, '');
    const link = job.admin
        ? doc && job.legacy
            ? url + '/admin/enquiry/' + doc._id
            : url + '/admin/orders?q=' + encodeURIComponent(doc && 'orderNumber' in doc ? String(doc.orderNumber) : '')
        : doc
            ? url + '/track/' + encodeURIComponent(doc.trackingToken)
            : url + '/account/orders';
    const proofLink = doc && !job.legacy && !job.admin && job.subject.startsWith('Your proof')
        ? url + '/account/orders/' + encodeURIComponent(String(doc._id)) : '';
    const proof = proofLink ? '<p><a href="' + e(proofLink) + '">Review the private proof</a></p>' : '';
    const receipt = doc && !job.admin ? origins.apiOrigin.replace(/\/$/, '') + '/api/v1/records/receipt/' + encodeURIComponent(doc.trackingToken) : '';
    const product = doc?.recordSnapshot?.product;
    const content = [
        job.text,
        product && product + ' × ' + doc?.quantity,
        doc?.estimatedReadyDate && 'Ready by ' + doc.estimatedReadyDate,
        doc?.estimatedDeliveryDate && 'Delivery by ' + doc.estimatedDeliveryDate,
    ]
        .filter(Boolean)
        .join('\n');
    const signature = [shop.ownerName, shop.shopName, shop.shopPhone, shop.shopEmail].filter(Boolean).join(' · ');
    const logo = shop.shopLogoUrl?.startsWith('https://res.cloudinary.com/')
        ? '<img width="90" alt="" src="' + e(shop.shopLogoUrl) + '">'
        : '';
    const html =
        '<div style="max-width:560px;margin:auto;padding:24px;font-family:Arial,sans-serif;border:1px solid #eee1d8;border-radius:16px" dir="auto">' +
        logo +
        '<h2 style="color:#782738">' +
        e(shop.shopName) +
        '</h2><h3>' +
        e(job.subject) +
        '</h3><p style="line-height:1.7">' +
        e(content).replaceAll('\n', '<br>') +
        '</p><p><a style="color:white;background:#782738;display:inline-block;padding:14px;border-radius:8px" href="' +
        e(link) +
        '">View order and proof</a></p>' +
        proof +
        (receipt ? '<p><a href="' + e(receipt) + '">View receipt</a></p>' : '') +
        '<small>' +
        e(signature) +
        '</small></div>';
    return { sender, html, text: [content, link, proofLink, receipt, signature].filter(Boolean).join('\n') };
}
