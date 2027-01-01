import type { ClientSession } from 'mongoose';
import Coupon from '../models/Coupon';
import { evaluateCouponEligibility } from './catalogAdminContract';
import type { CalculatedOrderPrice } from './orderPricing';
import { AppError } from '../utils/AppError';

// Only call inside the transaction that inserts a new job, after checking replay.
export async function reserveCoupon(estimate: CalculatedOrderPrice, session: ClientSession) {
    if (estimate.couponSnapshot) {
        const now = new Date();
        const coupon = await Coupon.findOne({
            code: estimate.couponSnapshot.code,
            isActive: true,
            validFrom: { $lte: now },
            validUntil: { $gt: now },
            minimumSubtotalPaise: { $lte: estimate.subtotalPaise },
            discountType: estimate.couponSnapshot.discountType,
            discountValue: estimate.couponSnapshot.discountValue,
        }).session(session);
        const eligibility = coupon && evaluateCouponEligibility(coupon, estimate.subtotalPaise, now);
        if (!coupon || !eligibility?.eligible || eligibility.discountPaise !== estimate.discountPaise - (estimate.promotionDiscountPaise??0)) {
            throw new AppError('Coupon is no longer available. Recalculate the order total.', 409);
        }
        const couponId = coupon._id;
        const countCondition =
            coupon.maxRedemptions === undefined
                ? coupon.redemptionCount
                : { $lt: coupon.maxRedemptions, $eq: coupon.redemptionCount };
        const update = await Coupon.updateOne(
            {
                _id: coupon._id,
                isActive: true,
                validFrom: { $lte: now },
                validUntil: { $gt: now },
                redemptionCount: countCondition,
            },
            { $inc: { redemptionCount: 1 } },
            { session },
        );
        if (update.modifiedCount !== 1) throw new AppError('Coupon redemption limit has been reached', 409);
        return couponId;
    }
}
