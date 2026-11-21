import mongoose, { Document, Schema } from 'mongoose';

export type PaymentStatus = 'pending' | 'verified' | 'failed' | 'refunded' | 'Pending' | 'Success' | 'Failed';
export type PaymentPurpose = 'advance' | 'balance' | 'delivery' | 'full';
export type OfflinePaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer';

export interface IPayment extends Document {
    orderId?: mongoose.Types.ObjectId;
    enquiryId?: mongoose.Types.ObjectId;
    userId?: mongoose.Types.ObjectId;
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
    expiresAt?: Date;
    recordedBy?: mongoose.Types.ObjectId;
}

const PaymentSchema = new Schema<IPayment>({
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', immutable: true },
    enquiryId: { type: Schema.Types.ObjectId, ref: 'Enquiry', immutable: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', immutable: true },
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
    expiresAt: { type: Date },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

PaymentSchema.index({ orderId: 1, status: 1, createdAt: -1 });
PaymentSchema.index({ enquiryId: 1, status: 1, createdAt: -1 });

PaymentSchema.pre('validate', function (this: IPayment) {
    if (!this.orderId && !this.enquiryId) {
        this.invalidate('orderId', 'A payment must reference an order or a legacy enquiry');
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
