import {promote} from './promotions';
import {feeSchedule} from './fees';
import { requireAvailableStock } from './stockKeys';
import { checkedPaise, legacyRupees, percentageOf, slabPrice } from './money';
import { evaluateCouponEligibility } from './catalogAdminContract';
import { priceVariant, promises } from './variants';
import { createHash } from 'node:crypto';
import type { Quote, SizeChoice } from '../../../shared/print';
import Product from '../models/Product';
import Coupon from '../models/Coupon';
import mongoose from 'mongoose';
import { readQuoteSettings } from '../models/SiteSettings';
import { AppError, QuoteChanged } from '../utils/AppError';

type PriceProduct = {
    compareAtPaise?:number; offerLabel?:Quote['offerLabel'];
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
    feeConfig?:import('../../../shared/print').FeeConfig;
    updatedAt?:Date;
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
    offlineBalance?:boolean;
    now?: Date;
}): CalculatedOrderPrice {
    const { product, quantity, fulfillmentMode, settings } = input;
    if (input.offlineBalance && fulfillmentMode !== 'pickup')
        throw new AppError('Counter payment requires shop pickup', 400);
    if (!product.isActive) throw new AppError('Product is unavailable', 404);
    const slab = product.pricingSlabs.find(
        (item) => quantity >= item.minQty && (item.maxQty == null || quantity <= item.maxQty),
    );
    if (!slab) throw new AppError('No price is configured for this quantity', 400);
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new AppError('Invalid quantity', 400);
    const unitPricePaise = slabPrice(slab);
    const subtotalPaise = checkedPaise(unitPricePaise * quantity);

    let discountPaise = 0;
    let couponSnapshot: OrderPriceEstimate['couponSnapshot'];
    if (input.coupon) {
        const coupon = input.coupon;
        const result = evaluateCouponEligibility(coupon, subtotalPaise, input.now);
        if (!result.eligible) {
            if (result.reason === 'minimum_not_met')
                throw new AppError('Order does not meet this coupon’s minimum value', 400);
            throw new AppError('Coupon is invalid, expired, or fully redeemed', 400);
        }
        discountPaise = result.discountPaise;
        couponSnapshot = { code: coupon.code, discountType: coupon.discountType, discountValue: coupon.discountValue };
    }

    let deliveryChargePaise = 0;
    if (fulfillmentMode === 'courier') {
        if (settings.deliveryChargeMode === 'weight') {
            const grams = product.shippingWeightGrams;
            const rate = settings.weightRatePaisePerKg;
            if (!grams || !Number.isSafeInteger(grams) || grams < 0)
                throw new AppError('This product needs a shipping weight before courier delivery can be priced', 400);
            if (rate == null) throw new AppError('A weight-based delivery rate is required', 400);
            const shipment = BigInt(grams) * BigInt(quantity) * BigInt(checkedPaise(rate));
            deliveryChargePaise = checkedPaise(Number((shipment + 999n) / 1000n));
        } else {
            deliveryChargePaise = checkedPaise(settings.flatDeliveryChargePaise);
        }
        const minimum = checkedPaise(settings.minimumDeliveryChargePaise);
        const maximum = checkedPaise(settings.maximumDeliveryChargePaise ?? Number.MAX_SAFE_INTEGER);
        if (minimum > maximum) throw new AppError('Invalid delivery charge limits', 400);
        deliveryChargePaise = Math.min(maximum, Math.max(minimum, deliveryChargePaise));
    }

    return {
        ...(product.compareAtPaise && product.compareAtPaise>unitPricePaise ?
            {compareAtPaise:product.compareAtPaise,offerLabel:product.offerLabel}:{}),
        quantity,unitPricePaise,subtotalPaise,discountPaise,deliveryChargePaise,
        ...feeSchedule(subtotalPaise,discountPaise,deliveryChargePaise,settings,input.offlineBalance),
        couponSnapshot,
        shippingWeightGrams: product.shippingWeightGrams,
    };
}

// New legacy snapshots differ only in units. Never reprice an existing receipt.
export function enquiryPrice(quote: CalculatedOrderPrice) {
    return {
        unitPrice: legacyRupees(quote.unitPricePaise),
        subtotal: legacyRupees(quote.subtotalPaise),
        discount: legacyRupees(quote.discountPaise),
        deliveryCharge: legacyRupees(quote.deliveryChargePaise),
        platformFee: legacyRupees(quote.platformFeePaise),
        totalPayable: legacyRupees(quote.totalPaise),
        advanceRequired: legacyRupees(quote.advancePaise),
    };
}

function settingsVersion(settings: Awaited<ReturnType<typeof readQuoteSettings>>) {
    return settings.updatedAt?.toISOString() ?? 'default:' + settings.flatDeliveryChargePaise;
}

export async function confirmQuoteSettings(expected: string, session: mongoose.ClientSession) {
    const current = await readQuoteSettings(session);
    if (settingsVersion(current) !== expected) throw new AppError('Shop terms changed. Review the updated quote.', 409);
    return current;
}

export async function estimateOrderPrice(input: {
    offlineBalance?:boolean;
    deferPromotion?:boolean;
    buyer?:string;
    choice?: SizeChoice;
    stockVariant?: unknown;
    productId: string;
    quantity: unknown;
    fulfillmentMode: unknown;
    couponCode?: unknown;
}) {
    if (!mongoose.Types.ObjectId.isValid(input.productId)) throw new AppError('Choose a valid product', 400);
    if (typeof input.quantity !== 'number' && (typeof input.quantity !== 'string' || !/^\d+$/.test(input.quantity.trim())))
        throw new AppError('Enter a whole quantity', 400);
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
    const settings = await readQuoteSettings();
    if (product.fulfillmentType==='READY_TO_SHIP' && input.choice) throw new AppError('Print sizes are unavailable',400);
    const chosen = priceVariant(product.variants, product.customSizing, input.choice, quantity);
    if (input.stockVariant !== undefined &&
        (typeof input.stockVariant !== 'string' || !input.stockVariant.trim() || input.stockVariant.length > 64))
        throw new AppError('Choose an available stock name', 400);
    const stock = chosen?.printChoice.stockKey ?? (input.stockVariant as string | undefined)?.trim().toLowerCase();
    if (stock) await requireAvailableStock(product._id, stock, quantity);
    const priced = chosen
        ? {
              compareAtPaise:product.compareAtPaise,offerLabel:product.offerLabel,
              isActive: product.isActive,
              shippingWeightGrams: product.shippingWeightGrams,
              pricingSlabs: [{ minQty: 1, maxQty: null, unitPricePaise: chosen.unitPricePaise }],
          }
        : product;
    const result = {
        ...calculateOrderPrice({ product: priced, quantity, fulfillmentMode: input.fulfillmentMode, coupon, settings, offlineBalance:input.offlineBalance }),
        printChoice: chosen?.printChoice,
        ...promises(
            product.estimatedDays ?? settings.processingDays,
            settings.deliveryDays,
            input.fulfillmentMode === 'courier',
        ),
    };
    const revision = createHash('sha256')
        .update(JSON.stringify([product.id,product.fulfillmentType, product.categoryId, product.designSourcePolicy, product.briefType,
            product.printSpecificationOptions, settingsVersion(settings), input.fulfillmentMode,
            stock ?? 'default', input.choice?.variantId, input.choice?.width, input.choice?.height, input.choice?.unit, result]))
        .digest('hex');
    const quote={product,settingsAt:settingsVersion(settings),revision,...result};
    if(!input.deferPromotion)await promote([quote],settings,input.buyer);
    return quote;
}

export function requireQuote(input: Record<string, unknown>, quote: CalculatedOrderPrice & { revision: string },
    compatibilityUntil?: string, now = Date.now()) {
    const matches = (value: unknown, expected: number) =>
        (typeof value === 'number' || (typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value))) &&
        Number.isSafeInteger(Number(value)) && Number(value) === expected;
    const legacy = input.expectedRevision === undefined && !quote.printChoice &&
        !!compatibilityUntil && Date.parse(compatibilityUntil) > now;
    if ((!legacy && input.expectedRevision !== quote.revision) ||
        !matches(input.expectedTotalPaise, quote.totalPaise) || !matches(input.expectedAdvancePaise, quote.advancePaise)) {
        const { revision, totalPaise, advancePaise, balancePaise, discountPaise, deliveryChargePaise } = quote;
        throw new QuoteChanged({ revision, totalPaise, advancePaise, balancePaise, discountPaise, deliveryChargePaise });
    }
}
