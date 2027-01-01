import { ledger, financialFields, refreshSummary, type FinancialFields } from '../services/finance';
import mongoose, { Document, Schema } from 'mongoose';
import crypto from 'node:crypto';

export const ORDER_STATES = [
    'PENDING_ADVANCE',
    'CONFIRMED',
    'ARTWORK_REVIEW',
    'DESIGNING',
    'PROOF_SHARED',
    'REVISION_REQUESTED',
    'APPROVED_FOR_PRINT',
    'PRINTING',
    'QUALITY_CHECK',
    'READY_FOR_PICKUP',
    'READY_FOR_DISPATCH',
    'DISPATCHED',
    'COMPLETED',
    'CANCELLED',
    'ARTWORK_CHANGES_REQUIRED',
    'CANCELLATION_REQUESTED',
    'REFUND_PENDING',
    'REFUNDED',
] as const;

export type OrderState = (typeof ORDER_STATES)[number];
export type FulfillmentMode = 'pickup' | 'courier';

export interface IOrder extends Document, FinancialFields {
    status?: string;
    stockVariant?: string;
    settlementRevision?: number;
    pendingMilestones: Array<{ state: OrderState; sequence: number } & import('../services/workerControl').WorkState>;
    orderNumber: string;
    estimatedReadyDate?: string;
    estimatedDeliveryDate?: string;
    dateChanges?: Array<{
        fromReady?: string;
        fromDelivery?: string;
        ready: string;
        delivery?: string;
        reason: string;
        actor: string;
        at: Date;
    }>;
    printChoice?: import('../../../shared/print').Quote['printChoice'];
    recordSnapshot?: {
        shop: Record<string, string>;
        customer: { name: string; phone: string; email?: string };
        product: string;
    };
    queuedUpdates?: Array<{ key: string; title: string; paid: number; due: number } & import('../services/workerControl').WorkState>;
    trackingToken: string;
    trackingRenewals?: Array<{ actor: string; at: Date; version: number }>;
    userId: mongoose.Types.ObjectId;
    idempotencyKey?: string;
    requestFingerprint?: string;
    customerId?: mongoose.Types.ObjectId;
    fulfillmentType?:'READY_TO_SHIP'|'PRINT_CUSTOM';
    reviewPromptDismissedAt?:Date;reviewSnoozeUntil?:Date;reviewedAt?:Date;
    checkoutId?:string;
    feeBreakdownSnapshot?:import('../../../shared/print').FeeSnapshot;
    promotionGroupSize?: number;
    promotionId?:string;promotionDiscountPaise?:number;
    productSnapshot: {
        compareAtPaise?:number;offerLabel?:import('../../../shared/print').LocalText;sku?:string;
        productId: mongoose.Types.ObjectId;
        categoryId: mongoose.Types.ObjectId;
        productSlug: string;
        productName: string;
        categoryName: string;
        imageUrl?: string;
        sizeLabel?: string;
        unitPricePaise: number;
    };
    designSampleSnapshot?: { sampleId: mongoose.Types.ObjectId; title: string; imageUrl: string };
    designSourceSnapshot?: {
        source: 'admin_template' | 'customer_artwork' | 'studio_request';
        template?: {
            templateId: mongoose.Types.ObjectId;
            code: string;
            version: number;
            title: string;
        };
        personalizationData: Record<string, string>;
    };
    printSpecificationsSnapshot?: {
        dimension?: { label: string; width: number; height: number; unit: 'mm' | 'cm' | 'in' };
        paperGsm?: number;
        finish?: string;
        bleedMm?: number;
        marginNotes?: string;
    };
    formSnapshot: {
        categoryId: mongoose.Types.ObjectId;
        version: number;
        fields: unknown[];
    };
    customizationData: Record<string, unknown>;
    attachments: Array<{
        storageKey: string;
        originalName: string;
        mimeType: string;
        sizeBytes: number;
    }>;
    quantity: number;
    fulfillmentMode: FulfillmentMode;
    shippingWeightGrams?: number;
    shippingAddress?: {
        recipientName: string;
        phone: string;
        addressLine1: string;
        addressLine2?: string;
        city: string;
        state?: string;
        postalCode: string;
        country: string;
    };
    deliveryTracking?: {
        carrier?: string;
        trackingNumber?: string;
        trackingUrl?: string;
        dispatchedAt?: Date;
    };
    couponSnapshot?: {
        couponId?: mongoose.Types.ObjectId;
        code: string;
        discountType: 'percentage' | 'fixed';
        discountValue: number;
    };
    priceSnapshot: {
        currency: 'INR';
        unitPricePaise: number;
        subtotalPaise: number;
        discountPaise: number;
        deliveryChargePaise: number;
        platformFeePaise: number;
        totalPaise: number;
        advancePaise: number;
        balancePaise: number;
    };
    advanceExpiresAt?: Date;
    expiryFailures?: number;
    expiryRetryAt?: Date;
    state: OrderState;
    stateHistory: Array<{
        fromState?: OrderState;
        toState: OrderState;
        actorType: 'customer' | 'admin' | 'system';
        actorId?: mongoose.Types.ObjectId;
        note?: string;
        occurredAt: Date;
    }>;
    createdAt: Date;
    updatedAt: Date;
    isOwnedBy(userId: string | mongoose.Types.ObjectId): boolean;
}

const OrderHistorySchema = new Schema(
    {
        fromState: { type: String, enum: ORDER_STATES, immutable: true },
        toState: { type: String, enum: ORDER_STATES, required: true, immutable: true },
        actorType: { type: String, enum: ['customer', 'admin', 'system'], required: true, immutable: true },
        actorId: { type: Schema.Types.ObjectId, ref: 'User', immutable: true },
        note: { type: String, trim: true, maxlength: 4000, immutable: true },
        occurredAt: { type: Date, default: Date.now, required: true, immutable: true },
    },
    { _id: false },
);

const OrderSchema = new Schema<IOrder>(
    {
        stockVariant: { type: String, immutable: true },
        ...financialFields,
        status: String,
        pendingMilestones: { type: [new Schema({ state: String, sequence: Number, queuedAt: Date, attempts: Number, retryAt: Date, claim: String, lastError: String }, { _id: false })], default: [] },
        settlementRevision: { type: Number, default: 0 },
        orderNumber: { type: String, required: true, unique: true, immutable: true },
        estimatedReadyDate: String,
        estimatedDeliveryDate: String,
        dateChanges: { type: [Schema.Types.Mixed], default: undefined },
        printChoice: { type: Schema.Types.Mixed, immutable: true },
        recordSnapshot: { type: Schema.Types.Mixed, immutable: true },
        queuedUpdates: { type: [Schema.Types.Mixed], default: [] },
        trackingRenewals: { type: [new Schema({
            actor: { type: String, required: true }, at: Date, version: Number,
        }, { _id: false })], default: undefined, select: false },
        trackingToken: { type: String, required: true, unique: true },
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
        idempotencyKey: { type: String, trim: true, minlength: 8, maxlength: 128, immutable: true },
        requestFingerprint: { type: String, match: /^[a-f\d]{64}$/i, immutable: true },
        customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
        reviewPromptDismissedAt:Date,reviewSnoozeUntil:Date,reviewedAt:Date,
        checkoutId:{type:String,immutable:true,index:true},
        fulfillmentType:{type:String,enum:['PRINT_CUSTOM','READY_TO_SHIP'],default:'PRINT_CUSTOM',immutable:true},
        feeBreakdownSnapshot:{type:Schema.Types.Mixed,immutable:true},
        promotionGroupSize: { type: Number, immutable: true, min: 2, max: 10 },
        promotionId:{type:String,immutable:true},promotionDiscountPaise:{type:Number,immutable:true},
        productSnapshot: {
            type: new Schema(
                {
                    sku:String,compareAtPaise:Number,offerLabel:Schema.Types.Mixed,
                    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
                    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
                    productSlug: { type: String, required: true },
                    productName: { type: String, required: true },
                    categoryName: { type: String, required: true },
                    imageUrl: { type: String, trim: true },
                    sizeLabel: { type: String },
                    unitPricePaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
                },
                { _id: false, id: false },
            ),
            required: true,
            immutable: true,
        },
        designSampleSnapshot: {
            type: new Schema(
                {
                    sampleId: { type: Schema.Types.ObjectId, ref: 'DesignSample', required: true },
                    title: { type: String, required: true },
                    imageUrl: { type: String, required: true },
                },
                { _id: false, id: false },
            ),
            immutable: true,
        },
        designSourceSnapshot: {
            type: new Schema(
                {
                    source: {
                        type: String,
                        enum: ['admin_template', 'customer_artwork', 'studio_request'],
                        required: true,
                    },
                    template: {
                        type: new Schema(
                            {
                                templateId: { type: Schema.Types.ObjectId, ref: 'DesignTemplate', required: true },
                                code: { type: String, required: true },
                                version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
                                title: { type: String, required: true },
                            },
                            { _id: false, id: false },
                        ),
                    },
                    personalizationData: { type: Schema.Types.Mixed, default: {} },
                },
                { _id: false, id: false },
            ),
            immutable: true,
        },
        printSpecificationsSnapshot: {
            type: new Schema(
                {
                    dimension: {
                        type: new Schema(
                            {
                                label: { type: String, required: true },
                                width: { type: Number, required: true, min: 0.1 },
                                height: { type: Number, required: true, min: 0.1 },
                                unit: { type: String, enum: ['mm', 'cm', 'in'], required: true },
                            },
                            { _id: false, id: false },
                        ),
                    },
                    paperGsm: { type: Number, min: 1, validate: Number.isSafeInteger },
                    finish: { type: String, trim: true, maxlength: 100 },
                    bleedMm: { type: Number, min: 0, max: 100, validate: Number.isSafeInteger },
                    marginNotes: { type: String, trim: true, maxlength: 2000 },
                },
                { _id: false, id: false },
            ),
            immutable: true,
        },
        formSnapshot: {
            type: new Schema(
                {
                    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
                    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
                    fields: { type: Array, default: [] },
                },
                { _id: false, id: false },
            ),
            required: true,
            immutable: true,
        },
        customizationData: { type: Schema.Types.Mixed, default: () => ({}), required: true, immutable: true },
        attachments: {
            type: [
                new Schema(
                    {
                        storageKey: { type: String, required: true },
                        originalName: { type: String, required: true },
                        mimeType: { type: String, required: true },
                        sizeBytes: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
                    },
                    { _id: false, id: false },
                ),
            ],
            default: [],
            immutable: true,
        },
        quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
        fulfillmentMode: { type: String, enum: ['pickup', 'courier'], required: true, immutable: true },
        shippingWeightGrams: { type: Number, min: 1, validate: Number.isSafeInteger, immutable: true },
        shippingAddress: {
            type: new Schema(
                {
                    recipientName: { type: String, required: true, trim: true },
                    phone: { type: String, required: true, trim: true },
                    addressLine1: { type: String, required: true, trim: true },
                    addressLine2: { type: String, trim: true },
                    city: { type: String, required: true, trim: true },
                    state: { type: String, trim: true },
                    postalCode: { type: String, required: true, trim: true },
                    country: { type: String, required: true, default: 'India' },
                },
                { _id: false, id: false },
            ),
            immutable: true,
        },
        deliveryTracking: {
            carrier: { type: String, trim: true },
            trackingNumber: { type: String, trim: true },
            trackingUrl: { type: String, trim: true },
            dispatchedAt: { type: Date },
        },
        couponSnapshot: {
            type: new Schema(
                {
                    couponId: { type: Schema.Types.ObjectId, ref: 'Coupon' },
                    code: { type: String, required: true, uppercase: true, trim: true },
                    discountType: { type: String, enum: ['percentage', 'fixed'], required: true },
                    discountValue: { type: Number, required: true, min: 0 },
                },
                { _id: false, id: false },
            ),
            immutable: true,
        },
        priceSnapshot: {
            type: new Schema(
                {
                    currency: { type: String, enum: ['INR'], default: 'INR', required: true },
                    unitPricePaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
                    subtotalPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
                    discountPaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
                    deliveryChargePaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
                    platformFeePaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
                    totalPaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
                    advancePaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
                    balancePaise: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
                },
                { _id: false, id: false },
            ),
            required: true,
            immutable: true,
        },
        advanceExpiresAt: { type: Date, immutable: true },
        expiryFailures: Number,
        expiryRetryAt: Date,
        state: { type: String, enum: ORDER_STATES, default: 'PENDING_ADVANCE', required: true },
        stateHistory: { type: [OrderHistorySchema], default: [] },
    },
    { timestamps: true, minimize: false, optimisticConcurrency: true },
);

OrderSchema.index({createdAt:-1,'productSnapshot.productId':1});
OrderSchema.index({userId:1,state:1,reviewedAt:1,createdAt:-1,_id:-1});
OrderSchema.index({customerId:1,_id:1});
OrderSchema.index({ userId: 1, createdAt: -1 });
OrderSchema.index(
    { userId: 1, idempotencyKey: 1 },
    { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);
OrderSchema.index({ paymentStatus: 1, createdAt: -1, _id: -1 });
OrderSchema.index({ state: 1, createdAt: -1 });
OrderSchema.index({ state: 1, advanceExpiresAt: 1, _id: 1 },
    { partialFilterExpression: { state: 'PENDING_ADVANCE', advanceExpiresAt: { $exists: true } } });
OrderSchema.index({ customerId: 1, createdAt: -1 });

OrderSchema.methods.isOwnedBy = function (this: IOrder, userId: string | mongoose.Types.ObjectId) {
    return this.userId.toString() === userId.toString();
};

OrderSchema.pre('validate', function (this: IOrder) {
    if (this.isNew && !this.orderNumber) {
        const period = new Date().toISOString().slice(0, 7).replace('-', '');
        this.orderNumber = `AFA-${period}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    }
    if (this.isNew && !this.trackingToken) this.trackingToken = crypto.randomBytes(16).toString('hex');

    const price = this.priceSnapshot;
    if (price) {
        const expectedTotal =
            price.subtotalPaise - price.discountPaise + price.deliveryChargePaise + price.platformFeePaise;
        const expectedSubtotal = price.unitPricePaise * this.quantity;
        if (price.unitPricePaise !== this.productSnapshot.unitPricePaise) {
            this.invalidate('priceSnapshot.unitPricePaise', 'Product and price snapshots must use the same unit price');
        }
        if (price.subtotalPaise !== expectedSubtotal) {
            this.invalidate('priceSnapshot.subtotalPaise', 'Subtotal must equal unit price multiplied by quantity');
        }
        if (price.discountPaise > price.subtotalPaise) {
            this.invalidate('priceSnapshot.discountPaise', 'Discount cannot exceed the order subtotal');
        }
        if (expectedTotal !== price.totalPaise)
            this.invalidate('priceSnapshot.totalPaise', 'Price snapshot components must equal totalPaise');
        if (price.advancePaise > price.totalPaise)
            this.invalidate('priceSnapshot.advancePaise', 'Advance cannot exceed the order total');
        if (price.balancePaise !== price.totalPaise - price.advancePaise) {
            this.invalidate('priceSnapshot.balancePaise', 'Balance must equal total minus advance');
        }
    }

    if (this.fulfillmentMode === 'courier' && !this.shippingAddress) {
        this.invalidate('shippingAddress', 'Courier orders require a shipping address');
    }
    if (this.isNew && this.stateHistory.length === 0 && this.state) {
        this.stateHistory.push({
            toState: this.state,
            actorType: 'customer',
            actorId: this.userId,
            occurredAt: new Date(),
        });
    }
});

OrderSchema.pre('save', async function () {
    if (this.isNew) refreshSummary(this, 0);
    else if (this.isModified('state'))
        refreshSummary(
            this,
            await ledger({ orderId: this._id }, this.$session() ?? undefined),
        );
    if (!this.isNew && this.isModified('state')) {
        this.pendingMilestones.push({ queuedAt: new Date(), state: this.state, sequence: this.stateHistory.length });
    }
});

import { queueUpdate } from '../services/updates';
OrderSchema.pre('save', function () {
    queueUpdate(this);
});
export default mongoose.model<IOrder>('Order', OrderSchema);
