import { tierIssue } from '../../../shared/tiers.mjs';
import mongoose, { Schema, Document } from 'mongoose';

export interface IPricingSlab {
    minQty: number;
    maxQty: number | null; // null means infinity (e.g., 1000+ pieces)
    unitPricePaise?: number;
    /** Legacy rupee field retained for pre-migration enquiries and products. */
    pricePerUnit?: number;
}

export interface IPrintDimensionOption {
    label: string;
    width: number;
    height: number;
    unit: 'mm' | 'cm' | 'in';
}

export interface IPrintSpecificationOptions {
    dimensions: IPrintDimensionOption[];
    paperGsmOptions: number[];
    finishes: string[];
    bleedOptionsMm: number[];
    minimumImageResolutionPx?: { width: number; height: number };
}

export interface IProduct extends Document {
    fulfillmentType?:'PRINT_CUSTOM'|'READY_TO_SHIP';
    ratingCount?:number;ratingAvg?:number;ratingRevision?:number;ratingDistribution?:Record<string,number>;
    sku?:string; shippingDimensionsCm?:number[];
    compareAtPaise?:number;priorPricePaise?:number;offerLabel?:import('../../../shared/print').LocalText;
    categoryId: mongoose.Types.ObjectId;
    name: string;
    slug?: string;
    description?: string;
    sizeLabel?: string;
    localizedName?: { en?: string; hi?: string; ur?: string };
    localizedDescription?: { en?: string; hi?: string; ur?: string };
    seoTitle?: string;
    seoDescription?: string;
    imageUrl?: string;
    shippingWeightGrams?: number;
    createdAt: Date;
    updatedAt: Date;
    gallery?: string[];
    estimatedDays?: number;
    variants?: import('../../../shared/print').PrintVariant[];
    customSizing?: import('../../../shared/print').CustomSizing;
    formSchema?: unknown[];
    stockRevision?: number;
    formRevision?: number;
    inheritedAt?: number;
    slugAliases?: string[];
    briefType?: 'Wedding Card' | 'Poster/Banner' | 'General';
    designSourcePolicy?: 'admin_template_only' | 'template_or_customer_artwork' | 'studio_or_customer_artwork';
    printSpecificationOptions?: IPrintSpecificationOptions;
    pricingSlabs: IPricingSlab[];
    isActive: boolean;
}

const PricingSlabSchema = new Schema<IPricingSlab>(
    {
        minQty: { type: Number, required: true, min: 1, validate: Number.isInteger },
        maxQty: {
            type: Number,
            default: null,
            min: 1,
            validate: {
                validator: (value: number | null) => value === null || Number.isInteger(value),
                message: 'maxQty must be a whole number or null',
            },
        },
        unitPricePaise: { type: Number, min: 0, validate: Number.isSafeInteger },
        pricePerUnit: { type: Number, min: 0 },
    },
    { _id: false },
);

const PrintDimensionOptionSchema = new Schema<IPrintDimensionOption>(
    {
        label: { type: String, required: true, trim: true, maxlength: 100 },
        width: { type: Number, required: true, min: 0.1 },
        height: { type: Number, required: true, min: 0.1 },
        unit: { type: String, enum: ['mm', 'cm', 'in'], required: true },
    },
    { _id: false },
);

const PrintSpecificationOptionsSchema = new Schema<IPrintSpecificationOptions>(
    {
        dimensions: { type: [PrintDimensionOptionSchema], default: [] },
        paperGsmOptions: { type: [{ type: Number, min: 1, validate: Number.isSafeInteger }], default: [] },
        finishes: { type: [{ type: String, trim: true, maxlength: 100 }], default: [] },
        bleedOptionsMm: { type: [{ type: Number, min: 0, max: 100, validate: Number.isSafeInteger }], default: [] },
        minimumImageResolutionPx: {
            type: new Schema(
                {
                    width: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
                    height: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
                },
                { _id: false },
            ),
            default: undefined,
        },
    },
    { _id: false },
);

function slugify(value: string): string {
    return value
        .normalize('NFKD')
        .toLowerCase()
        .trim()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '');
}

const ProductSchema = new Schema<IProduct>(
    {
        fulfillmentType: {type:String,enum:['PRINT_CUSTOM','READY_TO_SHIP'],default:'PRINT_CUSTOM'},
        ratingCount:Number,ratingAvg:Number,ratingDistribution:Schema.Types.Mixed,ratingRevision:Number,
        sku:String, shippingDimensionsCm:{type:[Number],default:undefined},
        compareAtPaise:{type:Number,min:1,validate:Number.isSafeInteger},priorPricePaise:Number,
        offerLabel:Schema.Types.Mixed,
        categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
        name: { type: String, required: true, trim: true },
        slug: { type: String, lowercase: true, trim: true, sparse: true, unique: true, index: true },
        description: { type: String },
        sizeLabel: { type: String, trim: true },
        localizedName: { type: new Schema({ en: String, hi: String, ur: String }, { _id: false }), default: undefined },
        localizedDescription: {
            type: new Schema({ en: String, hi: String, ur: String }, { _id: false }),
            default: undefined,
        },
        seoTitle: { type: String, trim: true, maxlength: 160 },
        seoDescription: { type: String, trim: true, maxlength: 320 },
        imageUrl: { type: String, trim: true },
        shippingWeightGrams: { type: Number, min: 1, validate: Number.isSafeInteger },
        gallery: { type: [String], default: undefined },
        estimatedDays: {
            type: Number, min: 0, max: 365, validate: Number.isInteger,
            // Clearing a product override restores the shop schedule. Zero means same-day.
            set: (value: number | null) => value ?? undefined,
        },
        variants: { type: [Schema.Types.Mixed], default: undefined },
        customSizing: { type: Schema.Types.Mixed },
        formSchema: { type: [Schema.Types.Mixed], default: undefined },
        stockRevision: Number,
        formRevision: { type: Number, min: 1, validate: Number.isSafeInteger },
        inheritedAt: { type: Number, min: 1, validate: Number.isSafeInteger },
        slugAliases: { type: [String], default: undefined },
        briefType: { type: String, enum: ['Wedding Card', 'Poster/Banner', 'General'] },
        designSourcePolicy: {
            type: String,
            enum: ['admin_template_only', 'template_or_customer_artwork', 'studio_or_customer_artwork'],
        },
        printSpecificationOptions: { type: PrintSpecificationOptionsSchema, default: undefined },
        pricingSlabs: {
            type: [PricingSlabSchema],
            default: [],
            validate: {
                validator: (slabs: IPricingSlab[]) => Array.isArray(slabs) && slabs.length > 0,
                message: 'At least one pricing slab is required',
            },
        },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true },
);

ProductSchema.index({ createdAt: -1, _id: -1 });
ProductSchema.index({ categoryId: 1, isActive: 1, name: 1, _id: 1 });
ProductSchema.index({ categoryId: 1, isActive: 1, createdAt: -1, _id: -1 });
ProductSchema.index({ name: 'text', description: 'text' });

ProductSchema.pre('validate', function () {
    if (this.isNew && !this.slug && this.name) this.slug = slugify(this.name);

    const slabs = this.pricingSlabs ?? [];
    const issue = tierIssue(slabs);
    if (issue) this.invalidate(`pricingSlabs.${issue.index}.${issue.field}`, issue.message);
    for (const [index, slab] of slabs.entries()) {
        if (slab.unitPricePaise === undefined && slab.pricePerUnit === undefined)
            this.invalidate(`pricingSlabs.${index}.unitPricePaise`, 'A paise or legacy rupee unit price is required');
    }
    for (const [row, variant] of (this.variants ?? []).entries()) {
        const invalid = tierIssue(variant.tiers);
        if (invalid) this.invalidate(`variants.${row}.tiers.${invalid.index}.${invalid.field}`, invalid.message);
    }
});

const Product = mongoose.model<IProduct>('Product', ProductSchema);
export default Product;
