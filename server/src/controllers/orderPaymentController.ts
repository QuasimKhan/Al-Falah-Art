import { ledger, refreshSummary, money } from '../services/finance';
import GatewayEvent from '../models/GatewayEvent';
import { lockOrder } from '../services/orderLocks';
import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { transitionOrder } from '../services/orderTransitions';
import Payment, { type IPayment } from '../models/Payment';
import Order from '../models/Order';
import Enquiry from '../models/Enquiry';
import StockReservation from '../models/StockReservation';
import { getRazorpayInstance } from '../config/razorpay';
import { serverEnvironment } from '../config/env';
import { AppError } from '../utils/AppError';
import { confirmOrderStock } from '../services/stockReservations';
import { createRequestFingerprint, readIdempotencyKey } from '../services/idempotency';

export async function createOrderPayment(req: Request, res: Response, next: NextFunction) {
    try {
        const key = readIdempotencyKey(req.get('Idempotency-Key'));
        if (!key) throw new AppError('A valid Idempotency-Key header is required', 400);
        const purpose = req.body.purpose;
        if (purpose !== 'advance' && purpose !== 'balance') throw new AppError('Select advance or balance', 400);
        const orderId = String(req.params.id);
        if (!mongoose.isObjectIdOrHexString(orderId)) throw new AppError('Order not found', 404);
        const expired = await Payment.findOne({
            orderId,
            userId: req.user!._id,
            status: 'pending',
            purpose,
            $or: [{ expiresAt: { $lte: new Date() } }, { verificationPending: true }],
        });
        if (expired) await reconcile(expired);
        const result = await mongoose.connection.transaction(async (session) => {
            const order = await lockOrder(String(req.params.id), session);
            if (!order.userId.equals(req.user?._id)) throw new AppError('Order not found', 404);
            const allowed =
                purpose === 'advance'
                    ? order.state === 'PENDING_ADVANCE'
                    : order.state === 'READY_FOR_DISPATCH' ||
                      (order.fulfillmentMode === 'pickup' && order.state === 'READY_FOR_PICKUP');
            if (!allowed) throw new AppError('Payment is not due at this stage', 409);
            if (await GatewayEvent.exists({ orderId: order._id, outcome: 'review' }).session(session))
                throw new AppError('A payment is under review. Please do not pay again.', 409);
            const paid = await totalPaid(order._id, session);
            const amountPaise =
                (purpose === 'advance' ? order.priceSnapshot.advancePaise : order.priceSnapshot.totalPaise) - paid;
            if (amountPaise <= 0) throw new AppError('No payment is due', 409);
            const now = new Date();
            const hold =
                purpose === 'advance' ? await StockReservation.findOne({ orderId: order._id }).session(session) : null;
            if (hold && (hold.state !== 'held' || !hold.expiresAt || hold.expiresAt <= now))
                throw new AppError('Stock hold expired. Please place a new order.', 409);
            const fingerprint = createRequestFingerprint({ orderId: order.id, purpose, amountPaise });
            const previous = await Payment.findOne({ userId: order.userId, idempotencyKey: key }).session(session);
            if (previous && previous.requestFingerprint !== fingerprint)
                throw new AppError('Checkout details changed. Refresh to continue.', 409);
            const active = await Payment.findOne({ orderId: order._id, purpose, status: 'pending' }).session(session);
            if (active) {
                if (active.amountPaise !== amountPaise) throw new AppError('A different checkout is active', 409);

                return { payment: active, created: false, number: order.orderNumber };
            }
            if (previous && previous.status !== 'failed')
                throw new AppError('This attempt ended. Start a new payment.', 409);
            const [payment] = await Payment.create(
                [
                    {
                        orderId: order._id,
                        userId: order.userId,
                        customerId: order.customerId,
                        amountPaise,
                        currency: 'INR',
                        purpose,
                        provider: 'razorpay',
                        method: 'razorpay',
                        status: 'pending',
                        leaseUntil: new Date(Date.now() + 30000),
                        expiresAt: hold?.expiresAt ?? new Date(now.getTime() + 1800000),
                        idempotencyKey: previous ? crypto.randomUUID() : key,
                        requestFingerprint: fingerprint,
                    },
                ],
                { session },
            );
            return { payment, created: true, number: order.orderNumber };
        });
        const { payment, created } = result;
        const gatewayOrderId = await initializeCheckout(payment, created);
        res.status(created ? 201 : 200).json({
            success: true,
            data: {
                orderId: gatewayOrderId,
                amount: payment.amountPaise,
                currency: 'INR',
                keyId: serverEnvironment.RAZORPAY_KEY_ID,
                purpose,
            },
        });
    } catch (error) {
        next(error);
    }
}

async function totalPaid(orderId: mongoose.Types.ObjectId, session: mongoose.ClientSession) {
    const paid = await Payment.aggregate([
        { $match: { orderId, status: 'verified' } },
        { $group: { _id: null, total: { $sum: '$amountPaise' } } },
    ]).session(session);
    return Number(paid[0]?.total ?? 0);
}

export async function recordOfflinePayment(req: Request, res: Response, next: NextFunction) {
    const session = await mongoose.startSession();
    let payment: IPayment | undefined;
    try {
        const amountPaise = Number(req.body.amountPaise);
        const method = req.body.method;
        if (
            !Number.isSafeInteger(amountPaise) ||
            amountPaise < 1 ||
            !['cash', 'upi', 'card', 'bank_transfer'].includes(method)
        )
            throw new AppError('Enter a valid amount and offline payment method', 400);
        if (!mongoose.isObjectIdOrHexString(req.params.id)) throw new AppError('Order not found', 404);
        const expired = await Payment.findOne({
            orderId: String(req.params.id),
            provider: 'razorpay',
            status: 'pending',
            expiresAt: { $lte: new Date() },
        });
        if (expired) await reconcile(expired);
        await session.withTransaction(async () => {
            const order = await lockOrder(String(req.params.id), session);
            const key = readIdempotencyKey(req.get('Idempotency-Key'));
            if (!key) throw new AppError('A payment reference is required', 400);
            const prior = await Payment.findOne({ userId: order.userId, idempotencyKey: key }).session(session);
            if (prior) {
                if (
                    prior.provider !== 'offline' ||
                    !prior.orderId?.equals(order._id) ||
                    prior.amountPaise !== amountPaise ||
                    prior.method !== method
                )
                    throw new AppError('Payment reference was already used', 409);
                payment = prior;
                return;
            }
            if (await GatewayEvent.exists({ orderId: order._id, outcome: 'review' }).session(session))
                throw new AppError('Resolve the online payment first', 409);
            if (!order) throw new AppError('Order not found', 404);
            if (
                order.fulfillmentMode !== 'pickup' ||
                !['READY_FOR_PICKUP', 'READY_FOR_DISPATCH'].includes(order.state)
            ) {
                throw new AppError(
                    'In-shop payment recording is available for pickup balances after the order is ready',
                    409,
                );
            }
            // A local timeout does not establish that the gateway has not debited the buyer.
            if (await Payment.exists({ orderId: order._id, status: 'pending' }).session(session))
                throw new AppError(
                    'A Razorpay checkout is still active. Verify it before taking a counter payment.',
                    409,
                );
            const paid = await Payment.aggregate([
                { $match: { orderId: order._id, status: 'verified' } },
                { $group: { _id: null, total: { $sum: '$amountPaise' } } },
            ]).session(session);
            const settled = paid[0]?.total ?? 0;
            if (settled + amountPaise > order.priceSnapshot.totalPaise)
                throw new AppError('Payment exceeds the outstanding balance', 400);
            await Payment.updateMany(
                { orderId: order._id, status: 'pending' },
                { $set: { status: 'failed' } },
                { session },
            );
            [payment] = await Payment.create(
                [
                    {
                        orderId: order._id,
                        userId: order.userId,
                        customerId: order.customerId,
                        amountPaise,
                        currency: 'INR',
                        purpose: 'balance',
                        provider: 'offline',
                        idempotencyKey: key,
                        method,
                        status: 'verified',
                        verifiedAt: new Date(),
                        recordedBy: req.user?._id,
                    },
                ],
                { session },
            );
            refreshSummary(order, (await ledger({ orderId: order._id }, session)).paid);
            await order.save({ session });
        });
        res.status(201).json({ success: true, data: payment });
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
}

export async function settleRazorpayWebhook(req: Request, res: Response, next: NextFunction) {
    const secret = serverEnvironment.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return res.status(503).json({ success: false, message: 'Payment webhook is not configured' });
    const signature = req.get('x-razorpay-signature') ?? '';
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const expected = Buffer.from(crypto.createHmac('sha256', secret).update(rawBody).digest('hex'));
    const supplied = Buffer.from(signature);
    if (!signature || expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied))
        return res.status(400).json({ success: false, message: 'Invalid signature' });
    try {
        const payload = JSON.parse(rawBody.toString('utf8')) as {
            event?: string;
            payload?: {
                payment?: {
                    entity?: { status?: string; id?: string; order_id?: string; amount?: number; currency?: string };
                };
            };
        };
        const eventId = req.get('x-razorpay-event-id') || crypto.createHash('sha256').update(rawBody).digest('hex');
        const entity = payload.payload?.payment?.entity;
        if (!['payment.captured', 'order.paid', 'payment.failed'].includes(payload.event ?? ''))
            return res.json({ success: true, ignored: true });
        if (
            typeof entity?.id !== 'string' ||
            !entity.id ||
            typeof entity.order_id !== 'string' ||
            !entity.order_id ||
            !Number.isSafeInteger(entity.amount) ||
            entity.amount! <= 0 ||
            entity.currency !== 'INR'
        )
            throw new AppError('Incomplete payment event', 400);
        if (entity.status && payload.event !== 'payment.failed' && entity.status !== 'captured')
            throw new AppError('Capture required', 400);
        await settle({ id: entity.id, order_id: entity.order_id, amount: entity.amount! }, payload.event!, eventId);
        return res.json({ success: true });
    } catch (error) {
        next(error instanceof SyntaxError ? new AppError('Invalid event', 400) : error);
    }
}

type Capture = { id: string; order_id: string; amount: number };
async function settle(entity: Capture, kind: string, eventId: string) {
    const gatewayOrderId = entity.order_id;
    const match = await Payment.findOne({ razorpayOrderId: gatewayOrderId }).select('orderId enquiryId').lean();
    if (!match) {
        if (kind !== 'payment.failed')
            await GatewayEvent.updateOne(
                { captureKey: entity.id },
                {
                    $setOnInsert: {
                        eventId,
                        captureKey: entity.id,
                        kind: kind,
                        gatewayOrderId,
                        paymentId: entity.id,
                        amountPaise: entity.amount,
                        outcome: 'review',
                        reason: 'Unmatched provider order',
                    },
                },
                { upsert: true },
            );
        return;
    }
    await mongoose.connection.transaction(async (session) => {
        const order =
            match.orderId && (await Order.exists({ _id: match.orderId }).session(session))
                ? await lockOrder(match.orderId, session)
                : null;
        const legacy = match.enquiryId
            ? await Enquiry.findOneAndUpdate(
                  { _id: match.enquiryId },
                  { $inc: { settlementRevision: 1 } },
                  { session, returnDocument: 'after', timestamps: false },
              )
            : null;
        const payment = await Payment.findById(match._id).session(session);
        if (!payment) throw new AppError('Unknown payment order', 409);
        if (await GatewayEvent.exists({ eventId }).session(session)) return;
        const event = new GatewayEvent({
            eventId,
            kind: kind,
            gatewayOrderId,
            paymentId: entity.id,
            orderId: payment.orderId,
            enquiryId: payment.enquiryId,
            amountPaise: entity.amount,
            outcome: 'recorded',
        });
        const review = async (reason: string) => {
            event.captureKey = entity.id;
            event.reason = reason;
            event.outcome = 'review';
            await event.save({ session });
        };
        // A failed attempt does not close a gateway order. A UPI retry may still settle.
        if (kind === 'payment.failed') {
            if (payment.status === 'pending' && payment.verificationPending) {
                payment.checkAfter = new Date();
                await payment.save({ session });
            }
            await event.save({ session });
            return;
        }
        if (
            payment.razorpayPaymentId === entity.id ||
            (await GatewayEvent.exists({
                paymentId: entity.id,
                outcome: { $in: ['review', 'settled', 'refunded'] },
            }).session(session))
        ) {
            await event.save({ session });
            return;
        }
        event.captureKey = entity.id;
        if ((payment.amountPaise ?? Math.round((payment.amount ?? 0) * 100)) !== entity.amount)
            return review('Amount mismatch');
        if (!['pending', 'Pending', 'failed', 'Failed'].includes(payment.status)) return review('Additional capture');

        if (order) {
            const advance = payment.purpose === 'advance';
            const due =
                (advance ? order.priceSnapshot.advancePaise : order.priceSnapshot.totalPaise) -
                (await totalPaid(order._id, session));
            if (
                due !== entity.amount ||
                (advance
                    ? order.state !== 'PENDING_ADVANCE'
                    : !['READY_FOR_PICKUP', 'READY_FOR_DISPATCH'].includes(order.state))
            )
                return review('Order no longer payable');
            if (advance) {
                const stock = await StockReservation.findOne({ orderId: order._id }).session(session);
                const now = new Date();
                if (stock && (stock.state !== 'held' || !stock.expiresAt || stock.expiresAt <= now))
                    return review('Inventory hold expired');
                await confirmOrderStock(order._id, session, now);
                transitionOrder(order, 'ARTWORK_REVIEW', { type: 'system' }, 'Razorpay advance verified');
            }
            await Payment.updateMany(
                { orderId: order._id, _id: { $ne: payment._id }, status: 'pending' },
                { $set: { status: 'failed' } },
                { session },
            );
        } else if (legacy) {
            const paid = (await ledger({ enquiryId: legacy._id }, session)).paid;
            const total = Math.round(legacy.pricingSnapshot.totalPayable * 100);
            const advance = Math.round(legacy.pricingSnapshot.advanceRequired * 100);
            const due = (payment.purpose === 'advance' ? advance : total) - paid;
            if (legacy.status !== 'Awaiting Payment' || due !== entity.amount || due <= 0)
                return review('Legacy enquiry already settled or closed');
            await Payment.updateMany(
                { enquiryId: legacy._id, _id: { $ne: payment._id }, status: { $in: ['pending', 'Pending'] } },
                { $set: { status: 'failed' } },
                { session },
            );
        } else return review('Missing order');
        payment.status = 'verified';
        payment.verificationPending = false;
        payment.razorpayPaymentId = entity.id;
        payment.razorpayEventId = eventId;
        payment.verifiedAt = new Date();
        await payment.save({ session });
        if (order) {
            refreshSummary(order, (await ledger({ orderId: order._id }, session)).paid);
            await order.save({ session });
        } else if (legacy) {
            refreshSummary(legacy, (await ledger({ enquiryId: legacy._id }, session)).paid);
            await legacy.save({ session });
        }
        event.outcome = 'settled';
        await event.save({ session });
    });
}

export async function verifyPayment(req: Request, res: Response, next: NextFunction) {
    try {
        const {
            razorpay_order_id: oid,
            razorpay_payment_id: pid,
            razorpay_signature: sig,
            trackingToken,
        } = req.body ?? {};
        if (
            ![oid, pid].every((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(x)) ||
            typeof sig !== 'string' ||
            !/^[a-f0-9]{64}$/i.test(sig)
        )
            throw new AppError('Invalid checkout', 400);
        const attempt = await Payment.findOne({ razorpayOrderId: oid });
        const denied = new AppError('Checkout not found', 404);
        if (!attempt) throw denied;
        if (attempt.orderId) {
            if (
                trackingToken !== undefined ||
                !req.user ||
                !attempt.userId?.equals(req.user._id) ||
                !(await Order.exists({ _id: attempt.orderId, userId: req.user._id }))
            )
                throw denied;
        } else if (
            typeof trackingToken !== 'string' ||
            !trackingToken ||
            !attempt.enquiryId ||
            !(await Enquiry.exists({ _id: attempt.enquiryId, trackingToken }))
        )
            throw denied;
        const secret = serverEnvironment.RAZORPAY_KEY_SECRET;
        if (!secret) throw new AppError('Payment verification unavailable', 503);
        const digest = crypto
            .createHmac('sha256', secret)
            .update(attempt.razorpayOrderId + '|' + pid)
            .digest();
        if (!crypto.timingSafeEqual(digest, Buffer.from(sig, 'hex'))) throw new AppError('Invalid signature', 400);
        if (attempt.razorpayPaymentId !== pid) {
            const provider = await bounded(getRazorpayInstance().payments.fetch(pid)).catch(() => null);
            if (
                provider &&
                (provider.id !== pid ||
                    provider.order_id !== oid ||
                    provider.currency !== 'INR' ||
                    Number(provider.amount) !== money(attempt))
            )
                throw new AppError('Payment details do not match checkout', 409);
            if (!provider || provider.status !== 'captured' || provider.captured !== true) {
                if (provider?.status === 'failed') throw new AppError('Payment failed. Retry checkout.', 409);
                await Payment.updateOne(
                    { _id: attempt._id, status: 'pending' },
                    { $set: { verificationPending: true, checkAfter: new Date() } },
                );
                return res.status(202).json({ success: true, data: { pending: true } });
            }
            await settle({ id: pid, order_id: oid, amount: money(attempt) }, 'checkout.verified', 'verify:' + pid);
        }
        const receipt = await Payment.findOne({ _id: attempt._id, razorpayPaymentId: pid, status: 'verified' });
        if (!receipt) throw new AppError('Payment needs review. Do not pay again.', 409);
        const job = attempt.orderId ? await Order.findById(attempt.orderId) : await Enquiry.findById(attempt.enquiryId);
        if (!job) throw denied;
        res.set('Cache-Control', 'no-store').json({
            success: true,
            data: {
                status: job.status,
                paymentStatus: job.paymentStatus,
                amountPaid: job.amountPaid,
                balanceDue: job.balanceDue,
                paymentSummary: { settledPaise: job.amountPaid, outstandingPaise: job.balanceDue },
            },
        });
    } catch (error) {
        next(error);
    }
}

async function bounded<T>(operation: Promise<T>) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            operation,
            new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new AppError('Provider timeout', 503)), 10000);
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
}

export async function initializeCheckout(payment: IPayment, created: boolean) {
    if (payment.verificationPending)
        throw new AppError('Checking an earlier debit. Please check status before retrying.', 409);
    if (payment.razorpayOrderId) {
        if (payment.expiresAt && payment.expiresAt <= new Date()) {
            await reconcile(payment);
            throw new AppError('Checkout refreshed. Check the current balance before retrying.', 409);
        }
        return payment.razorpayOrderId;
    }
    const gateway = getRazorpayInstance();
    let id: string | undefined;
    if (!created) {
        // Allow a concurrent creator to finish, then recover by the immutable merchant receipt.
        for (let n = 0; n < 10; n++) {
            const active = await Payment.findById(payment._id);
            if (active?.status !== 'pending') throw new AppError('Refresh payment status', 409);
            if (active.razorpayOrderId) return active.razorpayOrderId;
            if (!active.leaseUntil || active.leaseUntil.getTime() <= Date.now()) break;
            await new Promise((resolve) => setTimeout(resolve, 125));
        }
        const found = await bounded(gateway.orders.all({ receipt: payment._id.toString() }));
        const matches = found.items.filter(
            (p) => p.receipt === payment._id.toString() && p.currency === 'INR' && Number(p.amount) === money(payment),
        );
        if (matches.length === 1) id = matches[0].id;
        else if (matches.length === 0 && !found.items.length) {
            const lease = await Payment.updateOne(
                {
                    _id: payment._id,
                    status: 'pending',
                    razorpayOrderId: { $exists: false },
                    $or: [{ leaseUntil: { $lte: new Date() } }, { leaseUntil: { $exists: false } }],
                },
                { $set: { leaseUntil: new Date(Date.now() + 30000) } },
            );
            if (!lease.modifiedCount) throw new AppError('Checkout is initializing. Retry shortly.', 409);
        } else throw new AppError('Payment reference needs review', 409);
    }
    if (!id) {
        try {
            id = (
                await bounded(
                    gateway.orders.create({ amount: money(payment), currency: 'INR', receipt: payment._id.toString() }),
                )
            ).id;
        } catch {
            await Payment.updateOne(
                { _id: payment._id, status: 'pending' },
                { $set: { checkAfter: new Date(Date.now() + 30000) } },
            );
            throw new AppError('Checking the payment provider. Please retry shortly.', 503);
        }
    }
    const saved = await Payment.findOneAndUpdate(
        {
            _id: payment._id,
            status: 'pending',
            $or: [{ razorpayOrderId: { $exists: false } }, { razorpayOrderId: id }],
        },
        { $set: { razorpayOrderId: id, checkAfter: new Date(Date.now() + 60000) }, $unset: { leaseUntil: 1 } },
    );
    if (!saved || !id) throw new AppError('Refresh payment status', 409);
    return id;
}

export async function reconcile(payment: IPayment) {
    if (!payment.razorpayOrderId) {
        if (payment.expiresAt && payment.expiresAt <= new Date()) {
            const matches = await bounded(getRazorpayInstance().orders.all({ receipt: payment._id.toString() }));
            if (!matches.items.length) {
                await Payment.updateOne(
                    { _id: payment._id, status: 'pending', razorpayOrderId: { $exists: false } },
                    { $set: { status: 'failed' } },
                );
                return;
            }
        }
        await initializeCheckout(payment, false);
        return;
    }
    const id = payment.razorpayOrderId;
    const payments = await bounded(getRazorpayInstance().orders.fetchPayments(id));
    let unresolved = false;
    for (const item of payments.items) {
        if (item.order_id !== id || item.currency !== 'INR') throw new AppError('Check payment reference', 409);
        if (item.status === 'captured' && item.captured === true)
            await settle({ id: item.id, order_id: id, amount: Number(item.amount) }, 'reconciled', 'sync:' + item.id);
        if (item.status !== 'failed') unresolved = true;
    }
    if (unresolved)
        await Payment.updateOne({ _id: payment._id, status: 'pending' }, { $set: { verificationPending: true } });
    else if (payments.items.length)
        await Payment.updateOne({ _id: payment._id, status: 'pending' }, { $unset: { verificationPending: 1 } });
    if (!unresolved && payment.expiresAt && payment.expiresAt <= new Date()) {
        await mongoose.connection.transaction(async (session) => {
            if (payment.orderId) await lockOrder(payment.orderId, session);
            else await Enquiry.updateOne({ _id: payment.enquiryId }, { $inc: { settlementRevision: 1 } }, { session });
            await Payment.updateOne(
                { _id: payment._id, status: 'pending' },
                { $set: { status: 'failed' } },
                { session },
            );
        });
    }
}
export async function reconcilePending() {
    for (let i = 0; i < 12; i++) {
        const p = await Payment.findOneAndUpdate(
            {
                provider: 'razorpay',
                status: 'pending',
                $or: [
                    { checkAfter: { $lte: new Date() } },
                    { checkAfter: { $exists: false }, createdAt: { $lte: new Date(Date.now() - 60000) } },
                ],
            },
            { $set: { checkAfter: new Date(Date.now() + 60000) } },
            { sort: { checkAfter: 1 } },
        );
        if (!p) return;
        try {
            await reconcile(p);
        } catch {
            console.warn('[PAYMENT_CHECK] retry scheduled', p.id);
        }
    }
}
