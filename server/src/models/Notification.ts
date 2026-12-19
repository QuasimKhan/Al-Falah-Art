import mongoose, { Document, Schema } from 'mongoose';

export const NOTIFICATION_EVENTS = [
    'order_updated',
    'advance_received',
    'artwork_review',
    'proof_shared',
    'revision_updated',
    'approved_for_print',
    'quality_checked',
    'ready_for_pickup',
    'ready_for_dispatch',
    'shipped',
    'order_completed',
    'payment_required',
] as const;

export type NotificationEvent = typeof NOTIFICATION_EVENTS[number];

export interface INotification extends Document {
    recipientUserId: mongoose.Types.ObjectId;
    orderId: mongoose.Types.ObjectId;
    eventType: NotificationEvent;
    title: string;
    message: string;
    targetPath: string;
    eventKey?: string;
    readAt?: Date;
    createdAt: Date;
}

const NotificationSchema = new Schema<INotification>({
    recipientUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, immutable: true },
    eventType: { type: String, enum: NOTIFICATION_EVENTS, required: true, immutable: true },
    title: { type: String, required: true, trim: true, maxlength: 160, immutable: true },
    message: { type: String, required: true, trim: true, maxlength: 1000, immutable: true },
    targetPath: { type: String, required: true, trim: true, immutable: true },
    eventKey: { type: String, trim: true, sparse: true, unique: true, immutable: true },
    readAt: { type: Date },
}, { timestamps: { createdAt: true, updatedAt: false } });

NotificationSchema.index({ recipientUserId: 1, createdAt: -1 });
NotificationSchema.index({ recipientUserId: 1, readAt: 1, createdAt: -1 });

export default mongoose.model<INotification>('Notification', NotificationSchema);
