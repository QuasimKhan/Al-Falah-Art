import { rupeesToPaise } from '../services/money';
import mongoose, { Document, Schema } from 'mongoose';

export type DeliveryChargeMode = 'flat' | 'weight';

export interface ISiteSettings extends Document {
    key: 'global';
    feeConfig?: import('../../../shared/print').FeeConfig;
    hasPromotions?:boolean;
    autoPublishVerified?: boolean;
    advancePaymentPercent: number;
    deliveryChargeMode: DeliveryChargeMode;
    flatDeliveryChargePaise: number;
    weightRatePaisePerKg?: number;
    minimumDeliveryChargePaise: number;
    maximumDeliveryChargePaise?: number;
    heroTitle?: string;
    heroSummary?: string;
    offerBanner: {
        isEnabled: boolean;
        text?: string;
        startsAt?: Date;
        endsAt?: Date;
        couponCode?: string;
    };
    shopName: string;
    ownerName?: string;
    ownerIsFounder?: boolean;
    shopEmail?: string;
    shopLogoUrl?: string;
    gstNumber?: string;
    tagline?: string;
    ownerExperienceYears?: number | null;
    editorName?: string;
    shopHours?: string;
    aboutText?: string;
    grievanceOfficer?: string;
    grievanceEmail?: string;
    privacyPolicy?: string;
    termsPolicy?: string;
    shippingPolicy?: string;
    refundPolicy?: string;
    heroImageUrl?: string;
    managerName?: string;
    managerPhotoUrl?: string;
    processingDays: number;
    deliveryDays: number;
    shopPhone?: string;
    shopAddress?: string;
    createdAt: Date;
    updatedAt: Date;
}

export const SITE_SETTINGS_KEY = 'global' as const;

export const SiteSettingsSchema = new Schema<ISiteSettings>(
    {
        key: { type: String, enum: [SITE_SETTINGS_KEY], default: SITE_SETTINGS_KEY, required: true },
        feeConfig: {type:Schema.Types.Mixed},
        hasPromotions:Boolean,
        autoPublishVerified: {type:Boolean,default:false},
        advancePaymentPercent: { type: Number, default: 50, min: 1, max: 100 },
        deliveryChargeMode: { type: String, enum: ['flat', 'weight'], default: 'flat', required: true },
        flatDeliveryChargePaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
        weightRatePaisePerKg: { type: Number, min: 0, validate: Number.isSafeInteger },
        minimumDeliveryChargePaise: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
        maximumDeliveryChargePaise: { type: Number, min: 0, validate: Number.isSafeInteger },
        heroTitle: { type: String, trim: true, maxlength: 160 },
        heroSummary: { type: String, trim: true, maxlength: 500 },
        offerBanner: {
            isEnabled: { type: Boolean, default: false },
            text: { type: String, trim: true, maxlength: 300 },
            startsAt: { type: Date },
            endsAt: { type: Date },
            couponCode: { type: String, uppercase: true, trim: true, maxlength: 32 },
        },
        shopName: { type: String, default: 'Al Falah Art', required: true },
        ownerName: String,
        ownerIsFounder: { type: Boolean, default: false },
        shopEmail: String,
        shopLogoUrl: String,
        gstNumber: String,
        tagline: String,
        processingDays: { type: Number, default: 3, min: 0 },
        deliveryDays: { type: Number, default: 2, min: 0 },
        ownerExperienceYears: {
            type: Number,
            min: 0,
            max: 100,
            validate: { validator: (years: number | null) => years == null || Number.isInteger(years) },
        },
        editorName: { type: String, trim: true, maxlength: 80 },
        shopHours: { type: String, trim: true, maxlength: 160 },
        aboutText: { type: String, trim: true, maxlength: 2000 },
        grievanceOfficer: { type: String, trim: true, maxlength: 120 },
        grievanceEmail: { type: String, trim: true, maxlength: 254 },
        privacyPolicy: { type: String, trim: true, maxlength: 8000 },
        termsPolicy: { type: String, trim: true, maxlength: 8000 },
        shippingPolicy: { type: String, trim: true, maxlength: 8000 },
        refundPolicy: { type: String, trim: true, maxlength: 8000 },
        heroImageUrl: { type: String, trim: true, maxlength: 2048 },
        managerName: { type: String, trim: true, maxlength: 80 },
        managerPhotoUrl: { type: String, trim: true, maxlength: 2048 },
        shopPhone: { type: String, trim: true, maxlength: 32 },
        shopAddress: { type: String, trim: true, maxlength: 500 },
    },
    { timestamps: true, optimisticConcurrency: true },
);

SiteSettingsSchema.index({ key: 1 }, { unique: true });

SiteSettingsSchema.pre('validate', function () {
    if (this.deliveryChargeMode === 'weight' && this.weightRatePaisePerKg === undefined) {
        this.invalidate('weightRatePaisePerKg', 'A per-kilogram rate is required for weight-based delivery');
    }
    if (
        this.maximumDeliveryChargePaise !== undefined &&
        this.maximumDeliveryChargePaise < this.minimumDeliveryChargePaise
    ) {
        this.invalidate('maximumDeliveryChargePaise', 'Maximum delivery charge must be at least the minimum charge');
    }
    if (this.offerBanner.startsAt && this.offerBanner.endsAt && this.offerBanner.endsAt <= this.offerBanner.startsAt) {
        this.invalidate('offerBanner.endsAt', 'Offer banner end must be after its start');
    }
});

const SiteSettings = mongoose.model<ISiteSettings>('SiteSettings', SiteSettingsSchema);

import Settings from './Settings';
// Quote reads must never create a shop. Old installations carry forward only delivery.
export async function readQuoteSettings(session?: mongoose.ClientSession) {
    const current = await SiteSettings.findOne({ key: SITE_SETTINGS_KEY }).session(session ?? null);
    if (current) return current;
    const legacy = await Settings.findOne().session(session ?? null).lean();
    return new SiteSettings({ flatDeliveryChargePaise: rupeesToPaise(legacy?.deliveryCharge ?? 0) });
}

export async function getSiteSettingsSingleton() {
    const current = await SiteSettings.findOne({ key: SITE_SETTINGS_KEY });
    if (current) return current;
    const legacy = await Settings.findOne().lean();
    return singletonUpsert(rupeesToPaise(legacy?.deliveryCharge ?? 0));
}
export function singletonUpsert(flatDeliveryChargePaise = 0) {
    return SiteSettings.findOneAndUpdate(
        { key: SITE_SETTINGS_KEY },
        { $setOnInsert: { key: SITE_SETTINGS_KEY, flatDeliveryChargePaise } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true },
    );
}

export default SiteSettings;
