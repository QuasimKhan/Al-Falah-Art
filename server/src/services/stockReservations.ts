import mongoose, { type ClientSession } from 'mongoose';
import InventoryItem from '../models/InventoryItem';
import Order from '../models/Order';
import Payment from '../models/Payment';
import StockReservation from '../models/StockReservation';
import { transitionOrder } from './orderTransitions';
import { AppError } from '../utils/AppError';

const RESERVATION_TTL_MS = 30 * 60_000;

export async function reserveOrderStock(input: {
    orderId: mongoose.Types.ObjectId;
    productId: mongoose.Types.ObjectId;
    quantity: number;
    session: ClientSession;
    holdForPayment: boolean;
    now?: Date;
}) {
    const inventory = await InventoryItem.findOne({ productId: input.productId, variantKey: 'default' }).session(input.session);
    if (!inventory) return false;
    const now = input.now ?? new Date();
    const expiresAt = input.holdForPayment ? new Date(now.getTime() + RESERVATION_TTL_MS) : undefined;
    const update = await InventoryItem.updateOne(
        {
            _id: inventory._id,
            $expr: { $gte: [{ $subtract: ['$onHandQuantity', '$reservedQuantity'] }, input.quantity] },
        },
        { $inc: { reservedQuantity: input.quantity } },
        { session: input.session },
    );
    if (update.modifiedCount !== 1) throw new AppError('Not enough stock is available for this quantity', 409);
    await StockReservation.create([{
        orderId: input.orderId,
        inventoryItemId: inventory._id,
        quantity: input.quantity,
        state: input.holdForPayment ? 'held' : 'confirmed',
        expiresAt,
        ...(!input.holdForPayment ? { confirmedAt: now } : {}),
    }], { session: input.session });
    return true;
}

export async function confirmOrderStock(orderId: mongoose.Types.ObjectId, session: ClientSession, now = new Date()) {
    const confirmed = await StockReservation.findOneAndUpdate(
        { orderId, state: 'held', expiresAt: { $gt: now } },
        { $set: { state: 'confirmed', confirmedAt: now }, $unset: { expiresAt: 1 } },
        { new: true, session },
    );
    if (confirmed) return true;
    const existing = await StockReservation.findOne({ orderId }).session(session);
    if (!existing || existing.state === 'confirmed' || existing.state === 'consumed') return false;
    throw new AppError('The stock reservation has expired or been released; payment requires manual reconciliation', 409);
}

export async function consumeOrderStock(orderId: mongoose.Types.ObjectId, session: ClientSession, now = new Date()) {
    const existing = await StockReservation.findOne({ orderId }).session(session);
    if (!existing || existing.state === 'consumed') return false;
    const consumed = await StockReservation.findOneAndUpdate(
        { _id: existing._id, state: 'confirmed' },
        { $set: { state: 'consumed', consumedAt: now } },
        { new: true, session },
    );
    if (!consumed) throw new AppError('Stock must be confirmed before production begins', 409);
    const update = await InventoryItem.updateOne(
        {
            _id: consumed.inventoryItemId,
            onHandQuantity: { $gte: consumed.quantity },
            reservedQuantity: { $gte: consumed.quantity },
        },
        { $inc: { onHandQuantity: -consumed.quantity, reservedQuantity: -consumed.quantity } },
        { session },
    );
    if (update.modifiedCount !== 1) throw new AppError('Reserved inventory could not be consumed safely', 409);
    return true;
}

export async function releaseOrderStock(
    orderId: mongoose.Types.ObjectId,
    session: ClientSession,
    options: { expiredBefore?: Date } = {},
) {
    const filter: Record<string, unknown> = {
        orderId,
        state: { $in: ['held', 'confirmed'] },
    };
    if (options.expiredBefore) {
        filter.state = 'held';
        filter.expiresAt = { $lte: options.expiredBefore };
    }
    const reservations = await StockReservation.find(filter).session(session);
    let releasedCount = 0;
    for (const reservation of reservations) {
        const released = await StockReservation.findOneAndUpdate(
            {
                _id: reservation._id,
                state: options.expiredBefore ? 'held' : { $in: ['held', 'confirmed'] },
                ...(options.expiredBefore ? { expiresAt: { $lte: options.expiredBefore } } : {}),
            },
            { $set: { state: 'released', releasedAt: options.expiredBefore ?? new Date() }, $unset: { expiresAt: 1 } },
            { new: true, session },
        );
        if (!released) continue;
        const update = await InventoryItem.updateOne(
            { _id: released.inventoryItemId, reservedQuantity: { $gte: released.quantity } },
            { $inc: { reservedQuantity: -released.quantity } },
            { session },
        );
        if (update.modifiedCount !== 1) throw new AppError('Reserved inventory could not be released safely', 409);
        releasedCount += 1;
    }
    return releasedCount;
}

export async function releaseExpiredStockReservations(now = new Date(), batchSize = 100) {
    const due = await StockReservation.find({ state: 'held', expiresAt: { $lte: now } })
        .select('_id orderId')
        .sort({ expiresAt: 1, _id: 1 })
        .limit(batchSize)
        .lean();
    let releasedCount = 0;
    for (const item of due) {
        const session = await mongoose.startSession();
        try {
            const released = await session.withTransaction(async () => {
                const released = await releaseOrderStock(item.orderId, session, { expiredBefore: now });
                if (!released) return 0;
                const order = await Order.findOne({ _id: item.orderId, state: 'PENDING_ADVANCE' }).session(session);
                if (order) {
                    transitionOrder(order, 'CANCELLED', { type: 'system' }, 'Unpaid stock reservation expired');
                    await order.save({ session });
                    await Payment.updateMany(
                        { orderId: order._id, status: 'pending' },
                        { $set: { status: 'failed' } },
                        { session },
                    );
                }
                return released;
            });
            releasedCount += released ?? 0;
        } finally {
            await session.endSession();
        }
    }
    return releasedCount;
}

export async function getOrderStockReservation(orderId: mongoose.Types.ObjectId) {
    return StockReservation.findOne({ orderId }).lean();
}

export const STOCK_RESERVATION_TTL_MS = RESERVATION_TTL_MS;
