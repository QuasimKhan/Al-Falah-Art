import mongoose, { Document, Schema } from 'mongoose';

export interface IDesignTemplate extends Document {
    productId: mongoose.Types.ObjectId;
    categoryId: mongoose.Types.ObjectId;
    code: string;
    version: number;
    title: string;
    previewUrl: string;
    storageKey: string;
    mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp';
    personalizationFields: Array<{ key: string; label: string; required: boolean }>;
    isActive: boolean;
}

const PersonalizationFieldSchema = new Schema({
    key: { type: String, required: true, trim: true, match: /^[a-zA-Z][a-zA-Z0-9_]*$/ },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    required: { type: Boolean, default: false },
}, { _id: false });

const DesignTemplateSchema = new Schema<IDesignTemplate>({
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, immutable: true },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true, immutable: true },
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 64, immutable: true },
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    previewUrl: { type: String, required: true, trim: true },
    storageKey: { type: String, required: true, trim: true, immutable: true },
    mimeType: { type: String, enum: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'], required: true, immutable: true },
    personalizationFields: { type: [PersonalizationFieldSchema], default: [] },
    isActive: { type: Boolean, default: true, required: true },
}, { timestamps: true });

DesignTemplateSchema.index({ createdAt: -1, _id: -1 });
DesignTemplateSchema.index({ productId: 1, code: 1, version: 1 }, { unique: true });
DesignTemplateSchema.index({ productId: 1, isActive: 1, createdAt: -1 });
DesignTemplateSchema.index({ categoryId: 1, isActive: 1, createdAt: -1 });

export default mongoose.model<IDesignTemplate>('DesignTemplate', DesignTemplateSchema);
