import mongoose, { Schema, Document } from 'mongoose';

export interface IPricingSlab {
    minQty: number;
    maxQty: number | null; // null means infinity (e.g., 1000+ pieces)
    unitPricePaise?: number;
    /** Legacy rupee field retained for pre-migration enquiries and products. */
    pricePerUnit?: number;
}

export interface IProduct extends Document {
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
    pricingSlabs: IPricingSlab[];
    isActive: boolean;
}

const PricingSlabSchema = new Schema<IPricingSlab>({
    minQty: { type: Number, required: true, min: 1, validate: Number.isInteger },
    maxQty: {
        type: Number,
        default: null,
        min: 1,
        validate: { validator: (value: number | null) => value === null || Number.isInteger(value), message: 'maxQty must be a whole number or null' },
    },
    unitPricePaise: { type: Number, min: 0, validate: Number.isSafeInteger },
    pricePerUnit: { type: Number, min: 0 },
}, { _id: false });

function slugify(value: string): string {
    return value
        .normalize('NFKD')
        .toLowerCase()
        .trim()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '');
}

const ProductSchema = new Schema<IProduct>({
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, lowercase: true, trim: true, sparse: true, unique: true, index: true },
    description: { type: String },
    sizeLabel: { type: String, trim: true },
    localizedName: { type: new Schema({ en: String, hi: String, ur: String }, { _id: false }), default: undefined },
    localizedDescription: { type: new Schema({ en: String, hi: String, ur: String }, { _id: false }), default: undefined },
    seoTitle: { type: String, trim: true, maxlength: 160 },
    seoDescription: { type: String, trim: true, maxlength: 320 },
    imageUrl: { type: String, trim: true },
    shippingWeightGrams: { type: Number, min: 1, validate: Number.isSafeInteger },
    pricingSlabs: {
        type: [PricingSlabSchema],
        default: [],
        validate: {
            validator: (slabs: IPricingSlab[]) => Array.isArray(slabs) && slabs.length > 0,
            message: 'At least one pricing slab is required',
        },
    },
    isActive: { type: Boolean, default: true },
}, { timestamps: true });

ProductSchema.index({ categoryId: 1, isActive: 1, name: 1 });

ProductSchema.pre('validate', function () {
    if (this.isNew && !this.slug && this.name) this.slug = slugify(this.name);

    const slabs = this.pricingSlabs ?? [];
    const orderedSlabs = [...slabs].sort((left, right) => left.minQty - right.minQty);
    for (const [index, slab] of orderedSlabs.entries()) {
        if (slab.maxQty !== null && slab.maxQty !== undefined && slab.maxQty < slab.minQty) {
            this.invalidate(`pricingSlabs.${index}.maxQty`, 'maxQty must be greater than or equal to minQty');
        }
        if (slab.unitPricePaise === undefined && slab.pricePerUnit === undefined) {
            this.invalidate(`pricingSlabs.${index}.unitPricePaise`, 'A paise or legacy rupee unit price is required');
        }
        const nextSlab = orderedSlabs[index + 1];
        if (nextSlab && (slab.maxQty === null || slab.maxQty === undefined || slab.maxQty >= nextSlab.minQty)) {
            this.invalidate(`pricingSlabs.${index}.maxQty`, 'Pricing slab ranges cannot overlap');
        }
    }
});

const Product = mongoose.model<IProduct>('Product', ProductSchema);
export default Product;
