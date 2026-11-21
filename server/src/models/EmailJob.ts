import mongoose, { Schema, Document } from 'mongoose';

export interface IEmailJob extends Document {
    recipient: string; subject: string; text: string; attempts: number; nextAttemptAt: Date; deliveredAt?: Date; lastError?: string;
    eventKey?: string; lockedUntil?: Date;
    createdAt: Date; updatedAt: Date;
}

const EmailJobSchema = new Schema<IEmailJob>({
    recipient: { type: String, required: true, lowercase: true, trim: true },
    subject: { type: String, required: true, maxlength: 200 }, text: { type: String, required: true, maxlength: 12000 },
    eventKey: { type: String, trim: true, sparse: true, unique: true, immutable: true },
    attempts: { type: Number, default: 0, min: 0 }, nextAttemptAt: { type: Date, default: Date.now },
    deliveredAt: { type: Date }, lastError: { type: String, maxlength: 1000 }, lockedUntil: { type: Date },
}, { timestamps: true });
EmailJobSchema.index({ deliveredAt: 1, nextAttemptAt: 1, lockedUntil: 1 });
export default mongoose.model<IEmailJob>('EmailJob', EmailJobSchema);
