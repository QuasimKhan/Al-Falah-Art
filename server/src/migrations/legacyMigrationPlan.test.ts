import assert from 'node:assert/strict';
import test from 'node:test';
import {
    buildLegacyMigrationPlan,
    executeLegacyMigrationPlan,
    LegacyMigrationInput,
} from './legacyMigrationPlan';

const fixture: LegacyMigrationInput = {
    categories: [
        { id: 'category-needs-classification' },
        { id: 'category-classified', printFamily: 'poster_banner' },
    ],
    products: [
        {
            id: 'product-new-slug',
            name: 'Classic Card',
            pricingSlabs: [
                { pricePerUnit: 12.34 },
                { pricePerUnit: 10, unitPricePaise: 900 },
            ],
        },
        { id: 'product-existing-slug', name: 'Other Card', slug: 'classic-card', pricingSlabs: [] },
    ],
    customers: [
        { id: 'customer-link', email: ' Owner@Example.com ' },
        { id: 'customer-duplicate-a', email: 'shared@example.com' },
        { id: 'customer-duplicate-b', email: ' SHARED@example.com ' },
        { id: 'customer-no-match', email: 'not-found@example.com' },
    ],
    verifiedUsers: [
        { id: 'google-owner', email: 'owner@example.com' },
        { id: 'google-shared', email: 'shared@example.com' },
    ],
    payments: [
        {
            id: 'legacy-payment',
            amount: 81.25,
            type: 'Advance',
            status: 'Success',
            razorpayOrderId: 'order-legacy-1',
        },
    ],
    enquiries: [
        { id: 'legacy-enquiry', trackingToken: 'track-token-must-stay' },
    ],
};

test('legacy migration converts paise, links only exact normalized emails, and preserves tracking tokens', () => {
    const before = structuredClone(fixture);
    const plan = buildLegacyMigrationPlan(fixture);

    assert.deepEqual(fixture, before);
    assert.deepEqual(plan.preservedEnquiries, [{ id: 'legacy-enquiry', trackingToken: 'track-token-must-stay' }]);
    assert.deepEqual(plan.updates.categories, [{
        id: 'category-needs-classification',
        set: { printFamily: 'unclassified' },
    }]);
    assert.ok(plan.unresolved.some((entry) =>
        entry.id === 'category-needs-classification' &&
        entry.reason === 'manual_print_family_classification_required',
    ));
    assert.deepEqual(plan.updates.products[0].set, { 'pricingSlabs.0.unitPricePaise': 1234 });
    assert.equal(plan.updates.customers.length, 1);
    assert.deepEqual(plan.updates.customers[0], {
        id: 'customer-link',
        set: { userId: 'google-owner', email: 'owner@example.com' },
    });
    assert.deepEqual(plan.updates.payments[0].set, {
        amountPaise: 8125,
        purpose: 'advance',
        currency: 'INR',
        provider: 'razorpay',
    });
    assert.ok(plan.ambiguous.some((entry) => entry.recordType === 'customer' && entry.reason === 'multiple_legacy_customers_share_email'));
    assert.ok(plan.ambiguous.some((entry) => entry.recordType === 'product' && entry.reason === 'generated_slug_collision:classic-card'));
    assert.ok(plan.unresolved.some((entry) => entry.id === 'customer-no-match'));
});

test('dry-run migration execution never calls its write adapter', async () => {
    const plan = buildLegacyMigrationPlan(fixture);
    let writes = 0;
    const count = await executeLegacyMigrationPlan(plan, 'dry-run', async () => { writes += 1; });

    assert.equal(count, 0);
    assert.equal(writes, 0);
});

test('apply mode writes only additive plans and counts updated records', async () => {
    const plan = buildLegacyMigrationPlan(fixture);
    const written: string[] = [];
    const count = await executeLegacyMigrationPlan(plan, 'apply', async (collection, updates) => {
        written.push(`${collection}:${updates.length}`);
    });

    assert.equal(count, plan.updates.categories.length + plan.updates.products.length + plan.updates.customers.length + plan.updates.payments.length);
    assert.deepEqual(written, ['categories:1', 'products:1', 'customers:1', 'payments:1']);
});
