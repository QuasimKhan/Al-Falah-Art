import mongoose, { Document, Schema } from 'mongoose';

export type StockReservationState = 'held' | 'confirmed' | 'consumed' | 'released';

export interface IStockReservation extends Document {
    orderId: mongoose.Types.ObjectId;
    inventoryItemId: mongoose.Types.ObjectId;
    quantity: number;
    state: StockReservationState;
    orderManaged?: boolean;
    expiresAt?: Date;
    confirmedAt?: Date;
    consumedAt?: Date;
    releasedAt?: Date;
    failures?: number;
    retryAt?: Date;
}

const StockReservationSchema = new Schema<IStockReservation>({
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, immutable: true },
    inventoryItemId: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true, immutable: true },
    quantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger, immutable: true },
    state: { type: String, enum: ['held', 'confirmed', 'consumed', 'released'], default: 'held', required: true },
    orderManaged: Boolean,
    expiresAt: { type: Date },
    confirmedAt: { type: Date },
    consumedAt: { type: Date },
    releasedAt: { type: Date },
    failures: Number, retryAt: Date,
}, { timestamps: true });

StockReservationSchema.index({ orderId: 1, inventoryItemId: 1 }, { unique: true });
StockReservationSchema.index({ state: 1, expiresAt: 1 }, { partialFilterExpression: { state: 'held' } });

export default mongoose.model<IStockReservation>('StockReservation', StockReservationSchema);
