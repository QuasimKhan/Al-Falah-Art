// Run after both production builds. All data is confined to a temporary loopback replica set.
const { spawn, execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Readable } = require('node:stream');
const { once, EventEmitter } = require('node:events');
const { createServer } = require('node:http');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const children = [];
const dbPath = mkdtempSync(join(tmpdir(), 'print-test-'));
async function port() {
    const server = createServer().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const number = server.address().port;
    server.close();
    return number;
}
async function run() {
    const dbPort = process.env.TEST_MONGO_PORT ? Number(process.env.TEST_MONGO_PORT) : await port();
    const host = '127.0.0.1:' + dbPort;
    if (!process.env.TEST_MONGO_PORT) {
        children.push(
            spawn(
                'mongod',
                [
                    '--dbpath',
                    dbPath,
                    '--port',
                    String(dbPort),
                    '--bind_ip',
                    '127.0.0.1',
                    '--replSet',
                    'printTest',
                    '--logpath',
                    join(dbPath, 'db.log'),
                ],
                { stdio: 'inherit' },
            ),
        );
    }
    const db = 'print_test_' + randomUUID().replaceAll('-', '');
    const uri = 'mongodb://' + host + '/' + db + '?directConnection=true';
    const connection = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
    await connection.connect();
    try {
        await connection
            .db('admin')
            .command({ replSetInitiate: { _id: 'printTest', members: [{ _id: 0, host }] } });
    } catch (e) {
        if (e.code !== 23) throw e;
    }
    for (let i = 0; i < 100; i++) {
        if ((await connection.db('admin').command({ hello: 1 })).isWritablePrimary) break;
        await wait(150);
    }
    await connection.close();
    const staff = 'staff@example.org';
    const secret = randomUUID();
    Object.assign(process.env, {
        ENV_FILE: '/dev/null',
        NODE_ENV: 'test',
        MONGO_URI: uri,
        JWT_SECRET: secret,
        CSRF_SECRET: secret,
        ADMIN_EMAIL_ALLOWLIST: staff,
        RAZORPAY_KEY_ID: 'fixture',
        RAZORPAY_KEY_SECRET: 'fixture',
        RAZORPAY_WEBHOOK_SECRET: secret,
        CLOUDINARY_API_KEY: 'test',
        CLOUDINARY_API_SECRET: 'test',
        CLOUDINARY_CLOUD_NAME: 'test',
    });
    const { app } = require('../dist/server');
    const { signAppToken, createCsrfToken } = require('../dist/auth/authService');

    await mongoose.connect(uri, { maxPoolSize: 5 });
    const { User, Order, InventoryItem, Product, Category, SiteSettings } = mongoose.models;
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const buyer = await User.create({
        email: 'buyer@example.test',
        emailVerified: true,
        name: 'Test',
        googleSubject: randomUUID(),
    });
    const admin = await User.create({
        email: staff,
        emailVerified: true,
        name: 'Staff',
        role: 'admin',
        googleSubject: randomUUID(),
    });
    const call = async (
        path,
        body,
        who = buyer,
        method = body ? 'POST' : 'GET',
        key = randomUUID(),
        expected = 200,
    ) => {
        const id = String(who._id),
            csrf = createCsrfToken(id, secret);
        const response = await fetch(origin + '/api/v1/' + path, {
            method,
            headers: {
                'content-type': 'application/json',
                cookie: 'jwt=' + signAppToken(id, who.role, secret) + '; al-falah.csrf=' + csrf,
                'x-csrf-token': csrf,
                'idempotency-key': key,
            },
            body: JSON.stringify(body),
        });
        const data = await response.json();
        assert.equal(response.status, expected, path + ' ' + JSON.stringify(data).slice(0, 220));
        return data.data;
    };
    const category = await Category.create({
        name: 'Test category',
        slug: 'test-category',
        designSourcePolicy: 'studio_or_customer_artwork',
    });
    const create = (name, fulfillmentType) =>
        Product.create({
            categoryId: category._id,
            name,
            fulfillmentType,
            pricingSlabs: [{ minQty: 1, unitPricePaise: 10000 }],
            compareAtPaise: 12000,
        });
    const ready = await create('Ready item', 'READY_TO_SHIP'),
        print = await create('Print item', 'PRINT_CUSTOM');
    await InventoryItem.create({ productId: ready._id, variantKey: 'default', onHandQuantity: 3 });
    const settings = await SiteSettings.create({ key: 'global', autoPublishVerified: true });
    const { defaults } = require('../dist/services/fees');
    const saved = await call(
        'admin/site-settings',
        { expectedVersion: settings.__v, feeConfig: { ...defaults, enabled: true, feeMode: 'ADDITIVE_PERCENT' } },
        admin,
        'PUT',
    );
    assert.equal(saved.feeConfig.percentBps, 200);
    const a = {
        productId: String(ready._id),
        quantity: 1,
        fulfillmentMode: 'pickup',
        stockVariant: 'default',
        phone: '9000000000',
        contactName: 'Test',
    };
    const b = {
        ...a,
        productId: String(print._id),
        designSelection: { source: 'studio_request' },
        formSchemaVersion: 1,
        customizationData: { designBrief: 'Test custom brief' },
    };
    for (const items of [[a], [b], [a, b]]) {
        const { revision, lines } = await call('cart/estimate', { items });
        assert.equal(lines[0].compareAtPaise, 12000);
        assert.equal(lines[0].feeBreakdownSnapshot.platformFeeTotalPaise, 236);
        const key = randomUUID();
        const orders = await call('cart', { items, revision }, buyer, 'POST', key, 201);
        assert.equal(orders.length, items.length);
        assert.equal((await call('cart', { items, revision }, buyer, 'POST', key)).length, items.length);
        assert.equal(
            await Order.countDocuments({ checkoutId: (await Order.findById(orders[0].id)).checkoutId }),
            items.length,
        );
    }
    const race = [a, a],
        { revision } = await call('cart/estimate', { items: race });
    await call('cart', { items: race, revision }, buyer, 'POST', randomUUID(), 409);
    assert.equal(await Order.countDocuments(), 4);
    assert.equal((await InventoryItem.findOne()).reservedQuantity, 2);
    console.log('Independent and mixed cart replay and rollback passed');
    const text = { en: 'Seasonal', hi: 'छूट', ur: 'رعایت' };
    const rule = {
        title: text,
        subtitle: text,
        badge: text,
        cta: text,
        active: true,
        priority: 1,
        startsAt: new Date(Date.now() - 60000).toISOString(),
        endsAt: new Date(Date.now() + 60000).toISOString(),
        kind: 'product',
        products: [b.productId],
        category: '',
        minimum: 1,
        mode: 'percent',
        value: 10,
        cap: null,
        globalLimit: 1,
        userLimit: 1,
        allowStackWithOfferPrice: true,
        allowStackWithCoupon: false,
        layout: 'floating-bottom-card',
        frequency: 'day',
        theme: 'wine',
        audience: 'all',
        device: 'both',
        route: 'both',
        threshold: 25,
        target: '/catalog',
        imageUrl: '',
        mobileImage: '',
    };
    const preview = await call('admin/promotions/preview', rule, admin);
    assert.equal(preview.before - preview.after, 1000);
    await call('admin/promotions', { rule }, admin);
    const promo = await call('cart/estimate', { items: [b] });
    assert.equal(promo.lines[0].discountPaise, 1000);
    const raceResult = await Promise.allSettled(
        [1, 2].map(() => call('cart', { items: [b], revision: promo.revision }, buyer, 'POST', randomUUID(), 201)),
    );
    assert.equal(raceResult.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal((await mongoose.models.Promotion.findOne()).uses, 1);
    assert.equal((await call('promotions', undefined)).length, 0);
    const campaign = await mongoose.models.Promotion.findOne();
    await call(
        'admin/promotions',
        { id: String(campaign._id), version: campaign.__v, rule: { ...rule, globalLimit: null } },
        admin,
    );
    assert.equal((await call('promotions', undefined)).length, 0);
    assert.equal((await call('promotions', undefined, admin)).length, 1);
    assert.equal((await call('cart/estimate', { items: [b] })).lines[0].discountPaise, 0);
    console.log('Concurrent promotion limit and per-buyer availability passed');
    const delivered = await Order.findOneAndUpdate(
        { userId: buyer._id },
        { $set: { state: 'COMPLETED' } },
        { returnDocument: 'after' },
    );
    await call('reviews/prompts/' + delivered._id, { dismiss: true });
    assert.ok((await Order.findById(delivered._id)).reviewPromptDismissedAt);
    const item = { orderId: String(delivered._id), rating: 5, body: 'Test only' };
    await call('reviews', { ...item, body: '<script>' }, buyer, 'POST', randomUUID(), 400);
    await call('reviews', item, admin, 'POST', randomUUID(), 409);
    await call('reviews/prompts/' + item.orderId, { dismiss: false });
    assert.ok((await Order.findById(item.orderId)).reviewSnoozeUntil > Date.now());
    const review = await call('reviews', item, buyer, 'POST', randomUUID(), 201);
    await call('reviews', item, buyer, 'POST', randomUUID(), 409);
    const rating = async () => await Product.findById(delivered.productSnapshot.productId);
    assert.equal((await rating()).ratingAvg, 5);
    await call('reviews/' + review.id, { rating: 4, body: 'Updated' }, buyer, 'PATCH');
    assert.equal((await rating()).ratingDistribution[4], 1);
    await call('admin/reviews/' + review.id, { status: 'HIDDEN', featured: false, version: 1 }, admin, 'PATCH');
    assert.equal((await rating()).ratingCount, 0);
    await call('reviews/' + review.id, undefined, buyer, 'DELETE');
    assert.equal((await rating()).ratingCount, 0);
    console.log('Review authorization, snooze, duplicate, edit, hide and soft deletion passed');
    const { installment } = require('../dist/services/fees');
    const amount = delivered.priceSnapshot.advancePaise;
    const receipt = {
        userId: buyer._id,
        orderId: delivered._id,
        customerId: delivered.customerId,
        amountPaise: amount,
        provider: 'razorpay',
        currency: 'INR',
        status: 'verified',
        purpose: 'advance',
        verifiedAt: new Date(),
        razorpayOrderId: 'order_' + randomUUID(),
        razorpayPaymentId: 'pay_' + randomUUID(),
        feeBreakdownSnapshot: installment(delivered.feeBreakdownSnapshot, true, amount),
    };
    await mongoose.models.Payment.create(receipt);
    const events = {
        sessionId: randomUUID(),
        events: [
            { name: 'page_view' },
            { name: 'payment_succeeded' },
            { name: 'product_view', productId: a.productId },
            { name: 'search_query', term: 'cards', resultCount: 0 },
        ],
    };
    await call('events/batch', events, buyer, 'POST', randomUUID(), 202);
    await call('events/batch', { ...events, email: 'private' }, buyer, 'POST', randomUUID(), 400);
    const report = await call('admin/analytics', undefined, admin);
    assert.equal(report.kpi.orders, 4);
    assert.equal(report.kpi.sessionConversionPercent, 100);
    assert.equal(report.kpi.grossPaise, amount);
    assert.equal(report.kpi.recoveredPaise, receipt.feeBreakdownSnapshot.platformFeeTotalPaise);
    assert.equal(report.kpi.netPaise, amount - report.kpi.gatewayEstimatePaise);
    assert.equal(report.missed[0].term, 'cards');
    assert.equal((await call('admin/users?segment=all', undefined, admin)).length, 2);
    assert.equal((await call('admin/users/' + buyer._id, undefined, admin)).events.length, 4);
    // A no-cost item must never be packed against an unpaid sibling.
    await call('admin/promotions', { rule: { ...rule, kind: 'buy-get', priority: 2,
        products: [b.productId, a.productId], globalLimit: null, userLimit: null } }, admin);
    const giftItems = [b, a];
    const giftQuote = await call('cart/estimate', { items: giftItems });
    assert.equal(giftQuote.lines[1].totalPaise, 0);
    assert.deepEqual(giftQuote.lines.map(l => l.promotionGroupSize), [2, 2]);
    const [qualifier, gift] = await call('cart', { items: giftItems, revision: giftQuote.revision },
        buyer, 'POST', randomUUID(), 201);
    const pack = 'admin/orders/' + gift.id + '/state';
    await call(pack, { toState: 'READY_FOR_PICKUP' }, admin, 'PATCH', randomUUID(), 409);
    assert.equal((await Order.findById(gift.id)).state, 'CONFIRMED');
    assert.equal((await InventoryItem.findOne()).reservedQuantity, 3);
    // Backdate the isolated fixture through the collection. App deadlines are immutable.
    await Order.collection.updateOne({ _id: new mongoose.Types.ObjectId(qualifier.id) }, { $set: { advanceExpiresAt: new Date(Date.now() - 1000) } });
    await require('../dist/services/stockReservations').releaseExpiredStockReservations();
    assert.equal((await Order.findById(gift.id)).state, 'CANCELLED');
    assert.equal((await InventoryItem.findOne()).reservedQuantity, 2);
    const [paidItem, secondGift] = await call('cart', { items: giftItems, revision: giftQuote.revision },
        buyer, 'POST', randomUUID(), 201);
    const qualified = await Order.findById(paidItem.id);
    const advance = qualified.priceSnapshot.advancePaise;
    await mongoose.models.Payment.create({ ...receipt, orderId: qualified._id, amountPaise: advance,
        razorpayOrderId: 'order_' + randomUUID(), razorpayPaymentId: 'pay_' + randomUUID(),
        feeBreakdownSnapshot: installment(qualified.feeBreakdownSnapshot, true, advance) });
    await Order.updateOne({ _id: qualified._id }, { $set: { state: 'ARTWORK_REVIEW' } });
    await call('admin/orders/' + secondGift.id + '/state', { toState: 'READY_FOR_PICKUP' }, admin, 'PATCH');
    assert.equal((await Order.findById(secondGift.id)).state, 'READY_FOR_PICKUP');
    assert.equal((await InventoryItem.findOne()).onHandQuantity, 2);
    const attribution = await call('admin/analytics', undefined, admin);
    assert.equal(attribution.promos.filter(p => p.discountPaise === 10000 && p.orders === 1).length, 1);
    console.log('Unpaid bundle rejection, gift release and independent packing during artwork review passed');
    const action = { isActive: false, suspensionReason: 'test', version: 0, internalNotes: '', assistance: '' };
    await call('admin/users/' + admin._id, action, admin, 'PATCH', randomUUID(), 403);
    await call('admin/users/' + buyer._id, action, admin, 'PATCH');
    await call('reviews/mine', undefined, buyer, 'GET', randomUUID(), 401);
    await call('admin/users/' + buyer._id, { ...action, version: 1, isActive: true }, admin, 'PATCH');
    await call('reviews/mine', undefined, buyer, 'GET', randomUUID(), 401);
    assert.ok((await call('admin/audit', undefined, admin)).length > 0);
    console.log('Metrics, privacy, suspension, reactivation and audit passed');
    // Exercise the actual storage engine without sending any data to a provider.
    const { spool } = require('../dist/services/spool');
    const { statSync, existsSync } = require('node:fs');
    const res = new EventEmitter();
    const part = Buffer.alloc(64 * 1024);
    const store = () => new Promise((resolve, reject) => {
        const file = {stream: Readable.from(Array(320).fill(part))};
        spool._handleFile({res}, file, (error, info) => error ? reject(error) : resolve(info));
    });
    let peak = process.memoryUsage.rss();
    const sample = setInterval(()=>{peak = Math.max(peak,process.memoryUsage.rss())},10);
    let files;
    try {
        files = await Promise.all(Array.from({length:5},store));
        for (const info of files) {
            assert.equal(info.buffer.length,256*1024);
            const disk=statSync(info.path);
            assert.equal(disk.size,20*1024*1024);
            assert.equal(disk.mode & 0o777,0o600);
        }
    } finally {
        clearInterval(sample);
        res.emit('close');
    }
    for (let n=0;n<25 && files.some(f=>existsSync(f.path));n++) await wait(20);
    assert.ok(files.every(f=>!existsSync(f.path)));
    console.log('5 × 20 MiB spool, permissions and disconnect cleanup passed. Sampled RSS peak (MiB)',Math.round(peak/1048576));
    const legacy = await Product.collection.insertOne({ name: 'Migration fixture' });
    const migration = (...args) =>
        execFileSync(process.execPath, ['dist/migrations/commerce.js', ...args], { encoding: 'utf8' });
    assert.match(migration(), /products would update 1/);
    assert.equal((await Product.collection.findOne({ _id: legacy.insertedId })).fulfillmentType, undefined);
    assert.match(migration('--apply'), /products updated 1/);
    assert.equal((await Product.collection.findOne({ _id: legacy.insertedId })).fulfillmentType, 'PRINT_CUSTOM');
    assert.match(migration('--apply'), /products updated 0/);
    console.log(
        'Dry run and repeat migration passed. API plus test harness RSS (MiB)',
        Math.round(process.memoryUsage().rss / 1048576),
    );
    await mongoose.disconnect();
    server.close();
}
run()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(async () => {
        for (const child of children.reverse()) {
            if (child.exitCode === null) {
                child.kill();
                await once(child, 'exit');
            }
        }
        rmSync(dbPath, { recursive: true, force: true });
        process.exit(process.exitCode || 0);
    });
