import { isDeepStrictEqual } from 'node:util';
import type { ClientSession, Types } from 'mongoose';
import { stockKeys, stockPlan, type StockMove } from '../../../shared/stockKeys.mjs';
import type { PrintVariant } from '../../../shared/print';
import InventoryItem from '../models/InventoryItem';
import StockReservation from '../models/StockReservation';
import InventoryAdjustment from '../models/InventoryAdjustment';
import { AppError } from '../utils/AppError';

export async function requireAvailableStock(productId: Types.ObjectId, variantKey: string, quantity: number,
    session?: ClientSession) {
    const row = await InventoryItem.findOne({ productId, variantKey }).session(session ?? null);
    if (!row) {
        if (variantKey !== 'default' || await InventoryItem.exists({ productId }).session(session ?? null))
            throw new AppError('Choose an available stock variant', 409);
        return;
    }
    if (row.onHandQuantity - row.reservedQuantity < quantity)
        throw new AppError('Not enough stock is available for this quantity', 409);
}

export function checkAdjustment(variants: PrintVariant[] | undefined, exists: boolean,
    input: { variantKey: string; delta: number; openStock?: boolean }) {
    const keys = stockKeys(variants);
    if (keys.length && !keys.includes(input.variantKey))
        throw new AppError('Choose a stock name configured for this product', 400);
    if (!exists && (!input.openStock || input.delta <= 0))
        throw new AppError('Confirm an opening count for this new stock name', 409);
    if (exists && input.openStock) throw new AppError('Stock already exists. Refresh before adjusting.', 409);
}

export async function transferStock(productId: Types.ObjectId, before: PrintVariant[], after: PrintVariant[],
    approved: StockMove[], actorId: Types.ObjectId, revision: number, session: ClientSession) {
    const levels = await InventoryItem.find({ productId }).session(session).sort({ variantKey: 1 }).lean();
    const { affected, moves } = stockPlan(before, after, levels);
    for (const row of affected) {
        if (row.reservedQuantity || await StockReservation.exists({
            inventoryItemId: row._id, state: { $in: ['held', 'confirmed'] },
        }).session(session)) throw new AppError('Finish or release existing reservations before changing stock names', 409);
    }
    if (!isDeepStrictEqual(moves, approved)) throw new AppError('Stock changed. Review the transfer again.', 409);
    for (const { from, to, quantity } of moves) {
        const source = levels.find(item => item.variantKey === from)!;
        const target = await InventoryItem.findOne({ productId, variantKey: to }).session(session);
        const reason = 'Stock transfer ' + from + ' → ' + to + ' (' + quantity + ' units)';
        const key = 'stock:' + source._id + ':' + revision;
        const result = await InventoryItem.updateOne({ _id: source._id, reservedQuantity: 0, onHandQuantity: quantity },
            { $set: target ? { onHandQuantity: 0 } : { variantKey: to } }, { session });
        if (!result.matchedCount) throw new AppError('Stock changed. Review the transfer again.', 409);
        const entries = [{ inventoryItemId: source._id, actorId, delta: target ? -quantity : 0,
            resultingOnHandQuantity: target ? 0 : quantity, reason, idempotencyKey: key }];
        if (target) {
            const total = target.onHandQuantity + quantity;
            if (!Number.isSafeInteger(total)) throw new AppError('Combined stock exceeds the supported limit', 400);
            const merged = await InventoryItem.updateOne({ _id: target._id, onHandQuantity: target.onHandQuantity },
                { $inc: { onHandQuantity: quantity } }, { session });
            if (!merged.matchedCount) throw new AppError('Stock changed. Review the transfer again.', 409);
            entries.push({ inventoryItemId: target._id, actorId, delta: quantity,
                resultingOnHandQuantity: total, reason, idempotencyKey: key + ':in' });
        }
        await InventoryAdjustment.create(entries, { session, ordered: true });
    }
}
