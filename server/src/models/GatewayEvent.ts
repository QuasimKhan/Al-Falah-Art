import { Schema, model } from 'mongoose';

// Only signed event identifiers and settlement data are retained.
export default model(
    'GatewayEvent',
    new Schema(
        {
            eventId: { type: String, unique: true, required: true },
            attemptId: { type: Schema.Types.ObjectId, ref: 'Payment', index: true },
            captureKey: { type: String, unique: true, sparse: true },
            enquiryId: { type: Schema.Types.ObjectId, ref: 'Enquiry', index: true },
            kind: { type: String, required: true },
            gatewayOrderId: { type: String, required: true, index: true },
            paymentId: { type: String, index: true },
            orderId: { type: Schema.Types.ObjectId, ref: 'Order', index: true },
            amountPaise: Number,
            reason: String,
            outcome: { type: String, enum: ['recorded', 'settled', 'review', 'refunded'], required: true, index: true },
            resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
            resolvedAt: Date,
        },
        { timestamps: true },
    ),
);
