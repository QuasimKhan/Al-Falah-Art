import mongoose, { Document, Schema } from 'mongoose';

export type PaymentStatus = 'pending' | 'verified' | 'failed' | 'refunded' | 'Pending' | 'Success' | 'Failed';
export type PaymentPurpose = 'advance' | 'balance' | 'delivery' | 'full';
export type OfflinePaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer';

export interface Reversal {
    refundId: string;
    amountPaise: number;
    at: Date;
    outcome: 'review' | 'waive' | 'recollect' | 'cancellation';
    decidedBy?: mongoose.Types.ObjectId;
    decidedAt?: Date;
    reason?: string;
}

const ReversalSchema = new Schema<Reversal>({
    refundId: { type: String, required: true, immutable: true },
    amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    at: { type: Date, required: true, immutable: true },
    outcome: { type: String, required: true, enum: ['review', 'waive', 'recollect', 'cancellation'] },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    decidedAt: Date,
    reason: { type: String, maxlength: 500 },
}, { _id: false });

export interface IPayment extends Document {
    feeBreakdownSnapshot?:import('../../../shared/print').FeeSnapshot;
    createdAt: Date;
    verificationPending?: boolean;
    debitClaim?: 'checking' | 'review' | 'refunded';
    leaseUntil?: Date;
    checkAfter?: Date;
    pollClaim?: string;
    pollUntil?: Date;
    pollFailures?: number;
    pollError?: 'refund' | 'capture';
    orderId?: mongoose.Types.ObjectId;
    enquiryId?: mongoose.Types.ObjectId;
    userId?: mongoose.Types.ObjectId;
    idempotencyKey?: string;
    requestFingerprint?: string;
    customerId?: mongoose.Types.ObjectId;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpayEventId?: string;
    amountPaise?: number;
    /** Legacy rupee amount; retained only for historical enquiry payments. */
    amount?: number;
    currency: 'INR';
    status: PaymentStatus;
    purpose?: PaymentPurpose;
    type?: 'Advance' | 'Balance' | 'Full';
    provider: 'razorpay' | 'offline' | 'legacy';
    method?: 'razorpay' | OfflinePaymentMethod;
    verifiedAt?: Date;
    refundedAt?: Date;
    reversals?: Reversal[];
    refundIssue?: string;
    refundSignals?: string[];
    refundCheckAfter?: Date;
    expiresAt?: Date;
    recordedBy?: mongoose.Types.ObjectId;
}

const PaymentSchema = new Schema<IPayment>(
    {
        feeBreakdownSnapshot:{type:Schema.Types.Mixed,immutable:true},
        verificationPending: Boolean,
        debitClaim: { type: String, enum: ['checking', 'review', 'refunded'] },
        leaseUntil: Date,
        checkAfter: Date,
        pollClaim: String, pollUntil: Date, pollFailures: Number, pollError: String,
        orderId: { type: Schema.Types.ObjectId, ref: 'Order', immutable: true },
        enquiryId: { type: Schema.Types.ObjectId, ref: 'Enquiry', immutable: true },
        userId: { type: Schema.Types.ObjectId, ref: 'User', immutable: true },
        idempotencyKey: { type: String, trim: true, minlength: 8, maxlength: 128, immutable: true },
        requestFingerprint: { type: String, match: /^[a-f\d]{64}$/i, immutable: true },
        customerId: { type: Schema.Types.ObjectId, ref: 'Customer', immutable: true },
        razorpayOrderId: { type: String, trim: true, sparse: true, unique: true },
        razorpayPaymentId: { type: String, trim: true, sparse: true, unique: true },
        razorpayEventId: { type: String, trim: true, sparse: true, unique: true },
        amountPaise: { type: Number, min: 1, validate: Number.isSafeInteger, immutable: true },
        amount: { type: Number, min: 0 },
        currency: { type: String, enum: ['INR'], default: 'INR', required: true },
        status: {
            type: String,
            enum: ['pending', 'verified', 'failed', 'refunded', 'Pending', 'Success', 'Failed'],
            default: 'pending',
            required: true,
        },
        purpose: { type: String, enum: ['advance', 'balance', 'delivery', 'full'] },
        type: { type: String, enum: ['Advance', 'Balance', 'Full'] },
        provider: { type: String, enum: ['razorpay', 'offline', 'legacy'], default: 'razorpay', required: true },
        method: { type: String, enum: ['razorpay', 'cash', 'upi', 'card', 'bank_transfer'] },
        verifiedAt: { type: Date },
        refundedAt: Date,
        reversals: { type: [ReversalSchema], default: undefined },
        refundIssue: String,
        refundSignals: { type: [String], default: undefined },
        refundCheckAfter: Date,
        expiresAt: { type: Date },
        recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    },
    { timestamps: true },
);

PaymentSchema.index({status:1,verifiedAt:1});
PaymentSchema.index({status:1,refundedAt:1});
PaymentSchema.index({status:1,'reversals.at':1});
PaymentSchema.index({userId:1,createdAt:-1});
PaymentSchema.index({ 'reversals.refundId': 1 }, { unique: true, sparse: true });
PaymentSchema.index({ refundCheckAfter: 1, status: 1 });
PaymentSchema.index({ orderId: 1, status: 1, createdAt: -1 });
PaymentSchema.index({ enquiryId: 1, status: 1, createdAt: -1 });
PaymentSchema.index(
    { userId: 1, idempotencyKey: 1 },
    { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);
PaymentSchema.index(
    { orderId: 1, purpose: 1 },
    {
        unique: true,
        partialFilterExpression: {
            orderId: { $type: 'objectId' },
            purpose: { $type: 'string' },
            idempotencyKey: { $type: 'string' },
            status: 'pending',
            provider: 'razorpay',
        },
    },
);

PaymentSchema.index(
    { enquiryId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            enquiryId: { $type: 'objectId' },
            status: 'pending',
            provider: 'razorpay',
            purpose: { $type: 'string' },
        },
    },
);
PaymentSchema.index({ status: 1, checkAfter: 1 });
PaymentSchema.index({ debitClaim: 1, checkAfter: 1 }, { sparse: true });
PaymentSchema.pre('validate', function (this: IPayment) {
    if (Boolean(this.orderId) === Boolean(this.enquiryId)) {
        this.invalidate('orderId', 'A payment must reference exactly one order or legacy enquiry');
    }
    if (this.amountPaise === undefined && this.amount === undefined) {
        this.invalidate('amountPaise', 'A payment amount is required');
    }
    if (!this.purpose && this.type) {
        this.purpose = this.type.toLowerCase() as PaymentPurpose;
    }
    if (this.provider === 'offline' && (!this.recordedBy || !this.method || this.method === 'razorpay')) {
        this.invalidate('recordedBy', 'Offline payments require an administrator and an offline payment method');
    }
});

export const PaymentSchemaIndexes = PaymentSchema.indexes();

export default mongoose.model<IPayment>('Payment', PaymentSchema);
