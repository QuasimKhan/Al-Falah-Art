import { z } from 'zod';
import { customFormSchema } from './customFormSchema';

const slug = z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u, 'Use letters, numbers, and hyphens in slugs');
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a MongoDB id');
const httpsUrl = z
    .string()
    .trim()
    .url()
    .refine((value) => value.toLowerCase().startsWith('https://'), 'Image URLs must use HTTPS');
const localizedText = z
    .object({
        en: z.string().trim().max(1000).optional(),
        hi: z.string().trim().max(1000).optional(),
        ur: z.string().trim().max(1000).optional(),
    })
    .strict();
const formSchema = customFormSchema;

const categoryFields = {
    briefType: z.enum(['Wedding Card', 'Poster/Banner', 'General']).optional(),
    name: z.string().trim().min(1).max(120),
    slug: slug.optional(),
    imageUrl: z.union([httpsUrl.refine((url) => url.length <= 2048), z.literal('')]).optional(),
    printFamily: z.enum(['card', 'poster_banner', 'custom_print', 'unclassified']).default('unclassified'),
    designSourcePolicy: z
        .enum(['admin_template_only', 'template_or_customer_artwork', 'studio_or_customer_artwork'])
        .nullable()
        .optional(),
    description: z.string().trim().max(3000).optional(),
    localizedName: localizedText.optional(),
    localizedDescription: localizedText.optional(),
    seoTitle: z.string().trim().max(160).optional(),
    seoDescription: z.string().trim().max(320).optional(),
    formSchemaVersion: z.number().int().min(1).optional(),
    formSchema: formSchema.optional(),
    isActive: z.boolean().default(true),
};
export const categoryCreateSchema = z.object(categoryFields).strict();
// Creation defaults must never overwrite omitted fields in partial updates.
export const categoryUpdateSchema = z
    .object({
        ...categoryFields,
        isActive: categoryFields.isActive.removeDefault(),
        printFamily: categoryFields.printFamily.removeDefault(),
    })
    .partial()
    .strict()
    .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

const pricingSlab = z
    .object({
        minQty: z.number().int().min(1),
        maxQty: z.number().int().min(1).nullable().optional(),
        unitPricePaise: z.number().int().min(0).optional(),
        pricePerUnit: z.number().min(0).optional(),
    })
    .strict()
    .refine(
        (value) => (value.unitPricePaise === undefined) !== (value.pricePerUnit === undefined),
        'Provide exactly one unit price',
    );
const pricingSlabs = z
    .array(pricingSlab)
    .min(1)
    .max(50)
    .superRefine((slabs, context) => {
        const ordered = [...slabs].sort((left, right) => left.minQty - right.minQty);
        ordered.forEach((slab, index) => {
            if (slab.maxQty !== undefined && slab.maxQty !== null && slab.maxQty < slab.minQty) {
                context.addIssue({
                    code: 'custom',
                    path: [index, 'maxQty'],
                    message: 'maxQty must be at least minQty',
                });
            }
            const next = ordered[index + 1];
            if (next && (slab.maxQty === undefined || slab.maxQty === null || slab.maxQty >= next.minQty)) {
                context.addIssue({ code: 'custom', path: [index, 'maxQty'], message: 'Pricing ranges cannot overlap' });
            }
        });
    });
const printSpecificationOptions = z
    .object({
        dimensions: z
            .array(
                z
                    .object({
                        label: z.string().trim().min(1).max(100),
                        width: z.number().positive().max(100_000),
                        height: z.number().positive().max(100_000),
                        unit: z.enum(['mm', 'cm', 'in']),
                    })
                    .strict(),
            )
            .max(50),
        paperGsmOptions: z.array(z.number().int().min(1).max(2000)).max(50),
        finishes: z.array(z.string().trim().min(1).max(100)).max(50),
        bleedOptionsMm: z.array(z.number().int().min(0).max(100)).max(20),
        minimumImageResolutionPx: z
            .object({
                width: z.number().int().min(1).max(100_000),
                height: z.number().int().min(1).max(100_000),
            })
            .strict()
            .optional(),
    })
    .strict();
const positive = z
    .number()
    .min(0.01)
    .max(10000)
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use at most two decimal places');
const short = z.string().trim().max(80);
const variant = z
    .object({
        id: short.min(1),
        label: short.min(1),
        reference: short.min(1),
        width: positive,
        height: positive,
        unit: z.enum(['inch', 'ft']),
        quality: short.optional(),
        gsm: z.number().int().positive().max(5000).optional(),
        backing: short.optional(),
        finish: short.optional(),
        color: short.optional(),
        stockKey: short.min(1).max(64).toLowerCase(),
        sharedRatesFrom: short.optional(),
        tiers: pricingSlabs.refine(
            (rows) => rows.every((row) => Number.isSafeInteger(row.unitPricePaise)),
            'Enter a price for each tier',
        ),
    })
    .strict();
const productFields = {
    estimatedDays: z.number().int().min(0).max(365).nullable().optional(),
    formSchema: formSchema.nullable().optional(),
    gallery: z.array(httpsUrl).max(12).optional(),
    variants: z
        .array(variant)
        .max(100)
        .refine(
            (rows) =>
                new Set(rows.map((r) => r.id)).size === rows.length &&
                rows.every(
                    (r) =>
                        !r.sharedRatesFrom ||
                        rows.some(
                            (s) =>
                                s.id === r.sharedRatesFrom &&
                                !s.sharedRatesFrom &&
                                s.width === r.width &&
                                s.height === r.height &&
                                s.unit === r.unit,
                        ),
                ),
            'Choose a distinct option and an existing size price list',
        )
        .optional(),
    customSizing: z
        .object({
            method: z.enum(['area', 'sheet']),
            minWidth: positive,
            maxWidth: positive,
            minHeight: positive,
            maxHeight: positive,
            rotate: z.boolean(),
        })
        .strict()
        .refine(
            (x) => x.minWidth <= x.maxWidth && x.minHeight <= x.maxHeight,
            'Minimum dimensions cannot exceed the maximum',
        )
        .nullable()
        .optional(),
    briefType: z.enum(['Wedding Card', 'Poster/Banner', 'General']).nullable().optional(),
    categoryId: objectId,
    name: z.string().trim().min(1).max(160),
    slug: slug.optional(),
    description: z.string().trim().max(5000).optional(),
    sizeLabel: z.string().trim().max(160).optional(),
    localizedName: localizedText.optional(),
    localizedDescription: localizedText.optional(),
    seoTitle: z.string().trim().max(160).optional(),
    seoDescription: z.string().trim().max(320).optional(),
    imageUrl: httpsUrl.optional(),
    shippingWeightGrams: z.number().int().min(1).optional(),
    designSourcePolicy: z
        .enum(['admin_template_only', 'template_or_customer_artwork', 'studio_or_customer_artwork'])
        .nullable()
        .optional(),
    printSpecificationOptions: printSpecificationOptions.optional(),
    pricingSlabs,
    isActive: z.boolean().default(true),
};
export const productCreateSchema = z.object(productFields).strict();
export const productUpdateSchema = z
    .object({ ...productFields, isActive: productFields.isActive.removeDefault() })
    .partial()
    .strict()
    .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

const templateFields = {
    productId: objectId,
    categoryId: objectId,
    code: z
        .string()
        .trim()
        .toUpperCase()
        .min(1)
        .max(64)
        .regex(/^[A-Z0-9_-]+$/),
    version: z.number().int().min(1),
    title: z.string().trim().min(1).max(160),
    previewUrl: httpsUrl,
    storageKey: z
        .string()
        .trim()
        .min(1)
        .max(500)
        .regex(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*(?:\.pdf)?$/),
    mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']),
    personalizationFields: z
        .array(
            z
                .object({
                    key: z
                        .string()
                        .trim()
                        .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
                    label: z.string().trim().min(1).max(120),
                    required: z.boolean().default(false),
                })
                .strict(),
        )
        .max(100)
        .default([]),
    isActive: z.boolean().default(true),
};
export const templateCreateSchema = z.object(templateFields).strict();
export const templateUpdateSchema = z
    .object({
        title: templateFields.title.optional(),
        previewUrl: templateFields.previewUrl.optional(),
        personalizationFields: templateFields.personalizationFields.removeDefault().optional(),
        isActive: templateFields.isActive.removeDefault().optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

export const inventoryAdjustmentSchema = z
    .object({
        productId: objectId,
        variantKey: z.string().trim().toLowerCase().min(1).max(64).default('default'),
        delta: z
            .number()
            .int()
            .safe()
            .refine((value) => value !== 0, 'Adjustment must be non-zero'),
        reason: z.string().trim().min(1).max(500),
        idempotencyKey: z.string().trim().min(8).max(128),
    })
    .strict();

const sampleFields = {
    productId: objectId.optional(),
    categoryId: objectId.optional(),
    slug: slug.optional(),
    title: z.string().trim().min(1).max(160),
    imageUrl: httpsUrl,
    description: z.string().trim().max(3000).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
    isActive: z.boolean().default(true),
};
export const sampleCreateSchema = z
    .object(sampleFields)
    .strict()
    .refine((value) => Boolean(value.productId || value.categoryId), 'A sample must belong to a product or category');
export const sampleUpdateSchema = z
    .object({
        ...sampleFields,
        isActive: sampleFields.isActive.removeDefault(),
        tags: sampleFields.tags.removeDefault(),
    })
    .partial()
    .strict()
    .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update');

const couponFields = {
    code: z
        .string()
        .trim()
        .toUpperCase()
        .min(2)
        .max(32)
        .regex(/^[A-Z0-9_-]+$/),
    discountType: z.enum(['percentage', 'fixed']),
    discountPercent: z.number().gt(0).max(100).optional(),
    discountPaise: z.number().int().min(1).optional(),
    minimumSubtotalPaise: z.number().int().min(0).optional(),
    maximumDiscountPaise: z.number().int().min(1).optional(),
    validFrom: z.coerce.date(),
    validUntil: z.coerce.date(),
    isActive: z.boolean().default(true),
    maxRedemptions: z.number().int().min(1).optional(),
};
function validateCouponAmounts(value: Partial<z.infer<z.ZodObject<typeof couponFields>>>, context: z.RefinementCtx) {
    if (value.discountType === 'percentage') {
        if (value.discountPercent === undefined || value.discountPaise !== undefined) {
            context.addIssue({
                code: 'custom',
                path: ['discountPercent'],
                message: 'Percentage coupons require discountPercent only',
            });
        }
        if (value.maximumDiscountPaise !== undefined && value.maximumDiscountPaise < 1) {
            context.addIssue({
                code: 'custom',
                path: ['maximumDiscountPaise'],
                message: 'Maximum discount must be positive paise',
            });
        }
    }
    if (value.discountType === 'fixed' && (value.discountPaise === undefined || value.discountPercent !== undefined)) {
        context.addIssue({
            code: 'custom',
            path: ['discountPaise'],
            message: 'Fixed coupons require discountPaise only',
        });
    }
    if (value.validFrom && value.validUntil && value.validUntil <= value.validFrom) {
        context.addIssue({ code: 'custom', path: ['validUntil'], message: 'validUntil must be after validFrom' });
    }
}
export const couponCreateSchema = z.object(couponFields).strict().superRefine(validateCouponAmounts);
export const couponUpdateSchema = z
    .object({ ...couponFields, isActive: couponFields.isActive.removeDefault() })
    .partial()
    .strict()
    .superRefine((value, context) => {
        validateCouponAmounts(value, context);
        if (
            (value.discountPercent !== undefined || value.discountPaise !== undefined) &&
            value.discountType === undefined
        ) {
            context.addIssue({
                code: 'custom',
                path: ['discountType'],
                message: 'discountType is required when changing the discount amount',
            });
        }
        if (Object.keys(value).length === 0)
            context.addIssue({ code: 'custom', message: 'Provide at least one field to update' });
    });

const bannerSchema = z
    .object({
        isEnabled: z.boolean().optional(),
        text: z.string().trim().max(300).optional(),
        startsAt: z.coerce.date().nullable().optional(),
        endsAt: z.coerce.date().nullable().optional(),
        couponCode: z.string().trim().toUpperCase().max(32).optional(),
    })
    .strict()
    .superRefine((banner, context) => {
        if (banner.startsAt && banner.endsAt && banner.endsAt <= banner.startsAt) {
            context.addIssue({ code: 'custom', path: ['endsAt'], message: 'Banner end must be after its start' });
        }
    });
const settingsFields = {
    expectedVersion: z.number().int().nonnegative(),
    shopName: short.min(1),
    ownerName: short,
    ownerExperienceYears: z.number().int().min(0).max(100).nullable(),
    editorName: z.string().trim().max(80),
    shopHours: z.string().trim().max(160),
    aboutText: z.string().trim().max(2000),
    grievanceOfficer: z.string().trim().max(120),
    privacyPolicy: z.string().trim().max(8000),
    termsPolicy: z.string().trim().max(8000),
    shippingPolicy: z.string().trim().max(8000),
    refundPolicy: z.string().trim().max(8000),
    grievanceEmail: z.union([z.string().trim().email().max(254), z.literal('')]),
    heroImageUrl: z.union([httpsUrl.refine(url => url.length <= 2048), z.literal('')]),
    managerName: short,
    managerPhotoUrl: z.union([httpsUrl.refine(url => url.length <= 2048), z.literal('')]),
    shopLogoUrl: z.union([httpsUrl, z.literal('')]),
    shopEmail: z.union([z.string().email(), z.literal('')]),
    gstNumber: short,
    tagline: z.string().trim().max(200),
    processingDays: z.number().int().min(0).max(365),
    deliveryDays: z.number().int().min(0).max(365),
    advancePaymentPercent: z.number().int().min(1).max(100),
    deliveryChargeMode: z.enum(['flat', 'weight']),
    flatDeliveryChargePaise: z.number().int().min(0),
    weightRatePaisePerKg: z.number().int().min(0),
    minimumDeliveryChargePaise: z.number().int().min(0),
    maximumDeliveryChargePaise: z.number().int().min(0).nullable().optional(),
    heroTitle: z.string().trim().max(160).optional(),
    heroSummary: z.string().trim().max(500).optional(),
    offerBanner: bannerSchema,
    shopPhone: z.string().trim().max(32).optional(),
    shopAddress: z.string().trim().max(500).optional(),
};
export const settingsUpdateSchema = z
    .object({
        ...Object.fromEntries(Object.entries(settingsFields).map(([key, schema]) => [key, schema.optional()])),
    })
    .strict()
    .superRefine((value, context) => {
        if (Object.keys(value).length === 0)
            context.addIssue({ code: 'custom', message: 'Provide at least one field to update' });
        if (
            typeof value.maximumDeliveryChargePaise === 'number' &&
            typeof value.minimumDeliveryChargePaise === 'number' &&
            value.maximumDeliveryChargePaise < value.minimumDeliveryChargePaise
        ) {
            context.addIssue({
                code: 'custom',
                path: ['maximumDeliveryChargePaise'],
                message: 'Maximum delivery charge must be at least the minimum',
            });
        }
    });

export interface CouponEligibilityInput {
    discountType: 'percentage' | 'fixed';
    discountValue: number;
    minimumSubtotalPaise: number;
    maximumDiscountPaise?: number;
    validFrom: Date;
    validUntil: Date;
    isActive: boolean;
    maxRedemptions?: number;
    redemptionCount: number;
}

export type CouponEligibility =
    | { eligible: true; discountPaise: number }
    | {
        eligible: false;
        reason: 'inactive' | 'not_started' | 'expired' | 'exhausted' | 'minimum_not_met' | 'invalid_subtotal';
    };

export function evaluateCouponEligibility(
    coupon: CouponEligibilityInput,
    subtotalPaise: number,
    now = new Date(),
): CouponEligibility {
    if (!Number.isSafeInteger(subtotalPaise) || subtotalPaise < 0)
        return { eligible: false, reason: 'invalid_subtotal' };
    if (!coupon.isActive) return { eligible: false, reason: 'inactive' };
    if (now < coupon.validFrom) return { eligible: false, reason: 'not_started' };
    if (now >= coupon.validUntil) return { eligible: false, reason: 'expired' };
    if (coupon.maxRedemptions !== undefined && coupon.redemptionCount >= coupon.maxRedemptions)
        return { eligible: false, reason: 'exhausted' };
    if (subtotalPaise < coupon.minimumSubtotalPaise) return { eligible: false, reason: 'minimum_not_met' };
    const calculated =
        coupon.discountType === 'percentage'
            ? Math.round((subtotalPaise * coupon.discountValue) / 100)
            : coupon.discountValue;
    const capped = Math.min(calculated, coupon.maximumDiscountPaise ?? calculated, subtotalPaise);
    return { eligible: true, discountPaise: capped };
}

export function couponInputToModel(value: Record<string, unknown>): Record<string, unknown> {
    const { discountType, discountPercent, discountPaise, ...rest } = value;
    const discountValue = discountType === 'percentage' ? discountPercent : discountPaise;
    return {
        ...rest,
        ...(discountType === undefined ? {} : { discountType }),
        ...(discountValue === undefined ? {} : { discountValue }),
    };
}
