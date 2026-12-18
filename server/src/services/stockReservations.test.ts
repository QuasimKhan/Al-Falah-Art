import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import InventoryItem from '../models/InventoryItem';
import StockReservation from '../models/StockReservation';
import {
    confirmOrderStock,
    consumeOrderStock,
    releaseOrderStock,
    reserveOrderStock,
} from './stockReservations';

process.env.MONGO_URI ??= 'mongodb://127.0.0.1:27017/stock-reservation-test';
process.env.JWT_SECRET ??= 'stock-reservation-test-secret-with-at-least-32-characters';

test('atomic stock holds prevent overselling and confirmation, consumption, and release are retry-safe', async () => {
    const inventoryId = new mongoose.Types.ObjectId();
    const productId = new mongoose.Types.ObjectId();
    const orderIds = Array.from({ length: 3 }, () => new mongoose.Types.ObjectId());
    const inventory = { _id: inventoryId, onHandQuantity: 10, reservedQuantity: 0 };
    type TestReservation = {
        _id: mongoose.Types.ObjectId;
        orderId: mongoose.Types.ObjectId;
        inventoryItemId: mongoose.Types.ObjectId;
        quantity: number;
        state: string;
        expiresAt?: Date;
    } & Record<string, unknown>;
    const reservations: TestReservation[] = [];
    const originalInventoryFindOne = InventoryItem.findOne;
    const originalInventoryUpdateOne = InventoryItem.updateOne;
    const originalReservationCreate = StockReservation.create;
    const originalReservationFindOne = StockReservation.findOne;
    const originalReservationFindOneAndUpdate = StockReservation.findOneAndUpdate;
    const originalReservationFind = StockReservation.find;
    const session = {} as mongoose.ClientSession;

    InventoryItem.findOne = (() => ({ session: async () => inventory })) as unknown as typeof InventoryItem.findOne;
    InventoryItem.updateOne = (async (filter: Record<string, unknown>, update: { $inc: Record<string, number> }) => {
        const increment = update.$inc;
        if ('$expr' in filter && inventory.onHandQuantity - inventory.reservedQuantity < increment.reservedQuantity) {
            return { modifiedCount: 0 };
        }
        inventory.onHandQuantity += increment.onHandQuantity ?? 0;
        inventory.reservedQuantity += increment.reservedQuantity ?? 0;
        return { modifiedCount: 1 };
    }) as unknown as typeof InventoryItem.updateOne;
    StockReservation.create = (async (documents: Array<Record<string, unknown>>) => {
        const created = documents.map((document) => ({
            ...document,
            _id: new mongoose.Types.ObjectId(),
        }) as unknown as TestReservation);
        reservations.push(...created);
        return created;
    }) as unknown as typeof StockReservation.create;
    StockReservation.findOne = ((filter: Record<string, unknown>) => ({
        session: async () => reservations.find((reservation) =>
            reservation.orderId.toString() === String(filter.orderId),
        ) ?? null,
    })) as unknown as typeof StockReservation.findOne;
    StockReservation.findOneAndUpdate = (async (
        filter: Record<string, unknown>,
        update: { $set: Record<string, unknown>; $unset?: Record<string, number> },
    ) => {
        const reservation = reservations.find((item) => {
            const stateCondition = filter.state as string | { $in?: string[] } | undefined;
            const stateMatches = typeof stateCondition === 'string'
                ? item.state === stateCondition
                : !stateCondition?.$in || stateCondition.$in.includes(String(item.state));
            const idMatches = !filter._id || item._id.toString() === String(filter._id);
            const orderMatches = !filter.orderId || item.orderId.toString() === String(filter.orderId);
            return stateMatches && idMatches && orderMatches;
        });
        if (!reservation) return null;
        Object.assign(reservation, update.$set);
        if (update.$unset) for (const key of Object.keys(update.$unset)) delete reservation[key];
        return reservation;
    }) as unknown as typeof StockReservation.findOneAndUpdate;
    StockReservation.find = ((filter: Record<string, unknown>) => ({
        session: async () => reservations.filter((item) => {
            const state = filter.state as { $in?: string[]; } | string;
            const active = typeof state === 'string' ? item.state === state : state.$in?.includes(String(item.state));
            const expiry = filter.expiresAt as { $lte?: Date } | undefined;
            return item.orderId.toString() === String(filter.orderId) && active &&
                (!expiry?.$lte || (item.expiresAt && item.expiresAt <= expiry.$lte));
        }),
    })) as unknown as typeof StockReservation.find;

    try {
        const outcomes = await Promise.allSettled(orderIds.slice(0, 2).map((orderId) => reserveOrderStock({
            orderId,
            productId,
            quantity: 7,
            session,
            holdForPayment: true,
        })));
        assert.equal(outcomes.filter((outcome) => outcome.status === 'fulfilled').length, 1);
        assert.equal(outcomes.filter((outcome) => outcome.status === 'rejected').length, 1);
        assert.equal(inventory.reservedQuantity, 7);
        const held = reservations[0];
        const heldOrderId = held.orderId;
        assert.equal(await confirmOrderStock(heldOrderId, session), true);
        assert.equal(await confirmOrderStock(heldOrderId, session), false);
        assert.equal(await consumeOrderStock(heldOrderId, session), true);
        assert.equal(await consumeOrderStock(heldOrderId, session), false);
        assert.deepEqual(inventory, { _id: inventoryId, onHandQuantity: 3, reservedQuantity: 0 });

        await reserveOrderStock({
            orderId: orderIds[2],
            productId,
            quantity: 2,
            session,
            holdForPayment: true,
        });
        assert.equal(await releaseOrderStock(orderIds[2], session), 1);
        assert.equal(await releaseOrderStock(orderIds[2], session), 0);
        assert.equal(inventory.reservedQuantity, 0);
    } finally {
        InventoryItem.findOne = originalInventoryFindOne;
        InventoryItem.updateOne = originalInventoryUpdateOne;
        StockReservation.create = originalReservationCreate;
        StockReservation.findOne = originalReservationFindOne;
        StockReservation.findOneAndUpdate = originalReservationFindOneAndUpdate;
        StockReservation.find = originalReservationFind;
    }
});
