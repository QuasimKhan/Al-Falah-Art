import mongoose, { Document, Schema } from 'mongoose';

export interface IInventoryItem extends Document {
    productId: mongoose.Types.ObjectId;
    variantKey: string;
    onHandQuantity: number;
    reservedQuantity: number;
    createdAt: Date;
    updatedAt: Date;
}

const InventoryItemSchema = new Schema<IInventoryItem>({
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, immutable: true },
    variantKey: { type: String, required: true, trim: true, lowercase: true, default: 'default' },
    onHandQuantity: { type: Number, required: true, min: 0, validate: Number.isSafeInteger, default: 0 },
    reservedQuantity: { type: Number, required: true, min: 0, validate: Number.isSafeInteger, default: 0 },
}, { timestamps: true });

InventoryItemSchema.index({ createdAt: -1, _id: -1 });
InventoryItemSchema.index({ productId: 1, variantKey: 1 }, { unique: true });

InventoryItemSchema.pre('validate', function () {
    if (this.reservedQuantity > this.onHandQuantity) {
        this.invalidate('reservedQuantity', 'Reserved stock cannot exceed on-hand quantity');
    }
});

export default mongoose.model<IInventoryItem>('InventoryItem', InventoryItemSchema);
