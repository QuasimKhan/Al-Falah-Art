import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import Customer from './Customer';
import Notification from './Notification';
import Order from './Order';
import Payment, { PaymentSchemaIndexes } from './Payment';
import Proof, { ProofSchema } from './Proof';

const userId = new mongoose.Types.ObjectId();
const orderId = new mongoose.Types.ObjectId();
const productId = new mongoose.Types.ObjectId();
const categoryId = new mongoose.Types.ObjectId();

function orderInput(overrides: Record<string, unknown> = {}) {
    return {
        userId,
        productSnapshot: {
            productId,
            categoryId,
            productSlug: 'classic-wedding-card',
            productName: 'Classic Wedding Card',
            categoryName: 'Wedding Cards',
            unitPricePaise: 2500,
        },
        formSnapshot: { categoryId, version: 1, fields: [{ name: 'groomName' }] },
        customizationData: { groomName: 'Sample Name' },
        quantity: 100,
        fulfillmentMode: 'pickup',
        priceSnapshot: {
            currency: 'INR',
            unitPricePaise: 2500,
            subtotalPaise: 250000,
            discountPaise: 5000,
            deliveryChargePaise: 0,
            platformFeePaise: 0,
            totalPaise: 245000,
            advancePaise: 122500,
            balancePaise: 122500,
        },
        ...overrides,
    };
}

test('customer records link to one Google user and retain saved addresses', async () => {
    const customer = new Customer({
        name: 'Amina Khan',
        phone: '9876543210',
        email: 'AMINA@example.com',
        userId,
        addresses: [{
            recipientName: 'Amina Khan',
            phone: '9876543210',
            addressLine1: 'Main Road',
            city: 'Bhopal',
            postalCode: '462001',
        }],
    });
    await customer.validate();
    assert.equal(customer.email, 'amina@example.com');
    assert.equal(customer.addresses[0].country, 'India');
    assert.ok(Customer.schema.indexes().some(([fields, options]) => fields.userId === 1 && options?.unique === true));
});

test('orders store immutable paise snapshots, initial state history, and enforce owner identity', async () => {
    const order = new Order(orderInput());
    await order.validate();

    assert.match(order.orderNumber, /^AFA-\d{6}-[A-F0-9]{6}$/);
    assert.equal(order.trackingToken.length, 32);
    assert.equal(order.priceSnapshot.currency, 'INR');
    assert.equal(order.priceSnapshot.totalPaise, 245000);
    assert.equal(order.state, 'PENDING_ADVANCE');
    assert.equal(order.stateHistory.length, 1);
    assert.equal(Order.schema.options.optimisticConcurrency, true);
    assert.equal(order.isOwnedBy(userId), true);
    assert.equal(order.isOwnedBy(new mongoose.Types.ObjectId()), false);
    assert.equal(Order.schema.path('productSnapshot').options.immutable, true);
    assert.equal(Order.schema.path('formSnapshot').options.immutable, true);
    assert.equal(Order.schema.path('customizationData').options.immutable, true);
    assert.ok(Order.schema.indexes().some(([fields, options]) =>
        fields.userId === 1 && fields.idempotencyKey === 1 && options?.unique === true,
    ));
});

test('orders reject inconsistent money snapshots and courier orders without addresses', async () => {
    const inconsistentMoney = new Order(orderInput({
        priceSnapshot: {
            currency: 'INR',
            unitPricePaise: 2500,
            subtotalPaise: 250000,
            discountPaise: 5000,
            deliveryChargePaise: 0,
            platformFeePaise: 0,
            totalPaise: 249000,
            advancePaise: 122500,
            balancePaise: 126500,
        },
    }));
    await assert.rejects(inconsistentMoney.validate());

    const courierMissingAddress = new Order(orderInput({ fulfillmentMode: 'courier' }));
    await assert.rejects(courierMissingAddress.validate());
});

test('proof versions are positive and unique within an order', async () => {
    const proof = new Proof({
        orderId,
        version: 2,
        storageKey: 'private/orders/123/proof-2.pdf',
        originalName: 'design-v2.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 12000,
        uploadedBy: userId,
    });
    await proof.validate();
    assert.equal(proof.customerDecision, 'pending');

    const invalidVersion = new Proof({
        orderId,
        version: 0,
        storageKey: 'private/proof.pdf',
        originalName: 'design.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 10,
        uploadedBy: userId,
    });
    await assert.rejects(invalidVersion.validate());

    assert.ok(ProofSchema.indexes().some(([fields, options]) =>
        fields.orderId === 1 && fields.version === 1 && options?.unique === true,
    ));
});

test('payments support unique provider IDs, paise values, and legacy enquiry payment records', async () => {
    const payment = new Payment({
        orderId,
        userId,
        razorpayOrderId: 'order-provider-1',
        razorpayPaymentId: 'payment-provider-1',
        amountPaise: 122500,
        purpose: 'advance',
        provider: 'razorpay',
    });
    await payment.validate();
    assert.equal(payment.status, 'pending');
    assert.ok(PaymentSchemaIndexes.some(([fields, options]) => fields.razorpayOrderId === 1 && options?.unique === true));
    assert.ok(PaymentSchemaIndexes.some(([fields, options]) => fields.razorpayPaymentId === 1 && options?.unique === true));
    assert.ok(PaymentSchemaIndexes.some(([fields, options]) => fields.razorpayEventId === 1 && options?.unique === true));
    assert.ok(PaymentSchemaIndexes.some(([fields, options]) =>
        fields.userId === 1 && fields.idempotencyKey === 1 && options?.unique === true,
    ));
    assert.ok(PaymentSchemaIndexes.some(([fields, options]) =>
        fields.orderId === 1 && fields.purpose === 1 && options?.unique === true,
    ));

    const legacyPayment = new Payment({
        enquiryId: new mongoose.Types.ObjectId(),
        razorpayOrderId: 'legacy-order-1',
        amount: 1225,
        type: 'Advance',
        status: 'Pending',
    });
    await legacyPayment.validate();
    assert.equal(legacyPayment.purpose, 'advance');

    const invalidOfflinePayment = new Payment({
        orderId,
        amountPaise: 500,
        provider: 'offline',
    });
    await assert.rejects(invalidOfflinePayment.validate());
});

test('notifications carry an owner, order, milestone, and read timestamp', async () => {
    const notification = new Notification({
        recipientUserId: userId,
        orderId,
        eventType: 'proof_shared',
        title: 'Your proof is ready',
        message: 'Review the latest card proof.',
        targetPath: '/account/orders/order-123',
    });
    await notification.validate();
    assert.equal(notification.readAt, undefined);
    assert.ok(Notification.schema.indexes().some(([fields]) => fields.recipientUserId === 1 && fields.createdAt === -1));
});
