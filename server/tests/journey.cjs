// Run after both production builds. All data is confined to a temporary loopback replica set.
const { spawn, execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Writable } = require('node:stream');
const { once } = require('node:events');
const { createServer, get } = require('node:http');
const { randomUUID, createHmac } = require('node:crypto');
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
    const dbPort = Number(process.env.TEST_MONGO_PORT) || (await port());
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
        await connection.db('admin').command({ replSetInitiate: { _id: 'printTest', members: [{ _id: 0, host }] } });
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
    const { privateCloudinary } = require('../dist/config/cloudinary');
    const { releaseExpiredStockReservations } = require('../dist/services/stockReservations');
    const { publishMilestones } = require('../dist/services/communications');
    const provider = require('../dist/config/razorpay').getRazorpayInstance();
    provider.orders.create = async () => ({ id: 'order_' + randomUUID() });
    provider.payments.fetch = async (id) => ({
        id,
        currency: 'INR',
        amount: 5000,
        amount_refunded: 5000,
        captured: true,
        order_id: (await mongoose.models.Payment.findOne({ razorpayPaymentId: id }))?.razorpayOrderId ??
            (await mongoose.models.GatewayEvent.findOne({ paymentId: id }))?.gatewayOrderId,
        status: 'refunded',
    });
    provider.payments.fetchMultipleRefund = async (id) => ({
        items: [{ id: 'rfnd_' + id, payment_id: id, currency: 'INR', amount: 5000, status: 'processed' }],
    });
    privateCloudinary.uploader.upload_stream = (options, done) => {
        if (options.folder === 'al-falah-art/catalog') assert.equal(options.type, 'upload');
        else assert.equal(options.type, 'authenticated');
        let bytes = 0;
        return new Writable({
            write(chunk, enc, cb) {
                bytes += chunk.length;
                cb();
            },
            final(cb) {
                const public_id = options.folder + '/' + options.public_id;
                done(null, { public_id, bytes, secure_url: 'https://assets.invalid/' + public_id + '.webp' });
                cb();
            },
        });
    };
    privateCloudinary.uploader.destroy = async () => ({ result: 'ok' });
    await mongoose.connect(uri);
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    const { User, Category, Product, InventoryItem, Order, StockReservation, Payment } = mongoose.models;
    const category = await Category.create({
        name: 'Stationery',
        slug: 'stationery',
        printFamily: 'custom_print',
        briefType: 'General',
        designSourcePolicy: 'template_or_customer_artwork',
    });
    const product = await Product.create({
        categoryId: category.id,
        name: 'Letterhead',
        slug: 'letterhead',
        pricingSlabs: [{ minQty: 10, maxQty: null, unitPricePaise: 1000 }],
        printSpecificationOptions: { paperGsmOptions: [120], dimensions: [], finishes: [], bleedOptionsMm: [] },
    });
    const stock = await InventoryItem.create({
        productId: product.id,
        variantKey: 'ivory',
        onHandQuantity: 100,
        reservedQuantity: 0,
    });
    const auth = async (role, email = 'customer@example.org') => {
        const user = await User.create({
            role,
            googleSubject: randomUUID(),
            email: role === 'admin' ? staff : email,
            emailVerified: true,
            name: 'Test Print',
        });
        const csrf = createCsrfToken(user.id, secret);
        return { jwt: signAppToken(user.id, role, secret), csrf };
    };
    const customer = await auth('customer'),
        admin = await auth('admin');
    // Dispatch web requests before Express's terminal API 404, as the proxy does.
    let webPort;
    const server = createServer((req, res) => {
        if (!webPort || req.url.startsWith('/api/')) return app(req, res);
        get('http://127.0.0.1:' + webPort + req.url, upstream => {
            res.writeHead(upstream.statusCode, upstream.headers);
            upstream.pipe(res);
        }).on('error', () => res.writeHead(502).end());
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    for (const cookie of ['', '; al-falah.csrf=expired']) {
        const session = await fetch(url + '/api/v1/auth/me', {
            headers: { cookie: 'jwt=' + customer.jwt + cookie },
        });
        assert.equal(session.status, 200);
        assert.match(session.headers.get('set-cookie'), /al-falah\.csrf=.+/);
        assert.match(session.headers.get('cache-control'), /no-store/);
    }
    async function request(path, body, user = customer, expected = 200, method = body ? 'POST' : 'GET', extra = {}) {
        const form = body instanceof FormData;
        const response = await fetch(url + '/api/v1/' + path, {
            method,
            headers: {
                cookie: 'jwt=' + user.jwt + '; al-falah.csrf=' + user.csrf,
                'x-csrf-token': user.csrf,
                ...(form ? {} : { 'content-type': 'application/json' }),
                ...extra,
            },
            body: form ? body : JSON.stringify(body),
            signal: AbortSignal.timeout(15000),
        });
        const result = response.status === 204 ? {} : await response.json();
        assert.ok(
            [expected].flat().includes(response.status),
            path + ' returned ' + response.status + ' ' + result.message,
        );
        return result.data;
    }
    const initialShop = await request('admin/site-settings', undefined, admin);
    const expectedVersion = initialShop.__v ?? 0;
    await request('admin/site-settings', { expectedVersion, shopHours: '10 am – 6 pm' }, admin, 200, 'PUT');
    await request('admin/site-settings', { expectedVersion, shopHours: 'Stale data' }, admin, 409, 'PUT');
    assert.equal((await request('admin/site-settings', undefined, admin)).shopHours, '10 am – 6 pm');
    const document = await require('pdf-lib').PDFDocument.create();
    document.addPage();
    const pdf = await document.save();
    const bad = new FormData();
    bad.append('template', new Blob(['%PDF-1.4 corrupt %%EOF'], { type: 'application/pdf' }), 'renamed.pdf');
    await request('admin/catalog/templates/upload', bad, admin, 400);
    const webp = await require('sharp')({ create: { width: 300, height: 300, channels: 3, background: 'white' } })
        .webp()
        .toBuffer();
    const web = new FormData();
    web.append('template', new Blob([webp], { type: 'image/webp' }), 'web.webp');
    await request('admin/catalog/templates/upload', web, admin, 201);
    const artwork = (name) => {
        const form = new FormData();
        form.append(name, new Blob([pdf], { type: 'application/pdf' }), 'print.pdf');
        return form;
    };
    const quoteFor = (fulfillmentMode, couponCode) => request('orders/estimate', {
        productId: product.id, quantity: 10, stockVariant: 'ivory', fulfillmentMode, couponCode,
    });
    const quoted = new Map();
    const submit = async (key, variant = 'ivory', expected = [200, 201]) => {
        if (!quoted.has(key)) quoted.set(key, await quoteFor('pickup'));
        const body = artwork('attachments');
        for (const [k, v] of Object.entries({
            productId: product.id,
            quantity: 10,
            fulfillmentMode: 'pickup',
            stockVariant: variant,
            expectedRevision: quoted.get(key).revision,
            phone: '9876543210',
            contactName: 'Test Print',
            designSelection: { source: 'customer_artwork' },
            printSpecifications: { paperGsm: '120' },
            customizationData: { categoryFields: {} },
            expectedTotalPaise: 10000,
            expectedAdvancePaise: 5000,
        })) {
            body.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
        }
        return request('orders', body, customer, expected, 'POST', { 'Idempotency-Key': key });
    };
    const checkout = (id, purpose = 'advance') =>
        request('orders/' + id + '/payments', { purpose }, customer, [200, 201], 'POST', {
            'Idempotency-Key': randomUUID(),
        });
    const webhook = (orderId, id, event = 'payment.captured', eventId = randomUUID(), amount = 5000) => {
        const payload = {
            event,
            payload: { payment: { entity: { order_id: orderId, id, amount, currency: 'INR' } } },
        };
        return request('payments/webhook', payload, customer, 200, 'POST', {
            'x-razorpay-event-id': eventId,
            'x-razorpay-signature': createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex'),
        });
    };
    const change = (id, toState, expected = 200) =>
        request(
            'admin/orders/' + id + '/state',
            { toState, note: 'Please check the margins' },
            admin,
            expected,
            'PATCH',
        );
    const key = randomUUID();
    const design = artwork('template');
    design.append(
        'details',
        JSON.stringify({
            productId: product.id,
            categoryId: category.id,
            code: 'CLASSIC',
            version: 1,
            title: 'Classic',
            previewUrl: 'https://example.org/preview.png',
            personalizationFields: [],
        }),
    );
    const template = await request('admin/catalog/templates/upload', design, admin, 201);
    assert.ok(template._id);
    const coupon = await mongoose.models.Coupon.create({
        code: 'FREE100',
        maxRedemptions: 1,
        discountType: 'percentage',
        discountValue: 100,
        validFrom: new Date(0),
        validUntil: new Date(Date.now() + 3600000),
    });
    const listed = (await request('admin/coupons', undefined, admin)).find(item => item.code === 'FREE100');
    assert.equal(listed.discountPercent, 100);
    assert.equal(listed.discountValue, undefined);
    const available = async () => (await request('catalog/offers')).offers.some(item=>item.code==='FREE100');
    assert.equal(await available(), true);
    const free = await request(
        'orders',
        {
            productId: product.id,
            quantity: 10,
            stockVariant: 'ivory',
            couponCode: 'FREE100',
            expectedRevision: (await quoteFor('pickup', 'FREE100')).revision,
            phone: '9876543210',
            contactName: 'Test Print',
            designSelection: { source: 'admin_template', templateId: template._id },
            fulfillmentMode: 'pickup',
            customizationData: {},
            printSpecifications: { paperGsm: '120' },
            expectedTotalPaise: 0,
            expectedAdvancePaise: 0,
        },
        customer,
        201,
        'POST',
        { 'Idempotency-Key': randomUUID() },
    );
    assert.equal(free.state, 'ARTWORK_REVIEW');
    assert.equal(await available(), false);
    assert.equal((await mongoose.models.Coupon.findById(coupon.id)).redemptionCount, 1);
    assert.ok((await request('admin/orders/' + free.id + '/template/url', undefined, admin)).url);
    await request('admin/coupons/' + coupon.id, { code: 'RENAMED', expectedVersion: listed.__v }, admin, 200, 'PUT');
    await request('orders/' + free.id + '/cancel', { note: 'Test cancellation' });
    await change(free.id, 'CANCELLED');
    assert.equal((await mongoose.models.Coupon.findById(coupon.id)).redemptionCount, 0);
    await request('admin/coupons/' + coupon.id, { code: 'FREE100', expectedVersion: listed.__v + 1 }, admin, 200, 'PUT');
    assert.equal(await available(), true);
    const legacy = await mongoose.models.Enquiry.create({
        customerId: (await Order.findById(free.id)).customerId,
        productId: product.id,
        type: 'General',
        quantity: 10,
        deliveryMode: 'Pickup',
        pricingSnapshot: { unitPrice: 10, subtotal: 100, totalPayable: 100, advanceRequired: 50 },
        formData: { text: 'Original' },
    });
    const proofForm = artwork('proofImage');
    proofForm.append('proofVersion', '0');
    await request('enquiries/admin/' + legacy.id + '/proof', proofForm, admin, 200, 'PATCH');
    const tracked = await request('enquiries/track/' + legacy.trackingToken);
    assert.equal(tracked.privateProof, undefined);
    assert.match(tracked.designProofUrl, /signature=/);
    await request('enquiries/track/' + legacy.trackingToken + '/approve', { proofVersion: tracked.proofVersion }, customer, 200, 'PATCH');
    await Payment.create({
        enquiryId: legacy.id,
        razorpayOrderId: 'legacy',
        type: 'Advance',
        amount: 50,
        status: 'Pending',
    });
    await webhook('legacy', 'pay_legacy');
    assert.equal((await mongoose.models.Enquiry.findById(legacy.id)).paymentStatus, 'Advance Paid');
    await submit(randomUUID(), 'missing', 409);
    const first = await submit(key);
    const id = first.id;
    assert.ok(id);
    assert.equal((await submit(key)).id, id);
    assert.equal((await InventoryItem.findById(stock.id)).reservedQuantity, 10);
    const payment = await checkout(id);
    assert.equal((await checkout(id)).orderId, payment.orderId);
    await webhook(payment.orderId, 'pay_failed', 'payment.failed');
    const verify = (payment, pid, extra = {}, expected = 200, actor = customer) =>
        request(
            'payments/verify',
            {
                razorpay_order_id: payment.orderId,
                razorpay_payment_id: pid,
                razorpay_signature: createHmac('sha256', 'fixture')
                    .update(payment.orderId + '|' + pid)
                    .digest('hex'),
                ...extra,
            },
            actor,
            expected,
        );
    const refundFetch = provider.payments.fetch;
    const captured = (p, id) => ({
        id,
        order_id: p.orderId,
        amount: 5000,
        currency: 'INR',
        captured: true,
        status: 'captured',
    });
    provider.payments.fetch = async (pid) => ({ ...captured(payment, pid), status: 'authorized', captured: false });
    await verify(payment, 'pay_first', { razorpay_signature: '0'.repeat(64) }, 400);
    await verify(payment, 'pay_first', {}, 404, admin);
    await verify(payment, 'pay_first', {}, 202);
    assert.equal((await Order.findById(id)).amountPaid, 0);
    provider.payments.fetch = async (pid) => captured(payment, pid);
    await Promise.all([
        verify(payment, 'pay_first'),
        verify(payment, 'pay_first'),
        webhook(payment.orderId, 'pay_first'),
        webhook(payment.orderId, 'pay_first', 'order.paid'),
    ]);
    assert.equal((await verify(payment, 'pay_first')).paymentStatus, 'Advance Paid');
    provider.payments.fetch = refundFetch;
    assert.equal((await Order.findById(id)).state, 'ARTWORK_REVIEW');
    await change(id, 'ARTWORK_CHANGES_REQUIRED');
    await request('orders/' + id + '/artwork', artwork('artwork'));
    assert.equal((await Order.findById(id)).attachments.length, 2);
    await change(id, 'DESIGNING');
    await change(id, 'PROOF_SHARED', 409);
    await request('admin/orders/' + id + '/proofs', artwork('proof'), admin, 201);
    const [earlier] = await request('orders/' + id + '/proofs');
    await request(
        'orders/' + id + '/proofs/' + earlier._id + '/decision',
        { decision: 'changes_requested', comment: 'Change spacing' },
        customer,
        200,
        'PATCH',
    );
    await request('admin/orders/' + id + '/proofs', artwork('proof'), admin, 201);
    await request(
        'orders/' + id + '/proofs/' + earlier._id + '/decision',
        { decision: 'approved' },
        customer,
        409,
        'PATCH',
    );
    const [proof] = await request('orders/' + id + '/proofs');
    assert.ok(proof._id);
    assert.equal(proof.storageKey, undefined);
    for (const invalid of [
        { decision: 'approved', comment: 'Please change the date' },
        { decision: 'approved', comment: ['change the date'] },
        { decision: 'changes_requested', comment: 'x'.repeat(4001) },
        { decision: 'changes_requested', comment: '   ' },
    ]) await request('orders/' + id + '/proofs/' + proof._id + '/decision', invalid, customer, 400, 'PATCH');
    assert.equal((await Order.findById(id)).state, 'PROOF_SHARED');
    await request(
        'orders/' + id + '/proofs/' + proof._id + '/decision',
        { decision: 'approved' },
        customer,
        200,
        'PATCH',
    );
    for (const next of ['PRINTING', 'QUALITY_CHECK', 'READY_FOR_PICKUP']) await change(id, next);
    assert.equal((await InventoryItem.findById(stock.id)).onHandQuantity, 90);
    const payOffline = (k) =>
        request(
            'admin/orders/' + id + '/payments/offline',
            { amountPaise: 5000, method: 'cash' },
            admin,
            [200, 201, 400],
            'POST',
            { 'Idempotency-Key': k },
        );
    await Promise.all([payOffline(randomUUID()), payOffline(randomUUID())]);
    assert.equal((await Order.findById(id)).status, 'Payment Confirmed');
    assert.equal((await Order.findById(id)).balanceDue, 0);
    assert.equal(await Payment.countDocuments({ orderId: id, status: 'verified' }), 2);
    await request('admin/orders/' + id + '/complete', { collectionConfirmed: true }, admin);
    const second = await submit(randomUUID());
    const late = await checkout(second.id);
    // Modern orders use the order deadline. Both timestamps expire together in production.
    await Order.collection.updateOne({ _id: new mongoose.Types.ObjectId(second.id) }, { $set: { advanceExpiresAt: new Date(0) } });
    await StockReservation.updateOne({ orderId: second.id }, { $set: { expiresAt: new Date(0) } });
    await Promise.all([releaseExpiredStockReservations(), webhook(late.orderId, 'pay_late')]);
    assert.equal((await Order.findById(second.id)).state, 'CANCELLED');
    const operations = await request('admin/orders/operations', undefined, admin);
    assert.equal(operations.issues.length, 1);
    assert.equal(operations.revenue, 15000, 'Include verified legacy and modern receipts in paise');
    await request('admin/orders/' + operations.issues[0]._id + '/recover', { kind: 'capture' }, admin);
    const third = await submit(randomUUID());
    await webhook((await checkout(third.id)).orderId, 'pay_third');
    await request('orders/' + third.id + '/cancel', { note: 'Schedule changed' });
    await change(third.id, 'REFUND_PENDING');
    await request('admin/orders/' + third.id + '/recover', { kind: 'refund' }, admin);
    assert.equal((await Order.findById(third.id)).state, 'REFUNDED');
    const reversed = await request('orders/' + third.id);
    assert.deepEqual(
        reversed.transactionHistory.map((t) => t.amountPaise),
        [5000, -5000],
    );
    assert.equal(reversed.amountPaid, 0);
    assert.equal(reversed.balanceDue, 0);
    assert.equal((await InventoryItem.findById(stock.id)).reservedQuantity, 0);
    // A template order using multilingual text, with delivery after final settlement.
    await Category.updateOne({ _id: category.id }, { $set: { briefType: 'Wedding Card' } });
    const shippingAddress = {
        recipientName: 'Test Print',
        phone: '9876543210',
        addressLine1: '12 Print Road',
        city: 'Delhi',
        postalCode: '110001',
    };
    const invite = await request(
        'orders',
        {
            productId: product.id,
            quantity: 10,
            stockVariant: 'ivory',
            phone: shippingAddress.phone,
            expectedRevision: (await quoteFor('courier')).revision,
            contactName: shippingAddress.recipientName,
            designSelection: { source: 'admin_template', templateId: template._id },
            fulfillmentMode: 'courier',
            shippingAddress,
            customizationData: {
                eventType: 'Nikah',
                groomName: 'علی',
                groomFather: 'عمر',
                brideFather: 'Rahim',
                printBrideName: false,
                eventDate: '2030-12-12',
                eventTime: '19:30',
                venue: 'नई दिल्ली',
                rsvpWording: 'Muntazir',
                textDirections: { groomName: 'rtl' },
            },
            printSpecifications: { paperGsm: '120' },
            expectedTotalPaise: 10000,
            expectedAdvancePaise: 5000,
        },
        customer,
        201,
        'POST',
        { 'Idempotency-Key': randomUUID() },
    );
    const shippingId = invite.id;
    const stored = await Order.findById(shippingId);
    assert.equal(stored.customizationData.groomName, 'علی');
    assert.equal(stored.customizationData.venue, 'नई दिल्ली');
    await webhook((await checkout(shippingId)).orderId, 'pay_courier');
    await change(shippingId, 'DESIGNING');
    const adminPath = 'admin/orders/' + shippingId;
    const courierProof = await request(adminPath + '/proofs', artwork('proof'), admin, 201);
    await request(
        'orders/' + shippingId + '/proofs/' + courierProof.id + '/decision',
        { decision: 'approved' },
        customer,
        200,
        'PATCH',
    );
    for (const next of ['PRINTING', 'QUALITY_CHECK', 'READY_FOR_DISPATCH']) await change(shippingId, next);
    const shipment = {
        carrier: 'Example courier',
        trackingNumber: 'TEST1234',
        trackingUrl: 'https://example.org/track',
    };
    await request(adminPath + '/dispatch', shipment, admin, 409);
    await webhook((await checkout(shippingId, 'balance')).orderId, 'pay_balance');
    await request(adminPath + '/dispatch', shipment, admin);
    await request(adminPath + '/complete', { deliveryConfirmed: true }, admin);
    assert.equal((await Order.findById(shippingId)).state, 'COMPLETED');
    await Category.updateOne({ _id: category.id }, { $set: { briefType: 'General' } });
    await publishMilestones();
    assert.equal(await Order.countDocuments({ 'pendingMilestones.0': { $exists: true } }), 0);
    assert.ok((await mongoose.models.Notification.countDocuments()) > 0);
    console.log('Order, proof, payment, refund and concurrent reservation checks passed');
    const closed = await Order.findById(id);
    const receiptUrl = url + '/api/v1/records/receipt/' + closed.trackingToken;
    assert.equal((await fetch(receiptUrl + 'bad')).status, 404);
    const html = await (await fetch(receiptUrl)).text();
    assert.match(html, /Fully Paid/);
    assert.match(html, /pay_first/);
    const pdfReceipt = await fetch(receiptUrl + '?format=pdf');
    assert.equal(
        Buffer.from(await pdfReceipt.arrayBuffer())
            .subarray(0, 5)
            .toString(),
        '%PDF-',
    );
    const report = url + '/api/v1/records/export?id=' + id + '&format=csv';
    assert.equal((await fetch(report)).status, 401);
    const csv = await (await fetch(report, { headers: { cookie: 'jwt=' + admin.jwt } })).text();
    assert.equal((csv.match(/"Sale"/g) || []).length, 1);
    assert.equal((csv.match(/"Transaction"/g) || []).length, 3);
    assert.match(csv, /pay_failed/);
    assert.equal((csv.match(/"verified"/g) || []).length, 2);
    assert.ok(csv.includes('approved'));
    await request(
        'records/' + id + '/dates',
        { ready: '2030-05-01', reason: 'Test', version: closed.__v },
        admin,
        409,
        'PATCH',
    );
    const trackingToken = legacy.trackingToken;
    const [balance, again] = await Promise.all([1, 2].map(() => request('payments/create-order', { trackingToken })));
    assert.equal(balance.orderId, again.orderId);
    provider.payments.fetch = async (pid) => captured(balance, pid);
    await verify(balance, 'pay_end', { trackingToken: 'bad' }, 404);
    await verify(balance, 'pay_end', { trackingToken });
    const paidLegacy = await mongoose.models.Enquiry.findById(legacy.id);
    assert.equal(paidLegacy.status, 'Payment Confirmed');
    assert.equal(paidLegacy.amountPaid, 10000);
    const promiseDate = {
        legacy: true,
        version: paidLegacy.__v,
        reason: 'Packing schedule',
        ready: '2030-01-01',
        delivery: '2030-01-04',
    };
    await request('records/' + legacy.id + '/dates', promiseDate, admin, 200, 'PATCH');
    await request('records/' + legacy.id + '/dates', promiseDate, admin, 409, 'PATCH');
    const promised = await request('enquiries/track/' + trackingToken);
    assert.equal(promised.estimatedReadyDate, '2030-01-01');
    for (const field of ['adminNotes', 'attachments', 'recordSnapshot', 'queuedUpdates', 'customerId', 'formData'])
        assert.equal(promised[field], undefined);
    const unrelated = await auth('customer', 'unrelated@example.org');
    await require('./workflows.cjs')({
        mongoose,
        request,
        customer,
        unrelated,
        admin,
        artwork,
        provider,
        url,
        checkout,
        verify,
        webhook,
        publishMilestones,
    });
    await require('./purple.cjs')({ mongoose, request, customer, artwork });
    // Simulate two inconsistent pre-migration rows ahead of newer work.
    // A single-row batch must advance without touching stock or the completed sale.
    const stuck = await StockReservation.create([1, 2].map(time => ({
        orderId: id, inventoryItemId: new mongoose.Types.ObjectId(), quantity: 1, state: 'held', expiresAt: new Date(time),
    })));
    for (const row of stuck) {
        await releaseExpiredStockReservations(new Date(), 1);
        const saved = await StockReservation.findById(row._id);
        assert.equal(saved.state, 'held');
        assert.equal(saved.failures, 6);
    }
    assert.equal((await Order.findById(id)).state, 'COMPLETED');
    await StockReservation.deleteMany({ _id: { $in: stuck.map(row => row._id) } });

    const mail = mongoose.models.EmailJob;
    const jobs = await mail.insertMany(Array.from({ length: 51 }, (_, i) => ({
        attempts: 1, uncertain: true, subject: 'Test ' + i, recipient: 'test@example.org', text: 'Test only',
    })));
    const firstPage = await request('mail/status', undefined, admin);
    const secondPage = await request('mail/status?page=2', undefined, admin);
    assert.equal(firstPage.failed.length, 50);
    assert.equal(firstPage.pagination.hasMore, true);
    assert.ok(secondPage.failed.length >= 1);
    const listedFailures = new Set([...firstPage.failed, ...secondPage.failed].map(row => row._id));
    assert.ok(jobs.every(row => listedFailures.has(row.id)));
    await mail.deleteMany({ _id: { $in: jobs.map(row => row._id) } });

    console.log("Legacy hold review and multi-page mail recovery passed");
    if (process.env.BROWSER_TEST === '1') {
        webPort = await port();
        const renderer = spawn(process.execPath, ['server.mjs'], {
            cwd: process.env.WEB_RUNTIME_DIR || join(__dirname, '../../client'),
            env: { ...process.env, PORT: String(webPort), INTERNAL_API_URL: url, PUBLIC_URL: url },
            stdio: ['ignore', 'pipe', 'inherit'],
        });
        children.push(renderer);
        await Promise.race([
            once(renderer.stdout, 'data'),
            once(renderer, 'exit').then(() => {
                throw Error('Renderer stopped');
            }),
        ]);
        await require('node:util').promisify(require('node:child_process').execFile)(
            join(__dirname, '../../scripts/check-web.sh'),
            ['http://127.0.0.1:' + webPort],
        );
        await request('admin/site-settings', { expectedVersion: (await request('admin/site-settings', undefined, admin)).__v, shopName: 'Al-Falah Art' }, admin, 200, 'PUT');
        await require('./mobile.cjs')({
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
        });
        const job = await Order.findOne({
            'designSourceSnapshot.source': 'studio_request',
            'productSnapshot.productSlug': 'purple-card',
        });
        assert.equal(job.customizationData.groomName, 'علی');
        assert.equal(job.attachments.length, 0);
        assert.equal(job.state, 'COMPLETED');
        assert.ok((await request('admin/orders', undefined, admin)).some((x) => x._id === job.id));
    }
    if (process.env.RESTORE_TEST === '1') {
        const archive = join(dbPath, 'backup.gz');
        execFileSync('mongodump', ['--uri=' + uri, '--archive=' + archive, '--gzip', '--quiet']);
        const restored = db + '_restored';
        execFileSync('mongorestore', [
            '--uri=mongodb://' + host + '/?directConnection=true',
            '--archive=' + archive,
            '--gzip',
            '--nsFrom=' + db + '.*',
            '--nsTo=' + restored + '.*',
            '--quiet',
        ]);
        const copy = mongoose.connection.getClient().db(restored);
        for (const model of [Order, Payment, StockReservation, InventoryItem]) {
            const original = await model.countDocuments();
            assert.ok(original > 0);
            assert.equal(await copy.collection(model.collection.name).countDocuments(), original);
        }
        assert.equal(
            (await copy.collection(Order.collection.name).findOne({ _id: new mongoose.Types.ObjectId(id) })).state,
            'COMPLETED',
        );
        // Migrate the restored clone. The original remains a rollback baseline.
        const baseline = mongoose.connection.getClient().db(db);
        const metrics = async (target) =>
            Promise.all(
                ['payments', 'stockreservations', 'inventoryitems', 'emailjobs', 'customers'].map(async (name) =>
                    target.collection(name).find().sort({ _id: 1 }).toArray(),
                ),
            );
        const before = await metrics(baseline);
        const summary = async (target) =>
            target
                .collection('orders')
                .find(
                    {},
                    {
                        projection: {
                            recordSnapshot: 1,
                            priceSnapshot: 1,
                            balanceDue: 1,
                            amountPaid: 1,
                            trackingToken: 1,
                            state: 1,
                        },
                    },
                )
                .sort({ _id: 1 })
                .toArray();
        const beforeOrders = await summary(baseline);
        await mongoose.disconnect();
        await mongoose.connect(uri.replace('/' + db + '?', '/' + restored + '?'));
        const { auditPayments, repair } = require('../dist/migrations/settlement');
        const risky = await Payment.collection.insertOne({
            enquiryId: legacy._id,
            amount: 12,
            amountPaise: 33,
            status: 'Success',
        });
        const audit = await auditPayments();
        assert.equal(audit.conflictingUnits, 1);
        assert.equal(audit.missingEvidence, 1);
        await Payment.collection.deleteOne({ _id: risky.insertedId });
        await Order.collection.updateMany({}, { $unset: { balanceDue: '' } });
        assert.ok((await repair('order')).changed > 0);
        const firstPage = await repair('order', true, undefined, 1);
        assert.equal(firstPage.changed, 1);
        await repair('order', true, firstPage.after);
        assert.equal((await repair('order', true)).changed, 0);
        assert.equal((await repair('enquiry', true)).changed, 0);
        assert.deepEqual(await metrics(mongoose.connection.db), before);
        assert.deepEqual(await summary(mongoose.connection.db), beforeOrders);
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
        await mongoose.connect(uri);
        assert.deepEqual(await summary(mongoose.connection.db), beforeOrders);
        console.log('Isolated dump, restore, financial repair and rollback passed');
    }
    await mongoose.connection.dropDatabase();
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
