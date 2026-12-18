import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import Order from '../models/Order';
import Payment, { type IPayment } from '../models/Payment';
import Enquiry from '../models/Enquiry';
import StockReservation from '../models/StockReservation';
import { getRazorpayInstance } from '../config/razorpay';
import { serverEnvironment } from '../config/env';
import { AppError } from '../utils/AppError';
import { queueOrderMilestone } from '../services/communications';
import { confirmOrderStock } from '../services/stockReservations';
import { createRequestFingerprint, isDuplicateKeyError, readIdempotencyKey } from '../services/idempotency';

export async function createOrderPayment(req: Request, res: Response, next: NextFunction) {
    try {
        const order = await Order.findOne({ _id: req.params.id, userId: req.user?._id });
        if (!order) throw new AppError('Order not found', 404);
        const idempotencyKey = readIdempotencyKey(req.get('Idempotency-Key'));
        if (!idempotencyKey) throw new AppError('A valid Idempotency-Key header is required', 400);
        const purpose = req.body.purpose === 'balance' ? 'balance' : req.body.purpose === 'advance' ? 'advance' : null;
        if (!purpose) throw new AppError('Payment purpose must be advance or balance', 400);
        const paid = await Payment.aggregate([{ $match: { orderId: order._id, status: 'verified' } }, { $group: { _id: null, total: { $sum: '$amountPaise' } } }]);
        const remaining = Math.max(0, order.priceSnapshot.totalPaise - (paid[0]?.total ?? 0));
        const advanceRemaining = Math.max(0, order.priceSnapshot.advancePaise - (paid[0]?.total ?? 0));
        const amountPaise = purpose === 'advance' ? advanceRemaining : remaining;
        if (purpose === 'advance' && order.state !== 'PENDING_ADVANCE') throw new AppError('Advance payment is not due', 409);
        const balanceReady = order.state === 'READY_FOR_DISPATCH' ||
            (order.fulfillmentMode === 'pickup' && order.state === 'READY_FOR_PICKUP');
        if (purpose === 'balance' && !balanceReady) throw new AppError('Balance payment is available when the order is ready', 409);
        if (amountPaise <= 0) throw new AppError('No payment is due', 409);
        const now = new Date();
        const requestFingerprint = createRequestFingerprint({ orderId: order.id, purpose, amountPaise });
        const existingRequest = await Payment.findOne({ userId: order.userId, idempotencyKey });
        if (existingRequest) {
            if (existingRequest.requestFingerprint !== requestFingerprint) {
                throw new AppError('This idempotency key was already used for a different payment request', 409);
            }
            if (existingRequest.expiresAt && existingRequest.expiresAt <= now) {
                existingRequest.status = 'failed';
                await existingRequest.save();
                throw new AppError('This payment attempt expired. Start a new payment attempt.', 409);
            }
            if (existingRequest.status !== 'pending') {
                throw new AppError('This payment attempt is no longer active. Start a new payment attempt.', 409);
            }
            if (!existingRequest.razorpayOrderId) {
                throw new AppError('Payment checkout is initializing. Retry this request shortly with the same key.', 409);
            }
            return res.status(200).json({
                success: true,
                data: {
                    orderId: existingRequest.razorpayOrderId,
                    amount: existingRequest.amountPaise,
                    currency: existingRequest.currency,
                    keyId: serverEnvironment.RAZORPAY_KEY_ID,
                    purpose,
                },
            });
        }
        const stockReservation = purpose === 'advance'
            ? await StockReservation.findOne({ orderId: order._id })
            : null;
        if (stockReservation && (
            stockReservation.state !== 'held' ||
            !stockReservation.expiresAt ||
            stockReservation.expiresAt <= now
        )) {
            throw new AppError('The stock hold has expired. Place a new order before paying.', 409);
        }
        const expiresAt = stockReservation?.expiresAt ?? new Date(now.getTime() + 30 * 60_000);
        await Payment.updateMany(
            { orderId: order._id, purpose, status: 'pending', expiresAt: { $lte: now } },
            { $set: { status: 'failed' } },
        );
        const pendingPayment = await Payment.findOne({
            orderId: order._id,
            purpose,
            amountPaise,
            status: 'pending',
            expiresAt: { $gt: now },
        }).sort({ createdAt: -1 });
        if (pendingPayment) {
            if (!pendingPayment.razorpayOrderId) {
                throw new AppError('Payment checkout is initializing. Retry this request shortly with the same key.', 409);
            }
            return res.status(200).json({
                success: true,
                data: {
                    orderId: pendingPayment.razorpayOrderId,
                    amount: amountPaise,
                    currency: 'INR',
                    keyId: serverEnvironment.RAZORPAY_KEY_ID,
                    purpose,
                },
            });
        }
        let pendingAttempt: IPayment;
        try {
            [pendingAttempt] = await Payment.create([{
                orderId: order._id,
                userId: order.userId,
                customerId: order.customerId,
                amountPaise,
                currency: 'INR',
                purpose,
                provider: 'razorpay',
                method: 'razorpay',
                status: 'pending',
                expiresAt,
                idempotencyKey,
                requestFingerprint,
            }]);
        } catch (error) {
            if (!isDuplicateKeyError(error)) throw error;
            const concurrentAttempt = await Payment.findOne({
                orderId: order._id,
                purpose,
                amountPaise,
                status: 'pending',
                expiresAt: { $gt: now },
            }).sort({ createdAt: -1 });
            if (concurrentAttempt?.razorpayOrderId) {
                return res.status(200).json({
                    success: true,
                    data: {
                        orderId: concurrentAttempt.razorpayOrderId,
                        amount: concurrentAttempt.amountPaise,
                        currency: concurrentAttempt.currency,
                        keyId: serverEnvironment.RAZORPAY_KEY_ID,
                        purpose,
                    },
                });
            }
            if (concurrentAttempt) throw new AppError('Payment checkout is initializing. Retry this request shortly.', 409);
            if (await Payment.exists({ orderId: order._id, purpose, status: 'pending', expiresAt: { $gt: now } })) {
                throw new AppError('A different payment amount is already active. Finish or wait for that checkout to expire.', 409);
            }
            const duplicateRequest = await Payment.findOne({ userId: order.userId, idempotencyKey });
            if (duplicateRequest?.requestFingerprint === requestFingerprint && duplicateRequest.razorpayOrderId) {
                return res.status(200).json({
                    success: true,
                    data: {
                        orderId: duplicateRequest.razorpayOrderId,
                        amount: duplicateRequest.amountPaise,
                        currency: duplicateRequest.currency,
                        keyId: serverEnvironment.RAZORPAY_KEY_ID,
                        purpose,
                    },
                });
            }
            throw error;
        }
        try {
            const razorpayOrder = await getRazorpayInstance().orders.create({ amount: amountPaise, currency: 'INR', receipt: `${order.orderNumber}-${purpose}`.slice(0, 40) });
            pendingAttempt.razorpayOrderId = razorpayOrder.id;
            await pendingAttempt.save();
        } catch (error) {
            pendingAttempt.status = 'failed';
            await pendingAttempt.save();
            throw error;
        }
        res.status(201).json({ success: true, data: { orderId: pendingAttempt.razorpayOrderId, amount: amountPaise, currency: 'INR', keyId: serverEnvironment.RAZORPAY_KEY_ID, purpose } });
    } catch (error) { next(error); }
}

export async function recordOfflinePayment(req: Request, res: Response, next: NextFunction) {
    const session = await mongoose.startSession();
    let payment: IPayment | undefined;
    try {
        const amountPaise = Number(req.body.amountPaise);
        const method = req.body.method;
        if (!Number.isSafeInteger(amountPaise) || amountPaise < 1 || !['cash', 'upi', 'card', 'bank_transfer'].includes(method)) throw new AppError('Enter a valid amount and offline payment method', 400);
        await session.withTransaction(async () => {
            const order = await Order.findById(req.params.id).session(session);
            if (!order) throw new AppError('Order not found', 404);
            if (order.fulfillmentMode !== 'pickup' || !['READY_FOR_PICKUP', 'READY_FOR_DISPATCH'].includes(order.state)) {
                throw new AppError('In-shop payment recording is available for pickup balances after the order is ready', 409);
            }
            const expiryCutoff = new Date(Date.now() - 30 * 60_000);
            if (await Payment.exists({ orderId: order._id, status: 'pending', expiresAt: { $gt: new Date() } }).session(session)) throw new AppError('A Razorpay checkout is still active. Let it expire or finish before recording an in-shop payment.', 409);
            await Payment.updateMany({ orderId: order._id, status: 'pending', createdAt: { $lt: expiryCutoff } }, { $set: { status: 'failed' } }, { session });
            const paid = await Payment.aggregate([{ $match: { orderId: order._id, status: 'verified' } }, { $group: { _id: null, total: { $sum: '$amountPaise' } } }]).session(session);
            const settled = paid[0]?.total ?? 0;
            if (settled + amountPaise > order.priceSnapshot.totalPaise) throw new AppError('Payment exceeds the outstanding balance', 400);
            await Payment.updateMany({ orderId: order._id, status: 'pending' }, { $set: { status: 'failed' } }, { session });
            [payment] = await Payment.create([{ orderId: order._id, userId: order.userId, customerId: order.customerId, amountPaise, currency: 'INR', purpose: 'balance', provider: 'offline', method, status: 'verified', verifiedAt: new Date(), recordedBy: req.user?._id }], { session });
        });
        res.status(201).json({ success: true, data: payment });
    } catch (error) { next(error); }
    finally { await session.endSession(); }
}

export async function settleRazorpayWebhook(req: Request, res: Response, next: NextFunction) {
    const secret = serverEnvironment.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return res.status(503).json({ success: false, message: 'Payment webhook is not configured' });
    const signature = req.get('x-razorpay-signature') ?? '';
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const expected = Buffer.from(crypto.createHmac('sha256', secret).update(rawBody).digest('hex'));
    const supplied = Buffer.from(signature);
    if (!signature || expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) return res.status(400).json({ success: false, message: 'Invalid signature' });
    const session = await mongoose.startSession();
    try {
        const payload = JSON.parse(rawBody.toString('utf8')) as { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number; currency?: string } } } };
        const eventId = req.get('x-razorpay-event-id') ?? undefined;
        if (payload.event === 'payment.failed') {
            const entity = payload.payload?.payment?.entity;
            if (!entity?.order_id) return res.json({ success: true, ignored: true });
            await session.withTransaction(async () => {
                const failed = await Payment.findOne({ razorpayOrderId: entity.order_id, status: 'pending' }).session(session);
                if (failed) { failed.status = 'failed'; await failed.save({ session }); }
            });
            return res.json({ success: true });
        }
        if (!['payment.captured', 'order.paid'].includes(payload.event ?? '')) return res.json({ success: true, ignored: true });
        const entity = payload.payload?.payment?.entity;
        if (!entity?.id || !entity.order_id || !entity.amount || entity.currency !== 'INR') throw new AppError('Razorpay payment payload is incomplete', 400);
        let advancedOrderId: string | undefined;
        await session.withTransaction(async () => {
            if (eventId && await Payment.exists({ razorpayEventId: eventId }).session(session)) return;
            const payment = await Payment.findOne({ razorpayOrderId: entity.order_id }).session(session);
            const expectedAmount = payment?.amountPaise ?? Math.round((payment?.amount ?? 0) * 100);
            if (!payment || expectedAmount !== entity.amount) throw new AppError('Payment order or amount does not match', 400);
            if (payment.status === 'verified') return;
            if (payment.status !== 'pending') throw new AppError('The payment attempt is no longer active and needs manual reconciliation', 409);
            if (payment.expiresAt && payment.expiresAt < new Date()) throw new AppError('The captured payment belongs to an expired order and needs manual reconciliation', 409);
            payment.status = 'verified'; payment.razorpayPaymentId = entity.id; payment.razorpayEventId = eventId; payment.verifiedAt = new Date();
            await payment.save({ session });
            if (payment.orderId && payment.purpose === 'advance') {
                const order = await Order.findById(payment.orderId).session(session);
                if (order?.state === 'PENDING_ADVANCE') {
                    await confirmOrderStock(order._id, session);
                    const { transitionOrder } = await import('../services/orderTransitions');
                    transitionOrder(order, 'ARTWORK_REVIEW', { type: 'system' }, 'Razorpay advance verified');
                    await order.save({ session });
                    advancedOrderId = order.id;
                }
            }
            if (payment.enquiryId) {
                const enquiry = await Enquiry.findById(payment.enquiryId).session(session);
                if (enquiry) { enquiry.status = 'Payment Confirmed'; await enquiry.save({ session }); }
            }
        });
        if (advancedOrderId) void queueOrderMilestone(advancedOrderId, 'advance_received', 'Advance received', 'Your advance payment is verified. The studio will review your artwork and print brief before design starts.').catch((error) => console.error('[ORDER_NOTIFICATION]', error));
        return res.json({ success: true });
    } catch (error) { next(error); }
    finally { await session.endSession(); }
}
