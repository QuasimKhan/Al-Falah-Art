// Built client, real SSR, deterministic loopback API. No provider or shop data.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { createRenderer } from '../renderer.mjs';
import { render, shopPages } from '../dist/server/entry-server.js';
const dist = resolve('dist'),
    index = await readFile(dist + '/index.html', 'utf8');
const id = 'b'.repeat(24),
    category = {
        id,
        slug: 'cards',
        name: 'Cards',
        formSchema: [],
        formSchemaVersion: 1,
        designSourcePolicy: 'studio_or_customer_artwork',
    };
const local = { en: 'Test', hi: 'परीक्षण', ur: 'ٹیسٹ' };
const product = {
    id,
    slug: 'item',
    name: 'Test item',
    category,
    description: 'Browser test',
    fulfillmentType: 'READY_TO_SHIP',
    pricingSlabs: [{ minQty: 1, maxQty: null, unitPricePaise: 10000 }],
    compareAtPaise: 12000,
    variants: [{ key: 'default', available: 5 }],
    // Use the existing icon as a keyboard test target. These URLs are confined to the test server.
    gallery: ['/favicon.svg?1', '/favicon.svg?2', '/favicon.svg?3'],
};
const quote = {
    revision: 'test',
    subtotalPaise: 10000,
    unitPricePaise: 10000,
    discountPaise: 0,
    deliveryChargePaise: 0,
    compareAtPaise: 12000,
    advancePaise: 5118,
    totalPaise: 10236,
    feeBreakdownSnapshot: { label: local, platformFeeTotalPaise: 236, platformFeeGstPaise: 36, refundable: true },
};
const promo = {
    id,
    title: local,
    badge: local,
    subtitle: local,
    cta: local,
    route: 'both',
    audience: 'all',
    device: 'both',
    threshold: 25,
    startsAt: new Date(Date.now() - 60000).toISOString(),
    endsAt: new Date(Date.now() + 600000).toISOString(),
    updatedAt: '1',
    frequency: 'day',
    target: '/catalog',
    layout: 'floating-bottom-card',
    theme: 'wine',
    active: true,
};
const identity = { id, email: 'buyer@example.test', name: 'Test', role: 'customer' };
const data = {
    '/auth/me': identity,
    '/catalog/categories': [category],
    '/catalog/products': [product],
    '/catalog/products/item': product,
    ['/catalog/products/' + id]: product,
    '/catalog/offers': { shop: { name: 'Test', phone: '9876543210' }, offers: [] },
    '/orders/estimate': quote,
    '/cart/estimate': { revision: 'test', lines: [quote] },
    '/promotions': [],
    '/admin/analytics': {
        kpi: { orders: 0 },
        previous: { orders: 0 },
        trend: {},
        items: [],
        promos: [],
        funnel: [],
        searches: [],
        missed: [],
    },
};
let calls = [],
    cold = 0,
    posts = 0;
function api(url) {
    const path = new URL(url).pathname.slice('/api/v1'.length);
    calls.push(path);
    if (path === '/health' && cold > 0) {
        cold--;
        return Response.json({}, { status: 503 });
    }
    if (path === '/reviews') data['/reviews/prompts'].shift();
    if (path === '/cart') {
        posts++;
        return Response.json({ message: 'Simulated outage' }, { status: 503 });
    }
    return Response.json({ success: true, data: data[path] ?? [], pagination: { hasMore: false } });
}
let serve;
const http = createServer(async (req, res) => {
    if (!req.url.startsWith('/api/')) return serve(req, res);
    const reply = api(origin + req.url);
    res.writeHead(reply.status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(await reply.text());
}).listen(0, '127.0.0.1');
await once(http, 'listening');
const origin = 'http://127.0.0.1:' + http.address().port;
serve = createRenderer({ dist, render, shopPages, index, webOrigin: origin, internalApi: origin, requestApi: api });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const errors = [];
let faults = false;
async function open(width, locale) {
    const page = await browser.newPage({
        viewport: { width, height: width === 768 ? 1024 : 844 },
        reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(5000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
        if (msg.type() === 'error' && !(faults && msg.text().includes('503')))
            errors.push(page.url() + ' ' + msg.text());
    });
    await page.route('**/*', (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()));
    await page.addInitScript((lang) => localStorage.setItem('afa-language', lang), locale);
    return page;
}
async function verify(page, path) {
    await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    const result = await page.evaluate(() => {
        const dock = document.querySelector('.dock')?.getBoundingClientRect(),
            chat = document.querySelector('.chat-link')?.getBoundingClientRect();
        return {
            overflow: document.documentElement.scrollWidth - innerWidth,
            locked: document.body.style.overflow === 'hidden',
            overlap: !!(dock?.height && chat?.height && chat.bottom > dock.top),
            busy: !!document.querySelector('dialog[open],.animate-spin,[aria-busy=true]'),
        };
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(
        result,
        { overflow: 0, locked: false, overlap: false, busy: false },
        path + JSON.stringify(result),
    );
}
async function go(page, path, selector = 'main h1') {
    const res = await page.goto(origin + path);
    assert.equal(res.status(), 200, path);
    await page.locator(selector).first().waitFor();
    await page.waitForTimeout(130);
    await verify(page, path);
}
async function profile(page) {
    await page.locator('.developer h1').waitFor();
    assert.equal(await page.title(), 'Quasim Khan — Full-Stack Engineer');
    assert.equal(await page.locator('header,footer,nav,.chat-link,dialog,img,.shop-shell').count(), 0);
    await verify(page, 'profile');
}
const scroll = (page) => page.evaluate(() => scrollTo(0, document.body.scrollHeight));
try {
    for (const width of [390, 768, 1440])
        for (const locale of ['en', 'hi', 'ur']) {
            const page = await open(width, locale);
            calls = [];
            await go(page, '/developer');
            await profile(page);
            if (process.env.UI_CAPTURES && locale === 'en')
                await page.screenshot({
                    path: process.env.UI_CAPTURES + '/developer-' + width + '.png',
                    fullPage: true,
                });
            assert.deepEqual(calls, []);
            await go(page, '/', '.shop-shell[lang=' + locale + '] h1');
            assert.equal(await page.getAttribute('html', 'dir'), locale === 'ur' ? 'rtl' : 'ltr');
            await page.locator('footer a[href="/developer"]').click();
            await profile(page);
            await go(page, '/catalog', '.card-track');
            await page
                .locator('.card-track')
                .first()
                .press(locale === 'ur' ? 'ArrowLeft' : 'ArrowRight');
            await page.waitForFunction(
                () => document.querySelector('.card-dots')?.children[1].getAttribute('aria-current') === 'true',
            );
            await go(page, '/products/item', '#reviews');
            await page.locator('main s').first().waitFor();
            await page.locator('main details summary').first().waitFor();
            await page.locator('main button.commerce-action').first().dblclick();
            await page.locator('main [role=status][href="/cart"]').click();
            await page.locator('main article details summary').waitFor();
            assert.equal(await page.locator('main article').count(), 1);
            await verify(page, 'cart');
            identity.role = 'admin';
            for (const path of ['/admin/insights', '/admin/promotions', '/admin/reviews'])
                await go(page, path, '.admin-main h1');
            if (width === 390 && locale === 'en') {
                await go(page, '/admin/insights', '.insights h1');
                await page.emulateMedia({ media: 'print' });
                assert.equal(await page.locator('aside').isVisible(), false);
                assert.ok(await page.locator('.insights h1').isVisible());
                await page.emulateMedia({ media: 'screen' });
            }
            identity.role = 'customer';
            console.log(width, locale, 'passed');
            await page.close();
        }
    const page = await open(390, 'en');
    data['/promotions'] = [promo];
    await go(page, '/');
    await page.evaluate(() => scrollTo(0, 20));
    assert.equal(await page.locator('dialog').count(), 0);
    await scroll(page);
    await page.locator('dialog.offer[open]').waitFor();
    assert.ok((await page.locator('[aria-label="Close offer"]').boundingBox()).width >= 44);
    await page.keyboard.press('Escape');
    await verify(page, 'escape');
    await go(page, '/');
    await scroll(page);
    await page.waitForTimeout(200);
    assert.equal(await page.locator('dialog').count(), 0);
    promo.updatedAt = '2';
    await go(page, '/');
    await scroll(page);
    await page.locator('dialog.offer[open] a').click();
    await page.waitForURL(origin + '/catalog');
    await verify(page, 'route change');
    for (const path of ['/developer', '/cart', '/admin/login']) {
        calls = [];
        await go(page, path, path === '/admin/login' ? 'body' : 'main h1');
        assert.ok(!calls.includes('/promotions'));
    }
    promo.updatedAt = '3';
    data['/reviews/prompts'] = [
        { _id: 'c'.repeat(24), productSnapshot: { productId: id, productName: 'First item' } },
        { _id: id, productSnapshot: { productId: id, productName: 'Next item' } },
    ];
    await go(page, '/');
    await scroll(page);
    await page.locator('dialog.offer[open]').waitFor();
    await page.waitForTimeout(3100);
    assert.equal(await page.locator('dialog[open]').count(), 1);
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: 'First item' }).waitFor();
    await page.locator('dialog [aria-label="4 / 5"]').click();
    await page.getByText('Save review').click();
    await page.getByRole('heading', { name: 'Next item' }).waitFor();
    data['/promotions'] = [];
    await page.getByText('Remind me later').click();
    await page.locator('dialog').waitFor({ state: 'detached' });
    assert.ok(calls.includes('/reviews/prompts/' + id));
    await verify(page, 'snooze');
    data['/reviews/prompts'] = [];
    faults = true;
    cold = 1;
    calls = [];
    await go(page, '/');
    await page.getByText(/shop is waking up/).waitFor();
    await page.getByText(/shop is waking up/).waitFor({ state: 'hidden' });
    assert.equal(calls.filter((x) => x === '/health').length, 2);
    await go(page, '/products/item', '#reviews');
    await page.getByText('Buy now').click();
    await page.fill('input[name=phone]', '9876543210');
    const submit = page.getByText('Place order', { exact: true });
    await submit.evaluate((button) => {
        button.click();
        button.click();
    });
    await page.locator('main [role=alert]').waitFor();
    await page.waitForTimeout(1200);
    assert.equal(posts, 1);
    assert.ok(await submit.isEnabled());
    data['/orders/submission'] = { id };
    await submit.click();
    await page.waitForURL(origin + '/account/orders');
    assert.equal(posts, 1, 'retry recovers a prior checkout without another POST');
    assert.deepEqual(errors, []);
    console.log(
        'Offer threshold, Escape, dismissal, revision, exclusion, route cleanup, reminder, GET wake and failed POST lock passed',
    );
} finally {
    await browser.close();
    http.close();
}
