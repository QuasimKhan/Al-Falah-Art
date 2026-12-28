const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
module.exports = async ({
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
}) => {
    const { Product, Order, Payment, EmailJob, Customer } = mongoose.models;
    const api = async (path, data) => {
        const current = await request('admin/' + path, undefined, admin);
        return request('admin/' + path, { expectedVersion: current.__v, ...data }, admin, 200, 'PUT');
    };
    const category = await request('admin/catalog/categories', { name: 'Sign printing' }, admin, 201);
    const duplicate = await request('admin/catalog/categories', { name: 'Sign printing' }, admin, 201);
    assert.notEqual(category.slug, duplicate.slug);
    const row = {
        id: 'standard',
        label: 'Shop sign',
        reference: 'Small shop board',
        quality: 'Standard',
        backing: 'Regular',
        stockKey: 'default',
        width: 3,
        height: 2,
        unit: 'ft',
        tiers: [{ minQty: 1, maxQty: null, unitPricePaise: 3000 }],
    };
    const card = await request(
        'admin/catalog/products',
        {
            categoryId: category._id,
            name: 'Flex Banner',
            pricingSlabs: [{ minQty: 1, maxQty: null, unitPricePaise: 1000 }],
            designSourcePolicy: 'studio_or_customer_artwork',
            briefType: 'General',
            estimatedDays: 0,
            variants: [row],
            customSizing: { method: 'area', minWidth: 1, maxWidth: 120, minHeight: 1, maxHeight: 90, rotate: false },
            formSchema: [],
        },
        admin,
        201,
    );
    const id = card._id;
    const gallery = ['https://example.org/a.jpg', 'https://example.org/b.jpg'];
    await api('catalog/products/' + id, { gallery });
    assert.equal((await request('catalog/products/' + id)).imageUrl, gallery[0]);
    await api('catalog/products/' + id, { gallery: gallery.slice(1) });
    assert.equal((await request('catalog/products/' + id)).imageUrl, gallery[1]);
    await api('catalog/products/' + id, { gallery: [] });
    await api('site-settings', {
        flatDeliveryChargePaise: 15000,
        shopName: 'Print Studio',
        ownerName: 'مالک',
        ownerExperienceYears: 17,
        managerName: 'स्टूडियो प्रबंधक',
        managerPhotoUrl: 'https://example.org/manager.webp',
        processingDays: 3,
        deliveryDays: 3,
    });
    const team = (await request('catalog/offers')).shop;
    assert.equal(team.ownerName, 'مالک');
    assert.equal(team.ownerExperienceYears, 17);
    assert.equal(team.managerName, 'स्टूडियो प्रबंधक');
    assert.equal(team.managerPhotoUrl, 'https://example.org/manager.webp');
    assert.equal(team.shopEmail, undefined);
    for (const invalid of [
        { ownerExperienceYears: -1 },
        { ownerExperienceYears: 1.5 },
        { managerPhotoUrl: 'data:text/plain,invalid' },
        { managerPhotoUrl: 'not a url' },
        { shopLogoUrl: 'invalid' },
    ]) {
        await request('admin/site-settings', invalid, admin, 400, 'PUT');
    }
    const choice = { variantId: 'standard', width: 36, height: 24, unit: 'inch' };
    const order = { productId: id, quantity: 2, choice, fulfillmentMode: 'courier' };
    const quote = await request('orders/estimate', order);
    assert.equal(quote.subtotalPaise, 36000);
    assert.equal(quote.totalPaise, 51000);
    assert.equal(quote.deliveryChargePaise, 15000);
    assert.equal(Date.parse(quote.estimatedDeliveryDate) - Date.parse(quote.estimatedReadyDate), 3 * 86400000);
    const body = {
        ...order,
        phone: '9876543210',
        contactName: '=1+1',
        customizationData: { designBrief: 'शुभ दिन' },
        emailOptIn: true,
        designSelection: { source: 'studio_request' },
        expectedRevision: quote.revision,
        expectedTotalPaise: quote.totalPaise, expectedAdvancePaise: quote.advancePaise,
        shippingAddress: {
            recipientName: 'Test',
            phone: '9876543210',
            addressLine1: 'Test',
            city: 'New Delhi',
            postalCode: '123456',
        },
    };
    const place = (expected = 201) =>
        request('orders', body, customer, expected, 'POST', { 'Idempotency-Key': randomUUID() });
    await api('site-settings', { flatDeliveryChargePaise: 16000 });
    await place(409);
    const refreshed = await request('orders/estimate', order);
    body.expectedRevision = refreshed.revision;
    body.expectedTotalPaise = refreshed.totalPaise;
    body.expectedAdvancePaise = refreshed.advancePaise;
    const sale = await place();
    const job = await Order.findById(sale.id);
    assert.equal(job.printChoice.ratePaise, 3000);
    assert.equal(job.recordSnapshot.shop.shopName, 'Print Studio');
    assert.equal(job.priceSnapshot.totalPaise, 52000);
    const dates = { ready: '2030-01-02', delivery: '2030-01-08', reason: 'Materials delayed', version: job.__v };
    await request('records/' + sale.id + '/dates', { ...dates, delivery: '2030-01-01' }, admin, 400, 'PATCH');
    await request('records/' + sale.id + '/dates', dates, admin, 200, 'PATCH');
    await request('records/' + sale.id + '/dates', dates, admin, 409, 'PATCH');
    const track = 'enquiries/track/' + job.trackingToken;
    assert.equal((await request(track)).estimatedDeliveryDate, dates.delivery);
    await api('site-settings', {
        flatDeliveryChargePaise: 0,
        shopName: 'Changed Name',
        ownerName: '',
        ownerExperienceYears: null,
        managerName: '',
        managerPhotoUrl: '',
    });
    const cleared = (await request('catalog/offers')).shop;
    assert.equal(cleared.managerPhotoUrl, undefined);
    assert.equal(cleared.ownerExperienceYears, undefined);
    const print = await fetch(url + '/api/v1/records/receipt/' + job.trackingToken);
    const html = await print.text();
    assert.ok(html.includes('Print Studio') && html.includes('مالک'));
    const exportUrl = url + '/api/v1/records/export?format=csv&id=' + sale.id;
    const report = await fetch(exportUrl, { headers: { cookie: 'jwt=' + admin.jwt } });
    assert.match(await report.text(), /'=1\+1/);
    const renewal = { legacy: false, expectedVersion: (await Order.findById(sale.id)).__v };
    await request('records/' + sale.id + '/renew', renewal, admin);
    await request('records/' + sale.id + '/renew', renewal, admin, 409);
    await request(track, undefined, customer, 404);
    assert.equal((await fetch(url + '/api/v1/records/receipt/' + job.trackingToken)).status, 404);
    const create = provider.orders.create;
    let uncertain;
    provider.orders.create = async (opts) => {
        uncertain = { ...opts, id: 'order_recovered' };
        throw Error('timeout');
    };
    await request('orders/' + sale.id + '/payments', { purpose: 'advance' }, customer, 503, 'POST', {
        'Idempotency-Key': randomUUID(),
    });
    provider.orders.all = async (filter) => ({ items: filter.receipt === uncertain.receipt ? [uncertain] : [] });
    provider.orders.create = create;
    await Payment.updateOne({ orderId: sale.id }, { leaseUntil: new Date(0) });
    const recovered = await checkout(sale.id);
    assert.equal(recovered.orderId, 'order_recovered');
    await Payment.updateOne({ orderId: sale.id }, { expiresAt: new Date(0) });
    provider.orders.fetchPayments = async () => ({ items: [] });
    const [one, two] = await Promise.all([checkout(sale.id), checkout(sale.id)]);
    assert.equal(one.orderId, two.orderId);
    assert.notEqual(one.orderId, recovered.orderId);
    assert.equal(await Payment.countDocuments({ orderId: sale.id, status: 'pending' }), 1);
    await webhook(one.orderId, 'pay_retry_failed', 'payment.failed');
    assert.equal((await checkout(sale.id)).orderId, one.orderId);
    provider.payments.fetch = async (pid) => ({
        id: pid,
        order_id: one.orderId,
        currency: 'INR',
        amount: one.amount,
        captured: true,
        status: 'captured',
    });
    const isolated = new AbortController();
    const otherStream = await fetch(url + '/api/v1/orders/events', {
        headers: { cookie: 'jwt=' + unrelated.jwt },
        signal: isolated.signal,
    });
    const other = otherStream.body.getReader();
    await other.read();
    const streamAbort = new AbortController();
    const stream = await fetch(url + '/api/v1/orders/events', {
        headers: { cookie: 'jwt=' + admin.jwt },
        signal: streamAbort.signal,
    });
    const reader = stream.body.getReader();
    await reader.read();
    await new Promise((resolve) => setTimeout(resolve, 150));
    await verify(one, 'pay_test_custom');
    const signal = await Promise.race([
        reader.read(),
        new Promise((_, reject) => setTimeout(() => reject(Error('No payment stream event')), 4900)),
    ]);
    assert.equal(new TextDecoder().decode(signal.value), 'data: updated\n\n');
    streamAbort.abort();
    assert.equal(
        await Promise.race([
            other.read().then(() => true),
            new Promise((resolve) => setTimeout(() => resolve(false), 300)),
        ]),
        false,
    );
    isolated.abort();
    const updated = await request('orders/' + sale.id);
    assert.ok(
        updated.transactionHistory.some((entry) => entry.status === 'failed' && entry.reference === 'pay_retry_failed'),
    );
    await publishMilestones();
    const count = await EmailJob.countDocuments();
    await publishMilestones();
    assert.equal(await EmailJob.countDocuments(), count);
    const confirmation = await EmailJob.findOne({ jobId: sale.id, subject: /Payment confirmed/, admin: false });
    assert.ok(confirmation);
    const { renderMessage } = require('../dist/services/mail');
    assert.match((await renderMessage(confirmation)).html, /View receipt/);
    const person = await Customer.findById(job.customerId);
    assert.ok(person.emailOptIn);
    const { audience } = require('../dist/routes/mail');
    assert.ok((await audience()).includes(person.email));
    const { token } = await request('mail/preference');
    for (let i = 0; i < 2; i++)
        assert.equal((await fetch(url + '/api/v1/mail/unsubscribe/' + token, { method: 'POST' })).status, 200);
    assert.ok(!(await audience()).includes(person.email));
    await request('mail/campaigns', { key: randomUUID(), subject: 'Offer', body: 'Sale' }, customer, 403);
    await require('./mail.cjs')({ mongoose, admin, request, sale, job, provider, verify, one });
    const simple = {
        categoryId: category._id,
        designSourcePolicy: 'studio_or_customer_artwork',
        briefType: 'General',
        pricingSlabs: [{ minQty: 1, maxQty: null, unitPricePaise: 2000 }],
    };
    const createPrint = (data) => request('admin/catalog/products', { ...simple, ...data }, admin, 201);
    await createPrint({
        name: 'Rubber Stamp',
        formSchema: [{ key: 'stampText', type: 'text', label: 'Stamp wording', required: true }],
    });
    const poster = await createPrint({ name: 'Wall Poster', briefType: 'Poster/Banner', variants: [row] });
    const posterOrder = {
        productId: poster._id,
        choice: { variantId: 'standard' },
        quantity: 2,
        fulfillmentMode: 'pickup',
    };
    const estimate = await request('orders/estimate', posterOrder);
    const placed = await request(
        'orders',
        {
            ...posterOrder,
            expectedRevision: estimate.revision,
            expectedTotalPaise: estimate.totalPaise, expectedAdvancePaise: estimate.advancePaise,
            contactName: 'Test Print',
            phone: '9876543210',
            designSelection: { source: 'studio_request' },
            customizationData: { textContent: 'اشتہار' },
        },
        customer,
        201,
        'POST',
        { 'Idempotency-Key': randomUUID() },
    );
    const saved = await Order.findById(placed.id);
    assert.equal(saved.customizationData.posterSize, estimate.printChoice.label);
    assert.equal(saved.customizationData.groomName, undefined);
    console.log('Gallery, banner, shipping, snapshot, ETA, payment race, receipts and opt-out passed');
};
