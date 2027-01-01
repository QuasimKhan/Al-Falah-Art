import { observeItem, retryEvent, serviceEvent } from './diagnostics';
import { workerControl, retryAt, retryLimit } from './workerControl';
import { ledger } from './finance';
import mongoose, { type ClientSession } from 'mongoose';
import Order from '../models/Order';
import InventoryItem from '../models/InventoryItem';
import { lockOrder, clearCommitments, retainDebitClaims } from './orderLocks';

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
    orderDeadline?: Date;
    variantKey?: string;
    now?: Date;
}) {
    const inventory = await InventoryItem.findOne({
        productId: input.productId,
        variantKey: input.variantKey ?? 'default',
    }).session(input.session);
    if (!inventory) {
        if (
            (input.variantKey && input.variantKey !== 'default') ||
            (await InventoryItem.exists({ productId: input.productId }).session(input.session))
        ) {
            throw new AppError('Choose an available stock variant', 409);
        }
        return false;
    }
    const now = input.now ?? new Date();
    const expiresAt = input.holdForPayment ? input.orderDeadline ?? new Date(now.getTime() + RESERVATION_TTL_MS) : undefined;
    const update = await InventoryItem.updateOne(
        {
            _id: inventory._id,
            $expr: { $gte: [{ $subtract: ['$onHandQuantity', '$reservedQuantity'] }, input.quantity] },
        },
        { $inc: { reservedQuantity: input.quantity } },
        { session: input.session },
    );
    if (update.modifiedCount !== 1) throw new AppError('Not enough stock is available for this quantity', 409);
    await StockReservation.create(
        [
            {
                orderId: input.orderId,
                inventoryItemId: inventory._id,
                quantity: input.quantity,
                state: input.holdForPayment ? 'held' : 'confirmed',
                orderManaged: Boolean(input.orderDeadline),
                expiresAt,
                ...(!input.holdForPayment ? { confirmedAt: now } : {}),
            },
        ],
        { session: input.session },
    );
    return true;
}

export async function confirmOrderStock(orderId: mongoose.Types.ObjectId, session: ClientSession, now = new Date()) {
    const confirmed = await StockReservation.findOneAndUpdate(
        { orderId, state: 'held', expiresAt: { $gt: now } },
        { $set: { state: 'confirmed', confirmedAt: now }, $unset: { expiresAt: 1 } },
        { returnDocument: 'after', session },
    );
    if (confirmed) return true;
    const existing = await StockReservation.findOne({ orderId }).session(session);
    if (!existing || existing.state === 'confirmed' || existing.state === 'consumed') return false;
    throw new AppError(
        'The stock reservation has expired or been released; payment requires manual reconciliation',
        409,
    );
}

export async function consumeOrderStock(orderId: mongoose.Types.ObjectId, session: ClientSession, now = new Date()) {
    const existing = await StockReservation.findOne({ orderId }).session(session);
    if (!existing || existing.state === 'consumed') return false;
    const consumed = await StockReservation.findOneAndUpdate(
        { _id: existing._id, state: 'confirmed' },
        { $set: { state: 'consumed', consumedAt: now } },
        { returnDocument: 'after', session },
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
            { returnDocument: 'after', session },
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
    // Older stock holds predate the independent deadline. Each job has exactly one scheduler.
    const modern = await Order.find({
        state: 'PENDING_ADVANCE', advanceExpiresAt: { $lte: now },
        $or: [{ expiryRetryAt: { $exists: false } }, { expiryRetryAt: { $lte: now }, expiryFailures: { $lt: retryLimit } }],
    }).select('_id expiryFailures advanceExpiresAt').sort({ advanceExpiresAt: 1, _id: 1 }).limit(batchSize).lean();
    const legacy = await StockReservation.find({
        orderManaged: { $ne: true },
        state: 'held',
        expiresAt: { $lte: now },
        $or: [{ retryAt: { $exists: false } }, { retryAt: { $lte: now }, failures: { $lt: retryLimit } }],
    })
        .select('_id orderId failures expiresAt')
        .sort({ expiresAt: 1, _id: 1 })
        .limit(batchSize)
        .lean();
    let releasedCount = 0;
    const due = [
        ...modern.map(row => ({ orderId: row._id, _id: row._id, failures: row.expiryFailures, expiresAt: row.advanceExpiresAt, legacy: false })),
        ...legacy.map(row => ({ ...row, legacy: true })),
    ];
    for (const item of due) {
        if (workerControl.stopping) break;
        observeItem(item.expiresAt);
        const session = await mongoose.startSession();
        try {
            const released = await session.withTransaction(async () => {
                const order = await lockOrder(item.orderId, session);
                // A confirmation or an explicit cancellation can win after the scan.
                if (order.state !== 'PENDING_ADVANCE') {
                    // A concurrently confirmed/released hold no longer matches. A
                    // still-held legacy row is inconsistent and needs the existing
                    // staff recovery queue. Never release stock on an advanced order.
                    if (item.legacy) {
                        await StockReservation.updateOne({
                            _id: item._id, orderId: order._id, orderManaged: { $ne: true },
                            state: 'held', expiresAt: item.expiresAt,
                        }, { $set: { failures: retryLimit, retryAt: now } }, { session });
                    }
                    return 0;
                }
                if (!item.legacy && (!order.advanceExpiresAt || order.advanceExpiresAt > now)) return 0;
                const funds = await ledger({ orderId: order._id }, session);
                if (order.priceSnapshot.advancePaise <= 0 || funds.paid > 0 || funds.review)
                    throw new AppError('Review a paid reservation before release', 409);
                await retainDebitClaims(order, session);
                const released = await releaseOrderStock(item.orderId, session, { expiredBefore: now });
                if (!released && (item.legacy || await StockReservation.exists({ orderId: order._id }).session(session)))
                    throw new AppError('Reservation changed before release', 409);
                transitionOrder(order, 'CANCELLED', { type: 'system' }, 'Advance payment window expired');
                await clearCommitments(order, session);
                await order.save({ session });
                let giftsReleased = 0;
                if (order.checkoutId && order.promotionGroupSize) {
                    // The qualifying advance expired. Do not strand a free item's confirmed reservation.
                    const gifts = await Order.find({
                        userId: order.userId, checkoutId: order.checkoutId, promotionId: order.promotionId,
                        promotionGroupSize: order.promotionGroupSize, 'priceSnapshot.totalPaise': 0,
                        state: { $in: ['CONFIRMED', 'ARTWORK_REVIEW'] },
                    }).limit(9).session(session);
                    for (const gift of gifts) {
                        transitionOrder(gift, 'CANCELLATION_REQUESTED', { type: 'system' }, 'Qualifying advance expired');
                        transitionOrder(gift, 'CANCELLED', { type: 'system' }, 'Qualifying advance expired');
                        giftsReleased += await releaseOrderStock(gift._id, session);
                        await clearCommitments(gift, session);
                        await gift.save({ session });
                    }
                }
                return released + giftsReleased;
            });
            releasedCount += released ?? 0;
        } catch (error) {
            const failures = (item.failures ?? 0) + 1;
            retryEvent('EXPIRY_FAILED');
            const retry = retryAt(failures, now.getTime());
            const update = item.legacy ? StockReservation.updateOne(
                { _id: item._id, state: 'held', failures: item.failures ?? { $exists: false } },
                { $set: { failures, retryAt: retry } },
            ) : Order.updateOne(
                { _id: item.orderId, state: 'PENDING_ADVANCE', expiryFailures: item.failures ?? { $exists: false } },
                { $set: { expiryFailures: failures, expiryRetryAt: retry } },
            );
            await update.catch(() => serviceEvent('EXPIRY_STORAGE', 'error'));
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
