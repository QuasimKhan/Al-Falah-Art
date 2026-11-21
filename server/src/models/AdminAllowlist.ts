import mongoose, { Document, Schema } from 'mongoose';

export interface IAdminAllowlistEntry extends Document {
    email: string;
    isActive: boolean;
    createdBy?: mongoose.Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;
}

const AdminAllowlistSchema = new Schema<IAdminAllowlistEntry>({
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    isActive: { type: Boolean, default: true, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

export default mongoose.model<IAdminAllowlistEntry>('AdminAllowlist', AdminAllowlistSchema);
