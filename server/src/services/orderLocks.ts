import { pendingGateway } from './paymentAttempts';
import { type ClientSession, Types } from 'mongoose';
import Order, { type IOrder } from '../models/Order';
import Coupon from '../models/Coupon';
import Payment from '../models/Payment';
import { AppError } from '../utils/AppError';

// Write the order first. Concurrent stock, online and counter-payment transactions
// then conflict on the same document and retry with a fresh snapshot.
export async function lockOrder(id: string | Types.ObjectId, session: ClientSession) {
    if (!Types.ObjectId.isValid(id)) throw new AppError('Order not found', 404);
    const order = await Order.findOneAndUpdate(
        { _id: id },
        { $inc: { settlementRevision: 1 } },
        { session, returnDocument: 'after', timestamps: false },
    );
    if (!order) throw new AppError('Order not found', 404);
    return order;
}

// Parent lock and transaction are mandatory. A cancelled sale is independent
// of a debit that may still be captured at the provider.
export async function retainDebitClaims(order: IOrder, session: ClientSession) {
    await Payment.updateMany({
        orderId: order._id, ...pendingGateway,
        debitClaim: { $exists: false },
    }, { $set: { debitClaim: 'checking', checkAfter: new Date() } }, { session });
}

export async function clearCommitments(order: IOrder, session: ClientSession) {
    if (order.couponSnapshot) {
        // Codes can be renamed. Older orders only recorded the original code.
        const { couponId, code } = order.couponSnapshot;
        await Coupon.updateOne(
            { ...(couponId ? { _id: couponId } : { code }), redemptionCount: { $gt: 0 } },
            { $inc: { redemptionCount: -1 } },
            { session },
        );
    }
}

export { voidStates } from './finance';
