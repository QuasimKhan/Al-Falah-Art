import mongoose, { Document, Schema } from 'mongoose';

export type UserRole = 'customer' | 'admin';

export interface IUser extends Document {
    googleSubject: string;
    email: string;
    emailVerified: boolean;
    name: string;
    pictureUrl?: string;
    role: UserRole;
    isActive: boolean;
    lastLoginAt: Date;
    createdAt: Date;
    updatedAt: Date;
}

const UserSchema = new Schema<IUser>({
    googleSubject: { type: String, required: true, unique: true, immutable: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    emailVerified: { type: Boolean, required: true, default: false },
    name: { type: String, required: true, trim: true },
    pictureUrl: { type: String },
    role: { type: String, enum: ['customer', 'admin'], default: 'customer', required: true },
    isActive: { type: Boolean, default: true, required: true },
    lastLoginAt: { type: Date, default: Date.now, required: true },
}, { timestamps: true });

export default mongoose.model<IUser>('User', UserSchema);
