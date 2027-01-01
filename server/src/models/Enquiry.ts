import { financialFields, ledger, refreshSummary, type FinancialFields } from '../services/finance';
import mongoose, { Schema, Document } from 'mongoose';
import crypto from 'crypto';

export const ENQUIRY_STATES = [
    'Submitted',
    'Under Review',
    'Revision Requested',
    'Revised by Customer',
    'Content/Design Approved',
    'Awaiting Payment',
    'Payment Confirmed',
    'In Production',
    'Ready for Pickup',
    'Out for Delivery',
    'Completed',
    'Cancelled',
] as const;

export interface IPricingSnapshot {
    unitPrice: number;
    subtotal: number;
    discount: number;
    deliveryCharge: number;
    platformFee: number;
    totalPayable: number;
    advanceRequired: number;
}

export type PrivateFile = { storageKey: string; mimeType: string };
const PrivateFileSchema = new Schema(
    { storageKey: { type: String, required: true }, mimeType: { type: String, required: true } },
    { _id: false },
);

export interface IEnquiry extends Document, FinancialFields {
    submittedBy?: mongoose.Types.ObjectId;
    idempotencyKey?: string;
    requestFingerprint?: string;
    couponSnapshot?: { couponId: mongoose.Types.ObjectId; code: string; discountType: string; discountValue: number };
    customerId: mongoose.Types.ObjectId;
    productId: mongoose.Types.ObjectId;
    designId?: mongoose.Types.ObjectId;
    type: 'Wedding Card' | 'Poster/Banner' | 'General';

    // Order specifics
    quantity: number;
    deliveryMode: 'Pickup' | 'Delivery';
    feeBreakdownSnapshot?:import('../../../shared/print').FeeSnapshot;
    pricingSnapshot: IPricingSnapshot;

    // Content
    formData: any;
    formSchemaSnapshot?: { version: number; fields: unknown[] };
    attachments: string[];
    privateFiles?: PrivateFile[];
    privateProof?: PrivateFile;
    proofVersion?: number;
    revisionNote?: string;
    proofHistory?: Array<{ version: number; file?: PrivateFile; url?: string; note?: string; replacedAt: Date }>;
    adminNotes?: string;
    designProofUrl?: string; // Uploaded by admin for approval

    createdAt: Date;
    stages?: { status: string; at: Date }[];
    status: string;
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
}

const EnquirySchema = new Schema(
    {
        ...financialFields,
        submittedBy: { type: Schema.Types.ObjectId, ref: 'User', immutable: true },
        idempotencyKey: { type: String, immutable: true },
        requestFingerprint: { type: String, immutable: true },
        couponSnapshot: { type: Schema.Types.Mixed, immutable: true },
        settlementRevision: { type: Number, default: 0 },
        customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
        productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
        designId: { type: Schema.Types.ObjectId, ref: 'DesignSample' },
        type: { type: String, enum: ['Wedding Card', 'Poster/Banner', 'General'], required: true },

        quantity: { type: Number, required: true, min: 1 },
        deliveryMode: { type: String, enum: ['Pickup', 'Delivery'], required: true },

        // Snapshot ensures historical integrity
        feeBreakdownSnapshot: { type: Schema.Types.Mixed, immutable: true },
        pricingSnapshot: {
            unitPrice: { type: Number, required: true },
            subtotal: { type: Number, required: true },
            discount: { type: Number, default: 0 },
            deliveryCharge: { type: Number, default: 0 },
            platformFee: { type: Number, default: 0 },
            totalPayable: { type: Number, required: true },
            advanceRequired: { type: Number, required: true },
        },

        formData: { type: Schema.Types.Mixed, required: true },
        formSchemaSnapshot: {
            type: new Schema(
                {
                    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
                    fields: { type: [Schema.Types.Mixed], default: [], immutable: true },
                },
                { _id: false, id: false },
            ),
            immutable: true,
        },
        attachments: [{ type: String }],
        privateFiles: { type: [PrivateFileSchema], default: undefined },
        privateProof: { type: PrivateFileSchema, default: undefined },
        proofVersion: { type: Number, min: 1, validate: Number.isSafeInteger },
        revisionNote: { type: String, maxlength: 2000 },
        proofHistory: { type: [new Schema({
            version: Number, file: PrivateFileSchema, url: String, note: String, replacedAt: Date,
        }, { _id: false })], default: undefined },
        adminNotes: { type: String },
        designProofUrl: { type: String },

        stages: { type: [{ status: String, at: Date }], default: [] },
        status: {
            type: String,
            enum: ENQUIRY_STATES,
            default: 'Submitted',
        },
        estimatedReadyDate: String,
        estimatedDeliveryDate: String,
        dateChanges: { type: [Schema.Types.Mixed], default: undefined },
        printChoice: { type: Schema.Types.Mixed, immutable: true },
        recordSnapshot: { type: Schema.Types.Mixed, immutable: true },
        queuedUpdates: { type: [Schema.Types.Mixed], default: [] },
        trackingRenewals: { type: [new Schema({
            actor: { type: String, required: true }, at: Date, version: Number,
        }, { _id: false })], default: undefined, select: false },
        trackingToken: { type: String, unique: true },
    },
    { timestamps: true, optimisticConcurrency: true, minimize: false },
);

EnquirySchema.index({ submittedBy: 1, idempotencyKey: 1 }, {
    unique: true, partialFilterExpression: { submittedBy: { $exists: true }, idempotencyKey: { $type: 'string' } },
});

EnquirySchema.pre<IEnquiry>('save', async function () {
    if (this.isNew) refreshSummary(this, 0);
    else if (this.isModified('status'))
        refreshSummary(
            this,
            await ledger({ enquiryId: this._id }, this.$session() ?? undefined),
        );
    if (this.isNew || this.isModified('status')) this.stages?.push({ status: this.status, at: new Date() });
    if (!this.trackingToken) {
        this.trackingToken = crypto.randomBytes(24).toString('hex');
    }
});

import { queueUpdate } from '../services/updates';
EnquirySchema.pre<IEnquiry>('save', function () {
    queueUpdate(this);
});
export default mongoose.model<IEnquiry>('Enquiry', EnquirySchema);
