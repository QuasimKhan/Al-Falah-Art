import mongoose, { Schema, Document } from 'mongoose';

export interface ICustomer extends Document {
    name: string;
    phone: string;
    emailOptIn?: boolean;
    consentedEmail?: string;
    consentedAt?: Date;
    withdrawnAt?: Date;
    consentSource?: string;
    email?: string;
    userId?: mongoose.Types.ObjectId;
    addresses: Array<{
        label?: string;
        recipientName: string;
        phone: string;
        addressLine1: string;
        addressLine2?: string;
        city: string;
        state?: string;
        postalCode: string;
        country: string;
        isDefault: boolean;
    }>;
    createdAt: Date;
    updatedAt: Date;
}

const CustomerAddressSchema = new Schema(
    {
        label: { type: String, trim: true, maxlength: 40 },
        recipientName: { type: String, required: true, trim: true, maxlength: 120 },
        phone: { type: String, required: true, trim: true, maxlength: 32 },
        addressLine1: { type: String, required: true, trim: true, maxlength: 180 },
        addressLine2: { type: String, trim: true, maxlength: 180 },
        city: { type: String, required: true, trim: true, maxlength: 100 },
        state: { type: String, trim: true, maxlength: 100 },
        postalCode: { type: String, required: true, trim: true, maxlength: 20 },
        country: { type: String, required: true, trim: true, default: 'India' },
        isDefault: { type: Boolean, default: false },
    },
    { _id: true },
);

const CustomerSchema = new Schema<ICustomer>(
    {
        name: {
            type: String,
            required: true,
        },
        phone: { type: String, required: true, unique: true, trim: true },
        emailOptIn: { type: Boolean, default: false },
        consentedEmail: String,
        consentedAt: Date,
        withdrawnAt: Date,
        consentSource: String,
        email: { type: String, lowercase: true, trim: true },
        userId: { type: Schema.Types.ObjectId, ref: 'User', sparse: true, unique: true, index: true },
        addresses: { type: [CustomerAddressSchema], default: [] },
    },
    { timestamps: true },
);

CustomerSchema.pre('save', function () {
    if (this.isModified('email') && this.consentedEmail !== this.email) this.emailOptIn = false;
});
CustomerSchema.index({ createdAt: -1, _id: -1 });
CustomerSchema.index({ name: 1 });
CustomerSchema.index({ email: 1 }, { sparse: true });

const Customer = mongoose.model<ICustomer>('Customer', CustomerSchema);

export default Customer;
