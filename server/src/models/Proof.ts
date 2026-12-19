import mongoose, { Document, Schema } from 'mongoose';

export type ProofDecision = 'pending' | 'approved' | 'changes_requested';

export interface IProof extends Document {
    orderId: mongoose.Types.ObjectId;
    version: number;
    storageKey: string;
    originalName: string;
    mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp';
    sizeBytes: number;
    uploadedBy: mongoose.Types.ObjectId;
    adminNote?: string;
    customerDecision: ProofDecision;
    customerComment?: string;
    decidedBy?: mongoose.Types.ObjectId;
    decidedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

export const ProofSchema = new Schema<IProof>({
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, immutable: true },
    version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    storageKey: { type: String, required: true, trim: true, immutable: true },
    originalName: { type: String, required: true, trim: true, maxlength: 255, immutable: true },
    mimeType: { type: String, enum: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'], required: true, immutable: true },
    sizeBytes: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    adminNote: { type: String, trim: true, maxlength: 2000 },
    customerDecision: { type: String, enum: ['pending', 'approved', 'changes_requested'], default: 'pending', required: true },
    customerComment: { type: String, trim: true, maxlength: 4000 },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },
}, { timestamps: true });

ProofSchema.index({ orderId: 1, version: 1 }, { unique: true });
ProofSchema.index({ orderId: 1, version: -1 });

export default mongoose.model<IProof>('Proof', ProofSchema);
