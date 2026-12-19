import { financialFields, ledger, refreshSummary, type FinancialFields } from '../services/finance';
import mongoose, { Schema, Document } from 'mongoose';
import crypto from 'crypto';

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
    customerId: mongoose.Types.ObjectId;
    productId: mongoose.Types.ObjectId;
    designId?: mongoose.Types.ObjectId;
    type: 'Wedding Card' | 'Poster/Banner' | 'General';

    // Order specifics
    quantity: number;
    deliveryMode: 'Pickup' | 'Delivery';
    pricingSnapshot: IPricingSnapshot;

    // Content
    formData: any;
    formSchemaSnapshot?: { version: number; fields: unknown[] };
    attachments: string[];
    privateFiles?: PrivateFile[];
    privateProof?: PrivateFile;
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
    queuedUpdates?: Array<{ key: string; title: string; paid: number; due: number }>;
    trackingToken: string;
}

const EnquirySchema = new Schema(
    {
        ...financialFields,
        settlementRevision: { type: Number, default: 0 },
        customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
        productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
        designId: { type: Schema.Types.ObjectId, ref: 'DesignSample' },
        type: { type: String, enum: ['Wedding Card', 'Poster/Banner', 'General'], required: true },

        quantity: { type: Number, required: true, min: 1 },
        deliveryMode: { type: String, enum: ['Pickup', 'Delivery'], required: true },

        // Snapshot ensures historical integrity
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
        adminNotes: { type: String },
        designProofUrl: { type: String },

        stages: { type: [{ status: String, at: Date }], default: [] },
        status: {
            type: String,
            enum: [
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
            ],
            default: 'Submitted',
        },
        estimatedReadyDate: String,
        estimatedDeliveryDate: String,
        dateChanges: { type: [Schema.Types.Mixed], default: undefined },
        printChoice: { type: Schema.Types.Mixed, immutable: true },
        recordSnapshot: { type: Schema.Types.Mixed, immutable: true },
        queuedUpdates: { type: [Schema.Types.Mixed], default: [] },
        trackingToken: { type: String, unique: true },
    },
    { timestamps: true, optimisticConcurrency: true, minimize: false },
);

EnquirySchema.pre<IEnquiry>('save', async function () {
    if (this.isNew) refreshSummary(this, 0);
    else if (this.isModified('status'))
        refreshSummary(
            this,
            this.amountPaid ?? (await ledger({ enquiryId: this._id }, this.$session() ?? undefined)).paid,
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
