import mongoose, { Schema, Document } from 'mongoose';

export interface IDesignSample extends Document {
    productId?: mongoose.Types.ObjectId;
    categoryId?: mongoose.Types.ObjectId;
    slug?: string;
    title: string;
    imageUrl: string;
    description?: string;
    tags: string[];
    isActive: boolean;
}

function slugify(value: string): string {
    return value
        .normalize('NFKD')
        .toLowerCase()
        .trim()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '');
}

const DesignSampleSchema = new Schema<IDesignSample>({
    productId: { type: Schema.Types.ObjectId, ref: 'Product' },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category' },
    slug: { type: String, lowercase: true, trim: true, sparse: true, unique: true, index: true },
    title: { type: String, required: true, trim: true },
    imageUrl: { type: String, required: true },
    description: { type: String },
    tags: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
}, { timestamps: true });

DesignSampleSchema.index({ createdAt: -1, _id: -1 });
DesignSampleSchema.index({ productId: 1, isActive: 1, createdAt: -1 });
DesignSampleSchema.index({ categoryId: 1, isActive: 1, createdAt: -1 });
DesignSampleSchema.index({ tags: 1, isActive: 1 });

DesignSampleSchema.pre('validate', function () {
    if (this.isNew && !this.slug && this.title) this.slug = slugify(this.title);
    if (!this.productId && !this.categoryId) {
        this.invalidate('productId', 'A design sample must belong to a product or category');
    }
});


const DesignSample = mongoose.model<IDesignSample>('DesignSample', DesignSampleSchema);

export default DesignSample;
