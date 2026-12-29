const { createRequire } = require('node:module');
const { join } = require('node:path');
const { existsSync } = require('node:fs');
const { chromium } = createRequire(join(__dirname, '../../client/package.json'))('@playwright/test');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');

module.exports = async function checkMobile({
    url,
    customer,
    admin,
    pdf,
    webp,
    checkout,
    verify,
    webhook,
    provider,
    change,
    request,
    artwork,
    Order,
}) {
    const browser = await chromium.launch({
        executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
    });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (m.type() === 'error') console.log('browser', m.text().slice(0, 180));
    });
    const signIn = async ({ jwt, csrf }) =>
        page.context().addCookies([
            { url, name: 'jwt', value: jwt, httpOnly: true },
            { url, name: 'al-falah.csrf', value: csrf },
        ]);
    const button = (name) => page.getByRole('button', { name, exact: true });
    async function check(name) {
        await page.evaluate(() => document.fonts.ready);
        if (process.env.SCREENSHOT_DIR)
            await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, name + '.png') });
        assert.ok(
            await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
            'Horizontal overflow at ' + name,
        );
        assert.deepEqual(errors, []);
    }
    const staff = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    staff.setDefaultTimeout(5500);
    staff.on('pageerror', (e) => errors.push(e.message));
    await staff.context().addCookies([
        { url, name: 'jwt', value: admin.jwt, httpOnly: true },
        { url, name: 'al-falah.csrf', value: admin.csrf },
    ]);
    const summary = (tab) => tab.locator('section[aria-label="Payment summary"]');
    const status = (tab, value) => summary(tab).getByText(value, { exact: true }).waitFor({ timeout: 4900 });
    const displayedDate = (iso, language) => staff.evaluate(([date, locale]) =>
        new Date(date).toLocaleString(locale + '-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }),
    [iso, language]);
    async function finish(name) {
        const id = page.url().split('/').at(-1);
        const job = await Order.findById(id);
        assert.ok(job);
        await staff.goto(url + '/admin/orders?q=' + encodeURIComponent(job.orderNumber));
        await Promise.all([status(page, 'Unpaid'), status(staff, 'Unpaid')]);
        const pay = async (purpose) => {
            const sale = await checkout(id, purpose),
                ref = 'pay_' + randomUUID().replaceAll('-', '');
            provider.payments.fetch = async (pid) => ({
                id: pid,
                order_id: sale.orderId,
                amount: sale.amount,
                currency: 'INR',
                status: 'captured',
                captured: true,
            });
            await Promise.all([
                verify(sale, ref),
                webhook(sale.orderId, ref, 'payment.captured', undefined, sale.amount),
            ]);
        };
        await pay('advance');
        await Promise.all([status(page, 'Advance Paid'), status(staff, 'Advance Paid')]);
        await change(id, 'DESIGNING');
        const proof = await request('admin/orders/' + id + '/proofs', artwork('proof'), admin, 201);
        await request(
            'orders/' + id + '/proofs/' + proof.id + '/decision',
            { decision: 'approved' },
            customer,
            200,
            'PATCH',
        );
        for (const next of ['PRINTING', 'QUALITY_CHECK', 'READY_FOR_PICKUP']) await change(id, next);
        if (name === 'banner') await staff.context().setOffline(true);
        await request(
            'admin/orders/' + id + '/payments/offline',
            { amountPaise: 100, method: 'cash' },
            admin,
            [200, 201],
            'POST',
            { 'Idempotency-Key': randomUUID() },
        );
        await status(page, 'Partially Paid');
        if (name === 'banner') await staff.context().setOffline(false);
        await status(staff, 'Partially Paid');
        if (name === 'banner') {
            const current = await Order.findById(id).lean();
            const { Payment } = Order.db.models;
            const payments = await Payment.find({ orderId: id }).lean();
            const records = Array.from({ length: 24 }, () => ({
                ...current,
                _id: new Order.base.Types.ObjectId(),
                createdAt: new Date(),
                orderNumber: 'TEST-' + randomUUID().slice(0, 9),
                idempotencyKey: randomUUID(),
                trackingToken: randomUUID(),
            }));
            const ids = records.map((r) => r._id);
            try {
                await Order.collection.insertMany(records);
                await Payment.collection.insertMany(
                    records.flatMap((r) =>
                        payments.map((p) => ({
                            ...p,
                            _id: new Order.base.Types.ObjectId(),
                            orderId: r._id,
                            idempotencyKey: randomUUID(),
                            razorpayOrderId: randomUUID(),
                            razorpayPaymentId: randomUUID(),
                            razorpayEventId: randomUUID(),
                        })),
                    ),
                );
                await staff.goto(url + '/admin/orders?q=9876543210&payment=Partially+Paid');
                await staff.getByRole('button', { name: 'Next', exact: true }).click();
                await staff.locator('article').filter({ hasText: job.orderNumber }).waitFor();
                assert.ok(await staff.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            } finally {
                await Payment.deleteMany({ orderId: { $in: ids } });
                await Order.deleteMany({ _id: { $in: ids } });
            }
            await staff.route('**/api/v1/admin/orders?*', async (route) => {
                const response = await route.fetch();
                const result = await response.json();
                for (const order of result.data) order.recordSnapshot.customer.phone = '';
                await route.fulfill({ response, json: result });
            });
            await staff.goto(url + '/admin/orders?q=' + encodeURIComponent(job.orderNumber));
            await staff.getByText('Contact, dates and records').click();
            await staff.getByText('No valid phone number').waitFor();
            assert.equal(await staff.locator('a[href^="tel:"],a[href^="https://wa.me/"]').count(), 0);
            await staff.unroute('**/api/v1/admin/orders?*');
        }
        await staff.goto(url + '/admin/orders?q=9876543210&payment=Partially+Paid');
        await status(staff, 'Partially Paid');
        const article = staff.locator('article').filter({ hasText: job.orderNumber });
        await article.getByText('Contact, dates and records').click();
        assert.equal(await article.locator('a[href^="https://wa.me/"]').count(), 0);
        await article.getByLabel('Confirm recipient for').check();
        assert.equal(await article.getByText('Call', { exact: true }).getAttribute('href'), 'tel:+919876543210');
        for (const [lang, greeting, ready] of [
            ['ur', 'السلام', 'وصولی کے لیے تیار'],
            ['hi', 'नमस्ते', 'ले जाने के लिए तैयार'],
            ['en', 'Salaam', 'Ready for pickup'],
        ]) {
            await article.getByLabel('Message language').selectOption(lang);
            const href = new URL(await article.getByText('WhatsApp', { exact: true }).getAttribute('href'));
            assert.equal(href.origin, 'https://wa.me');
            for (const bit of [
                greeting,
                job.orderNumber,
                '/track/' + job.trackingToken,
                await displayedDate(job.estimatedReadyDate, lang),
                '₹',
                ready,
            ])
                assert.ok(href.searchParams.get('text').includes(bit), String(bit));
        }
        await staff.evaluate(() =>
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }),
        );
        await article.getByText('Copy tracking link').click();
        await article.getByText(url + '/track/' + job.trackingToken, { exact: true }).waitFor();
        assert.ok(
            await staff.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
            'admin payment overflow',
        );
        await staff.goto(url + '/admin/orders?q=' + encodeURIComponent(job.orderNumber));
        await status(staff, 'Partially Paid');
        await pay('balance');
        await Promise.all([status(page, 'Fully Paid'), status(staff, 'Fully Paid')]);
        await request('admin/orders/' + id + '/complete', { collectionConfirmed: true }, admin);
        await page.goto(url + '/track/' + job.trackingToken);
        await status(page, 'Fully Paid');
        for (const tab of [staff, page]) {
            const block = summary(tab);
            assert.equal(await block.locator('dd').last().innerText(), '₹0.00');
            assert.ok((await block.innerText()).includes(await displayedDate(job.estimatedReadyDate, 'en')));
            await block.getByText('Transaction History (3)').click();
        }
        assert.deepEqual(
            await summary(page).locator('dd').allTextContents(),
            await summary(staff).locator('dd').allTextContents(),
        );
        assert.equal(await page.getByText('Pay advance securely').count(), 0);
        const file = await page.request.get(
            await summary(page)
                .getByText('Download PDF')
                .getAttribute('href')
                .then((h) => new URL(h, url).href),
        );
        assert.equal((await file.body()).subarray(0, 4).toString(), '%PDF');
        const csv = await staff.request.get(
            url + '/api/v1/records/export?format=csv&payment=Fully+Paid&state=COMPLETED',
        );
        assert.ok((await csv.text()).includes(job.orderNumber));
        if (name === 'banner') {
            await staff.getByRole('button', {name:'Job sheet'}).first().click();
            const sheet = staff.locator('#print-job-sheet');
            await sheet.waitFor();
            assert.match(await sheet.innerText(), /Remaining: ₹0.00/);
            await staff.emulateMedia({ media: 'print' });
            assert.equal(await staff.locator('#root').isVisible(), false);
            assert.equal(await sheet.isVisible(), true);
            const sheetPdf = await staff.pdf({format:'A4'});
            assert.ok(sheetPdf.length > 10000);
            if (process.env.SCREENSHOT_DIR) {
                const {writeFileSync} = require('node:fs');
                writeFileSync(join(process.env.SCREENSHOT_DIR,'job.pdf'),sheetPdf);
                writeFileSync(join(process.env.SCREENSHOT_DIR,'receipt.pdf'),await file.body());
            }
            const { PDFDocument } = require('pdf-lib');
            assert.equal((await PDFDocument.load(sheetPdf)).getPageCount(), 1);
            // This file-only order normally has no wording. Simulate a long brief in the same layout.
            await sheet.locator('.job-content .job-checks').evaluate((checks) => {
                const section = document.createElement('section');
                section.innerHTML = '<h3>Print instructions</h3><dl class="grid sm:grid-cols-2"><div><dd></dd></div></dl>';
                section.querySelector('dd').textContent = 'Long print instructions for multiple panels. '.repeat(400);
                checks.before(section);
            });
            const longSheet = await staff.pdf({ format: 'A4' });
            assert.ok((await PDFDocument.load(longSheet)).getPageCount() > 1);
            await staff.emulateMedia({ media: 'screen' });
            await staff.keyboard.press('Escape');
            await sheet.waitFor({state:'hidden'});
        }
        await check(name + '-paid');
    }
    try {
        const oldOffers = await fetch(url + '/offers', { redirect:'manual' });
        assert.equal(oldOffers.status,308);
        assert.equal(oldOffers.headers.get('location'),'/catalog');
        for(const route of ['about','privacy','terms','shipping','refunds']) {
            const html = await (await fetch(url + '/' + route)).text();
            assert.match(html, /<h1[^>]*>/);
            assert.doesNotMatch(html, /href="\/offers"/);
        }
        await page.goto(url + '/products/flex-banner?intent=custom');
        await page.getByLabel('Enter custom dimensions').check();
        await page.getByLabel('Width', { exact: true }).fill('4');
        await page.getByLabel('Height', { exact: true }).fill('2');
        await button('Choose design').click();
        // Exercise the current single-use return draft without contacting Google.
        await page.route('**/api/v1/auth/google?*', async route => {
            const destination = new URL(route.request().url()).searchParams.get('returnTo');
            const target = new URL(destination, url);
            assert.equal(target.origin, url);
            assert.equal(target.pathname, '/enquiry');
            assert.match(target.searchParams.get('resume'), /^[a-f0-9]{32}$/);
            await signIn(customer);
            target.searchParams.set('auth', 'signed-in');
            await route.fulfill({ status: 302, headers: { location: target.href } });
        }, { times: 1 });
        await button('Continue with Google').click();
        await button('Upload artwork').waitFor();
        assert.equal(await button('Upload artwork').getAttribute('aria-pressed'), 'true');
        await page
            .locator('input[type=file]')
            .setInputFiles({ name: 'banner.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
        await page.getByText('View in New Tab').waitFor();
        const local = await page.getByText('View in New Tab').getAttribute('href');
        await page
            .locator('input[type=file]')
            .setInputFiles({ name: 'empty.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) });
        await page.getByText('Select up to five non-empty', { exact: false }).waitFor();
        assert.ok(!(await page.locator('body').innerText()).includes('banner.pdf'));
        assert.equal(await page.getByText('View in New Tab').count(), 0);
        await button('Continue').click();
        await page.getByText('Choose your artwork first.').waitFor();
        await page
            .locator('input[type=file]')
            .setInputFiles({ name: 'banner.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
        await page.waitForFunction(async (link) => {
            try {
                await fetch(link);
                return false;
            } catch {
                return true;
            }
        }, local);
        await button('Continue').click();
        await page.getByLabel('Full name').fill('Test Print');
        await page.getByLabel('WhatsApp or phone').fill('9876543210');
        await button('Review order').click();
        assert.doesNotMatch(
            await page.evaluate(() => JSON.stringify(sessionStorage)),
            /Test Print|banner.pdf|9876543210/,
        );
        await check('banner-review');
        await button('Place order').click();
        await page.getByText('Pay advance securely').waitFor();
        assert.match(await summary(page).innerText(), /4 × 2 ft/);
        assert.equal(await page.locator('img[src*=".pdf"]').count(), 0);
        await page.route('**/attachments/0/url?*', (route) =>
            route.fulfill({ status: 404, json: { message: 'File missing' } }),
        );
        await page.getByRole('button', { name: 'View in New Tab' }).first().click();
        await page.getByText('File unavailable.', { exact: false }).waitFor();
        await page.unroute('**/attachments/0/url?*');
        await page
            .context()
            .route('https://files.invalid/**', (route) =>
                route.fulfill({ contentType: 'text/plain', body: 'New signed link' }),
            );
        await page.route('**/attachments/0/url?*', (route) =>
            route.fulfill({ json: { data: { url: 'https://files.invalid/reissued' } } }),
        );
        const opened = page.waitForEvent('popup');
        await page.getByRole('button', { name: 'View in New Tab' }).first().click();
        const proofView = await opened;
        await proofView.getByText('New signed link').waitFor();
        await proofView.close();
        await page.unroute('**/attachments/0/url?*');
        await finish('banner');
        for (const [slug, label] of [
            ['rubber-stamp', 'Stamp wording'],
            ['wall-poster', 'Complete text'],
        ]) {
            await page.goto(url + '/products/' + slug);
            await button('Choose design').click();
            await page.getByText(label, { exact: false }).first().waitFor();
            assert.equal(await page.locator('#groomName,#posterSize').count(), 0);
            assert.doesNotMatch(await page.locator('body').innerText(), /GSM|Groom|Bride/);
        }
        await page.goto(url + '/products/template-only');
        await page.getByText('Choose another print').waitFor();
        assert.ok(await button('Choose design').isDisabled());
        for (const path of ['/', '/catalog?q=Letterhead', '/products/letterhead']) {
            const response = await fetch(url + path);
            const html = await response.text();
            assert.equal(response.status, 200);
            assert.match(html, /<h1[^>]*>/);
            assert.match(html, /Letterhead/);
            for (const [, asset] of html.matchAll(/(?:href|src)="(\/assets\/[^"]+\.(?:css|js|webp))"/g)) {
                const file = await fetch(url + asset);
                assert.equal(file.status, 200);
                assert.doesNotMatch(file.headers.get('content-type'), /html|octet-stream/);
            }
        }
        const redirect = await fetch(url + '/products/purple-shadi-card?quantity=100', { redirect: 'manual' });
        assert.equal(redirect.headers.get('location'), '/products/purple-card?quantity=100');
        for (const own of [true, false]) {
            await page.setViewportSize(own ? { width: 390, height: 844 } : { width: 1440, height: 960 });
            await page.goto(url + '/products/' + (own ? 'purple-card' : 'purple-shadi-card'));
            await button('Choose design').click();
            await button('Upload artwork').click();
            if (own) {
                const sharp = require('sharp');
                const chooser = page.locator('input[type=file]');
                await chooser.setInputFiles([
                    { name: 'one.jpg', mimeType: 'image/jpeg', buffer: await sharp(webp).jpeg().toBuffer() },
                    { name: 'two.png', mimeType: 'image/png', buffer: await sharp(webp).png().toBuffer() },
                    { name: 'three.webp', mimeType: 'image/webp', buffer: webp },
                ]);
                await page.waitForFunction(
                    () =>
                        Array.from(document.querySelectorAll('img[alt="Artwork preview"]')).filter(
                            (i) => i.naturalWidth,
                        ).length === 3,
                );
                await chooser.setInputFiles({
                    name: 'broken.png',
                    mimeType: 'image/png',
                    buffer: Buffer.from('missing'),
                });
                await page.getByText('Preview unavailable.', { exact: false }).waitFor();
            }
            await page
                .locator('input[type=file]')
                .setInputFiles({ name: 'ready.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
            if (!own) {
                await button('Design for me').click();
                await button('Upload artwork').click();
                assert.equal(await page.getByText('ready.pdf').count(), 0);
                await button('Design for me').click();
                for (const [id, value] of Object.entries({
                    groomName: 'علی',
                    groomFather: 'Abdul',
                    brideFather: 'हसन',
                    eventDate: '2030-02-18',
                    eventTime: '18:00',
                    venue: 'Town Hall',
                }))
                    await page.locator('#' + id).fill(value);
            }
            await button('Continue').click();
            await page.getByLabel('Full name').fill('Test Print');
            await page.getByLabel('WhatsApp or phone').fill('9876543210');
            await button('Review order').click();
            await check(own ? 'purple-upload' : 'purple-studio');
            await button('Place order').click();
            await page.getByText('Pay advance securely').waitFor();
            await finish(own ? 'purple-upload' : 'purple-studio');
        }
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(url);
        await page.locator('.studio-hero').waitFor();
        await check('home');
        assert.equal(await page.locator('.studio-team').count(), 0);
        assert.equal(await page.locator('.hero-actions .primary').getAttribute('href'), '/catalog');
        assert.equal(await page.locator('.hero-actions .secondary').getAttribute('href'), '/catalog?intent=custom');
        await page.locator('.hero-photo img').evaluate((image) => image.decode());
        await page.setViewportSize({ width: 320, height: 740 });
        await check('compact-home');
        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByLabel('Language', { exact: true }).selectOption('hi');
        await page.locator('.studio[lang=hi]').waitFor();
        await check('hindi');
        await page.getByLabel('भाषा', { exact: true }).selectOption('ur');
        await page.locator('.studio[dir=rtl]').waitFor();
        await check('urdu');
        await page.getByLabel('زبان', { exact: true }).selectOption('en');
        await page.locator('.studio-search input').fill('Letterhead');
        await page.locator('.studio-search input').press('Enter');
        await page.locator('a[href^="/products/letterhead"]').first().waitFor();
        await check('catalog');
        await page.locator('a[href^="/products/letterhead"]').first().click();
        await page.getByLabel('Paper (GSM)').selectOption('120');
        await check('configure');
        assert.equal(await button('100').count(), 0, 'Do not suggest more than remaining stock');
        await page.getByLabel('Quantity', {exact:true}).fill('101');
        await page.getByText('Choose a smaller quantity', {exact:false}).waitFor();
        assert.ok(await button('Choose design').isDisabled());
        await button('10').click();
        await button('Apply FREE100').click();
        await page.getByText('Applied FREE100.', { exact:false }).waitFor();
        await button('Remove FREE100').click();
        await page.getByLabel('Offer code (optional)').fill('EXPIRED');
        await button('Apply code').click();
        await page.getByText('Coupon is invalid', {exact:false}).waitFor();
        assert.equal(await button('Choose design').isDisabled(),true);
        await button('Clear').click();
        await button('Choose design').click();
        await button('Upload artwork').click();
        await page
            .locator('input[type=file]')
            .setInputFiles({ name: 'print.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
        await button('Continue').click();
        await page.getByLabel('Full name').fill('Test Print');
        await page.getByLabel('WhatsApp or phone').fill('9876543210');
        await button('Review order').click();
        await button('Apply FREE100').click();
        await page.getByText('Applied FREE100.',{exact:false}).waitFor();
        assert.match(await page.locator('.checkout-action').innerText(), /₹0.00/);
        await check('review');
        await button('Remove FREE100').click();
        await button('Place order').click();
        await page.getByText('Pay advance securely').waitFor();
        await check('order');
        await signIn(admin);
        await page.goto(url + '/admin');
        await page.getByText('Work queues').waitFor();
        await check('admin');
        await page
            .getByRole('link', { name: /Awaiting advance/ })
            .first()
            .click();
        await button('Job sheet').first().waitFor();
        await check('queue');
        await button('Cancel order').first().click();
        await page.getByRole('dialog').waitFor();
        await check('sheet');
        await page.goto(url + '/admin/catalog');
        await page.getByLabel('Search products').fill('Letterhead');
        await page.getByRole('link',{name:'Print setup',exact:true}).waitFor();
        await check('admin-catalog');
        await page.getByRole('link',{name:'Print setup',exact:true}).click();
        await page.getByLabel('Choose a product').waitFor();
        assert.equal(await button('Edit print options').count(),1);
        assert.match(await page.locator('.admin-catalog').innerText(), /Letterhead/);
        await check('print-options');
        await page.locator('summary').filter({hasText:'Photos, sizes, prices and questions'}).click();
        await page.locator('summary').filter({hasText:'Sizes, materials & prices'}).click();
        await button('+ Add size or material').click();
        const price = page.getByLabel('₹ each', {exact:true});
        assert.equal(await price.inputValue(), '');
        await page.getByLabel('Paper weight (GSM, optional)').fill('120');
        await page.getByLabel('Stock name (default if untracked)').fill('ivory');
        await price.fill('10.50');
        await check('size-and-prices');
        await button('Save product options').click();
        await page.getByText('Product options saved.').waitFor();
        const updated = await request('catalog/products/letterhead');
        assert.equal(updated.printVariants[0].gsm, 120);
        assert.equal(updated.printVariants[0].tiers[0].unitPricePaise, 1050);
        await button('Stock').click();
        await page.getByText('Stock levels').waitFor();
        await check('stock');
        await button('Templates').click();
        await page.getByText('Design templates').waitFor();
        await check('templates');
        await page.goto(url + '/admin/catalog?tab=print');
        await button('Edit print options').first().click();
        await page.getByLabel('Paper weights (GSM)').waitFor();
        await check('inventory');
        await page.route('https://assets.invalid/al-falah-art/catalog/*.webp', (route) =>
            route.fulfill({ body: webp, contentType: 'image/webp' }),
        );
        await page.goto(url + '/admin/settings');
        await page.locator('summary').filter({hasText:'Shop details & About us'}).waitFor();
        await check('settings');
        await page.locator('summary').filter({hasText:'Shop details & About us'}).click();
        await page.getByLabel('Owner name', { exact: true }).fill('Test Studio Owner');
        await page.getByLabel('Years of printing experience').fill('17');
        await page.getByLabel('Editor name').fill('Test Editor');
        await page.getByLabel('About the studio').fill('Fixture studio information');
        await page.locator('summary').filter({hasText:'Policies & customer rights'}).click();
        await page.locator('textarea').filter({visible:true}).last().fill('Studio refund policy for a custom print.');
        await page.locator('summary').filter({hasText:'Policies & customer rights'}).click();
        await page.getByLabel('Manager name', { exact: true }).fill('Test Studio Manager');
        await page
            .getByLabel('Studio portrait', { exact: false })
            .first()
            .setInputFiles({ name: 'portrait.webp', mimeType: 'image/webp', buffer: webp });
        await page.getByText('Image ready.', { exact: false }).waitFor();
        await check('portrait-preview');
        await button('Save website settings').click();
        await page.getByText('Changes saved.', { exact: true }).waitFor();
        await button('Dismiss message').click();
        await page.locator('summary').filter({hasText:'Checkout coupons'}).click();
        await page.getByPlaceholder('EID15').fill('shop15');
        await page.getByLabel('Percent', {exact: true}).fill('15');
        await page.getByLabel('Total uses (optional)').fill('10');
        await page.getByLabel('Maximum saving (₹, optional)').fill('50');
        await button('Create coupon').click();
        await page.getByText('15% off up to ₹50', {exact:false}).waitFor();
        await check('admin-coupons');
        const content = await (await page.request.get(url + '/api/v1/catalog/offers')).json();
        const coupon = content.data.offers.find(item => item.code === 'SHOP15');
        assert.equal(coupon.discountPercent, 15);
        assert.equal(coupon.maximumDiscountPaise, 5000);
        await page.goto(url + '/about');
        await page.getByText('Fixture studio information').waitFor();
        await page.getByText('Test Editor').waitFor();
        await check('about');
        await page.goto(url + '/refunds');
        await page.getByText('Studio refund policy for a custom print.').waitFor();
        await check('refunds');
        await page.goto(url);
        await page.locator('.studio-team').scrollIntoViewIfNeeded();
        await page.getByText('Test Studio Owner', { exact: true }).waitFor();
        await page.getByText('Test Studio Manager', { exact: true }).waitFor();
        assert.match(await page.locator('.studio-experience').innerText(), /17/);
        const photo = page.locator('.studio-team figure img');
        await photo.evaluate((image) => image.decode());
        assert.equal(await photo.evaluate((image) => getComputedStyle(image).objectFit), 'contain');
        await check('studio-team');
        await page.setViewportSize({ width: 1440, height: 950 });
        await page.goto(url);
        await page.locator('.studio-hero').waitFor();
        await check('desktop');
        console.log('Production SSR, assets, mobile checkout and admin checks passed');
    } catch (error) {
        console.log(
            'browser errors',
            errors,
            await page
                .locator('body')
                .innerText()
                .then((t) => t.slice(-700)),
        );
        throw error;
    } finally {
        await browser.close();
    }
};
