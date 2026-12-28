import mongoose, { Schema, Document } from 'mongoose';

const localizedTextSchema = new Schema(
    {
        en: { type: String, trim: true },
        hi: { type: String, trim: true },
        ur: { type: String, trim: true },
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

export interface ICategory extends Document {
    name: string;
    slug: string;
    imageUrl?: string;
    briefType?: 'Wedding Card' | 'Poster/Banner' | 'General';
    printFamily: 'card' | 'poster_banner' | 'custom_print' | 'unclassified';
    designSourcePolicy?: 'admin_template_only' | 'template_or_customer_artwork' | 'studio_or_customer_artwork';
    description?: string;
    localizedName?: { en?: string; hi?: string; ur?: string };
    localizedDescription?: { en?: string; hi?: string; ur?: string };
    seoTitle?: string;
    seoDescription?: string;
    formSchemaVersion: number;
    formSchema: unknown[];
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
}

const CategorySchema = new Schema<ICategory>(
    {
        name: { type: String, required: true, trim: true },
        slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
        imageUrl: { type: String, trim: true, default: undefined },
        briefType: { type: String, enum: ['Wedding Card', 'Poster/Banner', 'General'] },
        printFamily: {
            type: String,
            enum: ['card', 'poster_banner', 'custom_print', 'unclassified'],
            default: 'unclassified',
            required: true,
        },
        designSourcePolicy: { type: String, enum: ['admin_template_only', 'template_or_customer_artwork', 'studio_or_customer_artwork'] },
        description: { type: String },
        localizedName: { type: localizedTextSchema, default: undefined },
        localizedDescription: { type: localizedTextSchema, default: undefined },
        seoTitle: { type: String, trim: true, maxlength: 160 },
        seoDescription: { type: String, trim: true, maxlength: 320 },
        formSchemaVersion: { type: Number, default: 1, min: 1, validate: Number.isInteger },
        // The versioned allowlisted renderer validates these definitions in task 4.1.
        formSchema: { type: Array, default: [] },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true },
);

CategorySchema.pre('validate', function (this: ICategory) {
    if (this.isNew && !this.slug && this.name) this.slug = slugify(this.name);
    if (!this.designSourcePolicy && this.printFamily !== 'unclassified') {
        this.designSourcePolicy = this.printFamily === 'card' ? 'admin_template_only' : 'template_or_customer_artwork';
    }
});

CategorySchema.index({ createdAt: -1, _id: -1 });
const Category = mongoose.model<ICategory>('Category', CategorySchema);
export default Category;

// A visiting card can use the same paper family as a wedding invitation.
export function briefTypeFor(category: Pick<ICategory, 'printFamily' | 'briefType' | 'slug'>) {
    if (category.briefType) return category.briefType;
    if (category.printFamily === 'poster_banner') return 'Poster/Banner';
    if (category.printFamily === 'card') return /visiting|business/.test(category.slug) ? 'General' : 'Wedding Card';
    return 'General';
}
