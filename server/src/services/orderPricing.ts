import { priceVariant, promises } from './variants';
import { createHash } from 'node:crypto';
import type { Quote, SizeChoice } from '../../../shared/print';
import Product from '../models/Product';
import Coupon from '../models/Coupon';
import mongoose from 'mongoose';
import { getSiteSettingsSingleton } from '../models/SiteSettings';
import { AppError } from '../utils/AppError';

type PriceProduct = {
    isActive: boolean;
    pricingSlabs: Array<{ minQty: number; maxQty?: number | null; unitPricePaise?: number; pricePerUnit?: number }>;
    shippingWeightGrams?: number;
};

type PriceCoupon = {
    code: string;
    isActive: boolean;
    discountType: 'percentage' | 'fixed';
    discountValue: number;
    minimumSubtotalPaise: number;
    maximumDiscountPaise?: number;
    validFrom: Date;
    validUntil: Date;
    maxRedemptions?: number;
    redemptionCount: number;
};

type PriceSettings = {
    deliveryChargeMode: 'flat' | 'weight';
    flatDeliveryChargePaise: number;
    weightRatePaisePerKg?: number;
    minimumDeliveryChargePaise: number;
    maximumDeliveryChargePaise?: number;
    advancePaymentPercent: number;
};

export interface OrderPriceEstimate extends Quote {
    product: Awaited<ReturnType<typeof Product.findById>>;
    quantity: number;
    couponSnapshot?: { code: string; discountType: 'percentage' | 'fixed'; discountValue: number };
    shippingWeightGrams?: number;
}

export interface CalculatedOrderPrice extends Omit<OrderPriceEstimate, 'product'> {}

/** Pure pricing rules shared by estimate and order creation and covered without a live database. */
export function calculateOrderPrice(input: {
    product: PriceProduct;
    quantity: number;
    fulfillmentMode: 'pickup' | 'courier';
    coupon?: PriceCoupon;
    settings: PriceSettings;
    now?: Date;
}): CalculatedOrderPrice {
    const { product, quantity, fulfillmentMode, settings } = input;
    if (!product.isActive) throw new AppError('Product is unavailable', 404);
    const slab = product.pricingSlabs.find(
        (item) => quantity >= item.minQty && (item.maxQty == null || quantity <= item.maxQty),
    );
    if (!slab) throw new AppError('No price is configured for this quantity', 400);
    const unitPricePaise = slab.unitPricePaise ?? Math.round((slab.pricePerUnit ?? 0) * 100);
    if (!Number.isSafeInteger(unitPricePaise) || unitPricePaise < 0)
        throw new AppError('Product pricing is invalid', 500);
    const subtotalPaise = unitPricePaise * quantity;
    if (!Number.isSafeInteger(subtotalPaise)) throw new AppError('Order amount is too large', 400);

    let discountPaise = 0;
    let couponSnapshot: OrderPriceEstimate['couponSnapshot'];
    if (input.coupon) {
        const coupon = input.coupon;
        const now = input.now ?? new Date();
        if (
            !coupon.isActive ||
            coupon.validFrom > now ||
            coupon.validUntil <= now ||
            (coupon.maxRedemptions !== undefined && coupon.redemptionCount >= coupon.maxRedemptions)
        ) {
            throw new AppError('Coupon is invalid, expired, or fully redeemed', 400);
        }
        if (subtotalPaise < coupon.minimumSubtotalPaise)
            throw new AppError('Order does not meet this coupon’s minimum value', 400);
        discountPaise =
            coupon.discountType === 'fixed'
                ? coupon.discountValue
                : Math.round((subtotalPaise * coupon.discountValue) / 100);
        if (coupon.maximumDiscountPaise !== undefined)
            discountPaise = Math.min(discountPaise, coupon.maximumDiscountPaise);
        discountPaise = Math.min(discountPaise, subtotalPaise);
        couponSnapshot = { code: coupon.code, discountType: coupon.discountType, discountValue: coupon.discountValue };
    }

    let deliveryChargePaise = 0;
    if (fulfillmentMode === 'courier') {
        if (settings.deliveryChargeMode === 'weight') {
            if (!product.shippingWeightGrams)
                throw new AppError('This product needs a shipping weight before courier delivery can be priced', 400);
            deliveryChargePaise = Math.ceil(
                ((product.shippingWeightGrams * quantity) / 1000) * (settings.weightRatePaisePerKg ?? 0),
            );
        } else {
            deliveryChargePaise = settings.flatDeliveryChargePaise;
        }
        deliveryChargePaise = Math.max(deliveryChargePaise, settings.minimumDeliveryChargePaise);
        if (settings.maximumDeliveryChargePaise !== undefined)
            deliveryChargePaise = Math.min(deliveryChargePaise, settings.maximumDeliveryChargePaise);
    }

    const platformFeePaise = 0;
    const totalPaise = subtotalPaise - discountPaise + deliveryChargePaise + platformFeePaise;
    if (!Number.isSafeInteger(totalPaise) || totalPaise < 0) throw new AppError('Order amount is too large', 400);
    const advancePaise = Math.min(totalPaise, Math.round((totalPaise * settings.advancePaymentPercent) / 100));
    return {
        quantity,
        unitPricePaise,
        subtotalPaise,
        discountPaise,
        deliveryChargePaise,
        platformFeePaise,
        totalPaise,
        advancePaise,
        balancePaise: totalPaise - advancePaise,
        couponSnapshot,
        shippingWeightGrams: product.shippingWeightGrams,
    };
}

export async function estimateOrderPrice(input: {
    choice?: SizeChoice;
    productId: string;
    quantity: unknown;
    fulfillmentMode: unknown;
    couponCode?: unknown;
}) {
    if (!mongoose.Types.ObjectId.isValid(input.productId)) throw new AppError('Choose a valid product', 400);
    const quantity = Number(input.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1_000_000)
        throw new AppError('Quantity must be a whole number between 1 and 1,000,000', 400);
    if (input.fulfillmentMode !== 'pickup' && input.fulfillmentMode !== 'courier')
        throw new AppError('Choose pickup or courier delivery', 400);
    if (input.couponCode !== undefined && typeof input.couponCode !== 'string')
        throw new AppError('Coupon code must be text', 400);

    const product = await Product.findById(input.productId);
    if (!product || !product.isActive) throw new AppError('Product is unavailable', 404);
    let coupon: PriceCoupon | undefined;
    if (input.couponCode?.trim()) {
        coupon =
            ((await Coupon.findOne({ code: input.couponCode.trim().toUpperCase() }).lean()) as PriceCoupon | null) ??
            undefined;
        if (!coupon) throw new AppError('Coupon is invalid, expired, or fully redeemed', 400);
    }
    const settings = await getSiteSettingsSingleton();
    const chosen = priceVariant(product.variants, product.customSizing, input.choice, quantity);
    const priced = chosen
        ? {
              isActive: product.isActive,
              shippingWeightGrams: product.shippingWeightGrams,
              pricingSlabs: [{ minQty: 1, maxQty: null, unitPricePaise: chosen.unitPricePaise }],
          }
        : product;
    const result = {
        ...calculateOrderPrice({ product: priced, quantity, fulfillmentMode: input.fulfillmentMode, coupon, settings }),
        printChoice: chosen?.printChoice,
        ...promises(
            product.estimatedDays ?? settings.processingDays,
            settings.deliveryDays,
            input.fulfillmentMode === 'courier',
        ),
    };
    const revision = createHash('sha256')
        .update(JSON.stringify([product.id, product.updatedAt, settings.updatedAt, input.fulfillmentMode, result]))
        .digest('hex');
    return { product, settingsAt: settings.updatedAt, revision, ...result };
}
