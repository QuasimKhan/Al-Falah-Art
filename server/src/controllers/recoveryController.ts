import { receiptPaise } from '../services/paymentReporting';
import { type RequestHandler } from 'express';
import mongoose from 'mongoose';
import GatewayEvent from '../models/GatewayEvent';
import StockReservation from '../models/StockReservation';
import EmailJob from '../models/EmailJob';
import InventoryItem from '../models/InventoryItem';
import Order from '../models/Order';
import Payment from '../models/Payment';
import { getRazorpayInstance } from '../config/razorpay';
import { lockOrder } from '../services/orderLocks';
import { transitionOrder } from '../services/orderTransitions';
import { AppError } from '../utils/AppError';
import { uploadPrivateArtwork, cleanupPrivateArtworkAssets } from '../services/privateAssets';
import { inspectPrintArtwork } from '../services/printArtworkValidation';
import Product from '../models/Product';

export const operations: RequestHandler = async (_req, res) => {
    const [states, issues, holds, emails, stock, totals] = await Promise.all([
        Order.aggregate([{ $group: { _id: '$state', count: { $sum: 1 } } }]),
        GatewayEvent.find({ outcome: 'review' }).sort({ createdAt: 1 }).limit(50).lean(),
        StockReservation.find({ state: 'held', failures: { $gte: 6 } })
            .limit(50)
            .lean(),
        EmailJob.find({ attempts: { $gte: 6 }, deliveredAt: { $exists: false } })
            .select('_id subject')
            .limit(50)
            .lean(),
        InventoryItem.countDocuments({
            $expr: { $lte: [{ $subtract: ['$onHandQuantity', '$reservedQuantity'] }, 10] },
        }),
        Payment.aggregate([
            { $match: { status: 'verified' } },
            { $group: { _id: null, total: { $sum: receiptPaise } } },
        ]),
    ]);
    res.json({
        data: {
            states: Object.fromEntries(states.map((row) => [row._id, row.count])),
            issues,
            holds,
            emails,
            stock,
            revenue: totals[0]?.total ?? 0,
        },
    });
};

async function verifyRefund(id: string, amount: number) {
    const payment = await getRazorpayInstance().payments.fetch(id);
    if (
        payment.id !== id ||
        payment.currency !== 'INR' ||
        Number(payment.amount) !== amount ||
        payment.amount_refunded !== amount ||
        payment.status !== 'refunded'
    ) {
        throw new AppError('Full refund has not yet been verified by Razorpay. Complete it in Razorpay first.', 409);
    }
}

export const recover: RequestHandler = async (req, res) => {
    const id = String(req.params.id);
    if (req.body.kind === 'email') {
        await EmailJob.updateOne(
            { _id: id, attempts: { $gte: 6 }, deliveredAt: { $exists: false } },
            { $set: { attempts: 0, nextAttemptAt: new Date() } },
        );
    } else if (req.body.kind === 'stock') {
        await StockReservation.updateOne(
            { _id: id, state: 'held', failures: { $gte: 6 } },
            { $unset: { failures: 1, retryAt: 1 } },
        );
    } else if (req.body.kind === 'capture') {
        const event = await GatewayEvent.findOne({ _id: id, outcome: 'review' });
        if (!event?.paymentId || !event.amountPaise) throw new AppError('Capture not found', 404);
        await verifyRefund(event.paymentId, event.amountPaise);
        event.outcome = 'refunded';
        event.resolvedAt = new Date();
        event.resolvedBy = req.user?._id;
        await event.save();
    } else if (req.body.kind === 'refund') {
        const payments = await Payment.find({ orderId: id, status: 'verified' });
        if (!payments.length) throw new AppError('No payment to refund', 409);
        for (const payment of payments) {
            if (!payment.razorpayPaymentId || !payment.amountPaise) throw new AppError('Check the payment record', 409);
            await verifyRefund(payment.razorpayPaymentId, payment.amountPaise);
        }
        await mongoose.connection.transaction(async (session) => {
            const order = await lockOrder(id, session);
            transitionOrder(
                order,
                'REFUNDED',
                { type: 'admin', id: req.user!._id.toString() },
                'Full refund verified with Razorpay',
            );
            const updated = await Payment.updateMany(
                { _id: { $in: payments.map((p) => p._id) }, status: 'verified' },
                { $set: { status: 'refunded', refundedAt: new Date() } },
                { session },
            );
            if (updated.modifiedCount !== payments.length)
                throw new AppError('Payment changed. Refresh and retry.', 409);
            order.amountPaid = 0;
            await order.save({ session });
        });
    } else throw new AppError('Unknown recovery action', 400);
    res.json({ success: true });
};

export const requestCancellation: RequestHandler = async (req, res) => {
    const note = String(req.body.note || '').trim();
    if (!note || note.length > 1000) throw new AppError('Enter a reason of up to 1,000 characters', 400);
    await mongoose.connection.transaction(async (session) => {
        const order = await lockOrder(String(req.params.id), session);
        if (!order.userId.equals(req.user!._id)) throw new AppError('Order not found', 404);
        transitionOrder(order, 'CANCELLATION_REQUESTED', { type: 'customer', id: req.user!._id.toString() }, note);
        await order.save({ session });
    });
    res.json({ success: true });
};

export const reviseArtwork: RequestHandler = async (req, res) => {
    const id = String(req.params.id);
    const order = await Order.findOne({ _id: id, userId: req.user!._id, state: 'ARTWORK_CHANGES_REQUIRED' });
    if (!order || order.designSourceSnapshot?.source !== 'customer_artwork')
        throw new AppError('No artwork update requested', 409);
    if (!req.file) throw new AppError('Choose your corrected artwork', 400);
    const product = await Product.findById(order.productSnapshot.productId);
    const metadata = inspectPrintArtwork(
        req.file.buffer,
        req.file.mimetype,
        product?.printSpecificationOptions?.minimumImageResolutionPx,
    );
    const asset = await uploadPrivateArtwork(req.file, metadata.mimeType);
    try {
        const file = {
            storageKey: asset.publicId,
            originalName: req.file.originalname,
            mimeType: metadata.mimeType,
            sizeBytes: req.file.size,
        };
        // Append only. The original submission remains available to the studio.
        await mongoose.connection.transaction(async (session) => {
            const current = await lockOrder(id, session);
            if (current.state !== 'ARTWORK_CHANGES_REQUIRED') throw new AppError('The order has changed', 409);
            transitionOrder(
                current,
                'ARTWORK_REVIEW',
                { type: 'customer', id: req.user!._id.toString() },
                'Corrected artwork uploaded. Use the latest file.',
            );
            await current.save({ session });
            await Order.updateOne(
                { _id: current._id },
                { $push: { attachments: file } },
                { session, overwriteImmutable: true, runValidators: true },
            );
        });
    } catch (error) {
        await cleanupPrivateArtworkAssets([asset]);
        throw error;
    }
    res.json({ success: true });
};
