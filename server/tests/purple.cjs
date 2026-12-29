const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
module.exports = async ({ mongoose, request, customer, artwork }) => {
    const { Category, Product } = mongoose.models;
    const category = await Category.create({ name: 'Invitations', slug: 'invitations' });
    const base = { categoryId: category.id, pricingSlabs: [{ minQty: 100, unitPricePaise: 2000 }] };
    const card = await Product.create({ ...base, name: 'Purple Card', slug: 'purple-card' });
    const other = await Product.create({
        ...base,
        name: 'Template only',
        slug: 'template-only',
        designSourcePolicy: 'admin_template_only',
    });
    const old = 'catalog/products/purple-shadi-card';
    await request(old, undefined, customer, 404);
    assert.equal((await request('catalog/products/purple-card')).designSourcePolicy, undefined);
    assert.deepEqual(await request('catalog/products/purple-card/templates'), []);
    const place = async (product, source, customizationData, expected) => {
        const quote = await request('orders/estimate', { productId: product.id, quantity: 100, fulfillmentMode: 'pickup' });
        const form = source === 'customer_artwork' ? artwork('attachments') : new FormData();
        for (const [k, v] of Object.entries({
            productId: product.id,
            quantity: 100,
            fulfillmentMode: 'pickup',
            contactName: 'Test Print',
            phone: '9876543210',
            designSelection: { source },
            customizationData,
            expectedRevision: quote.revision,
            expectedTotalPaise: 200000,
            expectedAdvancePaise: 100000,
        }))
            form.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
        return request('orders', form, customer, expected, 'POST', { 'Idempotency-Key': randomUUID() });
    };
    await place(card, 'studio_request', {}, 409);
    await place(other, 'studio_request', {}, 400);
    const { correctPurpleCard } = require('../dist/migrations/purpleCard');
    const conflict = await Product.create({ ...base, name: 'Other', slug: 'purple-shadi-card', isActive: false });
    await assert.rejects(correctPurpleCard(card.id, 'apply'), /reserved/);
    await conflict.deleteOne();
    assert.equal(await correctPurpleCard(card.id), 'eligible');
    assert.equal(await correctPurpleCard(card.id, 'apply'), 'updated');
    assert.equal(await correctPurpleCard(card.id, 'apply'), 'unchanged');
    assert.equal(await correctPurpleCard(card.id, 'rollback'), 'rolled back');
    await Product.updateOne({ _id: card.id }, { designSourcePolicy: 'admin_template_only', briefType: 'Wedding Card' });
    assert.equal(await correctPurpleCard(card.id, 'apply'), 'updated');
    await correctPurpleCard(card.id, 'rollback');
    assert.equal((await Product.findById(card.id)).designSourcePolicy, 'admin_template_only');
    await correctPurpleCard(card.id, 'apply');
    const current = await request(old);
    assert.equal(current.slug, 'purple-card');
    await request('catalog/recent?ids=bad,' + card.id, undefined, customer, 400);
    assert.equal(current.category.briefType, 'Wedding Card');
    assert.equal(current.designSourcePolicy, 'studio_or_customer_artwork');
    assert.deepEqual((await Product.findById(other.id)).toObject(), other.toObject());
    assert.deepEqual((await Product.findById(card.id)).pricingSlabs.toObject(), card.pricingSlabs.toObject());
    assert.deepEqual(
        (await request('catalog/recent?ids=' + card.id + ',' + card.id + ',' + conflict.id)).map((x) => x.id),
        [card.id],
    );
    await Product.updateOne({ _id: card.id }, { isActive: false });
    await request(old, undefined, customer, 404);
    await Product.updateOne({ _id: card.id }, { isActive: true });
    await place(card, 'studio_request', {}, 400);
    await place(other, 'customer_artwork', {}, 400);
    const ready = await place(card, 'customer_artwork', { groomName: 'hidden' }, 201);
    const saved = await mongoose.models.Order.findById(ready.id);
    assert.ok(!saved.customizationData.groomName);
    assert.equal(saved.attachments.length, 1);
    console.log('Purple Card alias, rollback and design validation passed');
};
