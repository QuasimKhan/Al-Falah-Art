import mongoose, { Document, Schema } from 'mongoose';

export type CouponDiscountType = 'percentage' | 'fixed';

export interface ICoupon extends Document {
    code: string;
    discountType: CouponDiscountType;
    /** Percentage points for percentage coupons; paise for fixed coupons. */
    discountValue: number;
    minimumSubtotalPaise: number;
    maximumDiscountPaise?: number;
    validFrom: Date;
    validUntil: Date;
    isActive: boolean;
    maxRedemptions?: number;
    redemptionCount: number;
    createdAt: Date;
    updatedAt: Date;
}

export const CouponSchema = new Schema<ICoupon>({
    code: {
        type: String,
        required: true,
        unique: true,
        uppercase: true,
        trim: true,
        minlength: 2,
        maxlength: 32,
        match: /^[A-Z0-9_-]+$/,
    },
    discountType: { type: String, enum: ['percentage', 'fixed'], required: true },
    discountValue: {
        type: Number,
        required: true,
        min: 0,
    },
    minimumSubtotalPaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    maximumDiscountPaise: { type: Number, min: 1, validate: Number.isSafeInteger },
    validFrom: { type: Date, required: true },
    validUntil: { type: Date, required: true },
    isActive: { type: Boolean, default: true, required: true },
    maxRedemptions: { type: Number, min: 1, validate: Number.isSafeInteger },
    redemptionCount: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
}, { timestamps: true });

CouponSchema.index({ createdAt: -1, _id: -1 });
CouponSchema.index({ isActive: 1, validFrom: 1, validUntil: 1 });

CouponSchema.pre('validate', function (this: ICoupon) {
    if (this.discountType === 'percentage' && !(this.discountValue > 0 && this.discountValue <= 100)) {
        this.invalidate('discountValue', 'Percentage discount must be greater than 0 and at most 100');
    }
    if (this.discountType === 'fixed' && !(Number.isSafeInteger(this.discountValue) && this.discountValue > 0)) {
        this.invalidate('discountValue', 'Fixed discounts must be positive paise integers');
    }
    if (this.validFrom && this.validUntil && this.validUntil <= this.validFrom) {
        this.invalidate('validUntil', 'Coupon expiration must be after its start date');
    }
    if (this.maxRedemptions !== undefined && this.redemptionCount > this.maxRedemptions) {
        this.invalidate('redemptionCount', 'Redemption count cannot exceed the configured limit');
    }
    if (this.discountType !== 'percentage' && this.maximumDiscountPaise !== undefined) {
        this.invalidate('maximumDiscountPaise', 'Maximum discount cap applies only to percentage coupons');
    }
});

export default mongoose.model<ICoupon>('Coupon', CouponSchema);
