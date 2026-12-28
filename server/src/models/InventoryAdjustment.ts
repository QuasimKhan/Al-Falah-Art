import mongoose, { Document, Schema } from 'mongoose';

export interface IInventoryAdjustment extends Document {
    inventoryItemId: mongoose.Types.ObjectId;
    actorId: mongoose.Types.ObjectId;
    delta: number;
    resultingOnHandQuantity: number;
    reason: string;
    idempotencyKey: string;
}

const InventoryAdjustmentSchema = new Schema<IInventoryAdjustment>({
    inventoryItemId: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true, immutable: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    delta: { type: Number, required: true, validate: Number.isSafeInteger, immutable: true },
    resultingOnHandQuantity: { type: Number, required: true, min: 0, validate: Number.isSafeInteger, immutable: true },
    reason: { type: String, required: true, trim: true, maxlength: 500, immutable: true },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 128, immutable: true },
}, { timestamps: true });

InventoryAdjustmentSchema.index({ createdAt: -1, _id: -1 });
InventoryAdjustmentSchema.index({ inventoryItemId: 1, createdAt: -1 });
InventoryAdjustmentSchema.index({ idempotencyKey: 1 }, { unique: true });

export default mongoose.model<IInventoryAdjustment>('InventoryAdjustment', InventoryAdjustmentSchema);
