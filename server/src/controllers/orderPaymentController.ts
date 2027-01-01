import { installment } from '../services/fees';
import { availablePoll, pollLease, runPaymentCheck } from '../services/paymentWorker';
import { workerControl } from '../services/workerControl';
import { pendingGateway, pendingStatuses, hasUncertainReference } from '../services/paymentAttempts';
import { rupeesToPaise } from '../services/money';
import { ledger, refreshSummary, money, requireReconciled, summaryFor } from '../services/finance';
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
import { signalRefund } from '../services/refunds';
import { bounded, getRazorpayInstance } from '../config/razorpay';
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
            ...pendingGateway,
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
            if(purpose==='balance' && order.feeBreakdownSnapshot?.offlineBalance)
                throw new AppError('This balance is payable at the counter',409);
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
            const deadline = purpose === 'advance' ? order.advanceExpiresAt : undefined;
            if (deadline && deadline <= now) throw new AppError('Payment window expired. Please place a new order.', 409);
            if (hold != null && (hold.state !== 'held' || !hold.expiresAt || hold.expiresAt <= now))
                throw new AppError('Stock hold expired. Please place a new order.', 409);
            const fingerprint = createRequestFingerprint({ orderId: order.id, purpose, amountPaise });
            const previous = await Payment.findOne({ userId: order.userId, idempotencyKey: key }).session(session);
            if (previous && previous.requestFingerprint !== fingerprint)
                throw new AppError('Checkout details changed. Refresh to continue.', 409);
            const active = await Payment.findOne({ orderId: order._id, purpose, ...pendingGateway }).session(session);
            if (active) {
                if (money(active) !== amountPaise) throw new AppError('A different checkout is active', 409);

                return { payment: active, created: false, number: order.orderNumber };
            }
            if (previous && !['failed', 'Failed'].includes(previous.status))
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
                        feeBreakdownSnapshot: installment(order.feeBreakdownSnapshot,purpose==='advance',amountPaise,paid),
                        provider: 'razorpay',
                        method: 'razorpay',
                        status: 'pending',
                        leaseUntil: new Date(Date.now() + 30000),
                        expiresAt: deadline ?? hold?.expiresAt ?? new Date(now.getTime() + 1800000),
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
                amount: money(payment),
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
    return requireReconciled(await ledger({ orderId }, session));
}

export async function recoverOfflinePayment(req: Request, res: Response, next: NextFunction) {
    res.set('Cache-Control', 'private, no-store');
    try {
        const key = readIdempotencyKey(req.get('Idempotency-Key'));
        if (!key || !mongoose.isObjectIdOrHexString(req.params.id))
            throw new AppError('A valid order and receipt reference are required', 400);
        const prior = await Payment.findOne({ orderId: req.params.id, provider: 'offline', idempotencyKey: key })
            .select('_id method amountPaise verifiedAt status').lean();
        if (prior && prior.status !== 'verified') throw new AppError('Review this receipt before collecting again', 409);
        res.json({ success: true, data: prior ? {
            id: String(prior._id), method: prior.method, amountPaise: prior.amountPaise, verifiedAt: prior.verifiedAt,
        } : null });
    } catch (error) {
        next(error);
    }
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
            ...pendingGateway,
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
            if (await Payment.exists({ orderId: order._id, status: { $in: pendingStatuses } }).session(session))
                throw new AppError(
                    'A Razorpay checkout is still active. Verify it before taking a counter payment.',
                    409,
                );
            const settled = await totalPaid(order._id, session);
            if(order.feeBreakdownSnapshot?.onlineOnly && order.feeBreakdownSnapshot.balanceFeePaise)
                throw new AppError('This balance includes an online fee. Use the online checkout.',409);
            if (amountPaise > order.priceSnapshot.totalPaise - settled)
                throw new AppError('Payment exceeds the outstanding balance', 400);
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
                        feeBreakdownSnapshot:installment(order.feeBreakdownSnapshot,false,amountPaise,settled),
                        idempotencyKey: key,
                        method,
                        status: 'verified',
                        verifiedAt: new Date(),
                        recordedBy: req.user?._id,
                    },
                ],
                { session },
            );
            refreshSummary(order, await ledger({ orderId: order._id }, session));
            await order.save({ session });
        });
        if (!payment) throw new AppError('Receipt unavailable', 409);
        res.status(201).json({ success: true, data: {
            id: String(payment._id), method: payment.method, amountPaise: payment.amountPaise, verifiedAt: payment.verifiedAt,
        } });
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
                refund?: { entity?: { id?: string; payment_id?: string; currency?: string } };
                payment?: {
                    entity?: { status?: string; id?: string; order_id?: string; amount?: number; currency?: string };
                };
            };
        };
        const eventId = req.get('x-razorpay-event-id') || crypto.createHash('sha256').update(rawBody).digest('hex');
        const entity = payload.payload?.payment?.entity;
        if (['refund.created', 'refund.processed', 'refund.failed'].includes(payload.event ?? '')) {
            const refund = payload.payload?.refund?.entity;
            if (!refund || refund.currency !== 'INR' || typeof refund.payment_id !== 'string' ||
                typeof refund.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(refund.id) ||
                !/^[a-zA-Z0-9_-]{1,128}$/.test(refund.payment_id) || (entity && entity.id !== refund.payment_id))
                throw new AppError('Incomplete refund event', 400);
            const handled = await signalRefund(refund.payment_id, refund.id);
            if (!handled && payload.event === 'refund.processed') {
                // An unallocated or extra capture must never decrease a different receipt.
                const provider = await bounded(getRazorpayInstance().payments.fetch(refund.payment_id));
                if (provider.id !== refund.payment_id || provider.currency !== 'INR')
                    throw new AppError('Check refund reference', 409);
                if (provider.captured === true && provider.order_id && Number.isSafeInteger(Number(provider.amount)) &&
                    Number(provider.amount) > 0) {
                    await settle({ id: provider.id, order_id: provider.order_id, amount: Number(provider.amount) },
                        'refund.processed', eventId);
                    // A concurrent capture may have won the parent lock.
                    await signalRefund(refund.payment_id, refund.id);
                }
            }
            return res.json({ success: true });
        }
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
        if (!payment || payment.provider !== 'razorpay') throw new AppError('Unknown payment order', 409);
        if (await GatewayEvent.exists({ eventId }).session(session)) return;
        const event = new GatewayEvent({
            eventId,
            attemptId: payment._id,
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
            // An extra capture on an already credited receipt is a separate
            // incident. Never change the credited receipt's status or identity.
            if (!payment.razorpayPaymentId && ['pending', 'Pending', 'failed', 'Failed'].includes(payment.status)) {
                payment.debitClaim = 'review';
                payment.verificationPending = false;
                await payment.save({ session });
            }
            await event.save({ session });
        };
        // A failed attempt does not close a gateway order. A UPI retry may still settle.
        if (kind === 'payment.failed') {
            if (pendingStatuses.includes(payment.status) && payment.verificationPending && !payment.debitClaim) {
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
        if (payment.debitClaim) return review('Capture on a cancelled or reviewed attempt');
        if (kind === 'refund.processed') return review('Refund reported before capture was credited');
        try {
            if (money(payment) !== entity.amount) return review('Amount mismatch');
        } catch (error) {
            if (error instanceof AppError) return review('Invalid payment evidence');
            throw error;
        }
        if (!['pending', 'Pending', 'failed', 'Failed'].includes(payment.status)) return review('Additional capture');

        if (order) {
            const result = await ledger({ orderId: order._id }, session);
            if (result.review) return review('Prior payment evidence requires review');
            const advance = payment.purpose === 'advance';
            const due =
                (advance ? order.priceSnapshot.advancePaise : order.priceSnapshot.totalPaise) -
                requireReconciled(result);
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
                if (order.advanceExpiresAt && order.advanceExpiresAt <= now)
                    return review('Advance deadline passed');
                if (stock && (stock.state !== 'held' || !stock.expiresAt || stock.expiresAt <= now))
                    return review('Inventory hold expired');
                await confirmOrderStock(order._id, session, now);
                transitionOrder(order, order.fulfillmentType==='READY_TO_SHIP'?'CONFIRMED':'ARTWORK_REVIEW', { type: 'system' }, 'Razorpay advance verified');
            }
            await Payment.updateMany(
                { orderId: order._id, _id: { $ne: payment._id }, ...pendingGateway },
                { $set: { status: 'failed' } },
                { session },
            );
        } else if (legacy) {
            const result = await ledger({ enquiryId: legacy._id }, session);
            if (result.review) return review('Prior payment evidence requires review');
            const total = rupeesToPaise(legacy.pricingSnapshot.totalPayable);
            const advance = rupeesToPaise(legacy.pricingSnapshot.advanceRequired);
            const due = (payment.purpose === 'advance' ? advance : total) - requireReconciled(result);
            if (legacy.status !== 'Awaiting Payment' || due !== entity.amount || due <= 0)
                return review('Legacy enquiry already settled or closed');
            await Payment.updateMany(
                { enquiryId: legacy._id, _id: { $ne: payment._id }, ...pendingGateway },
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
            refreshSummary(order, await ledger({ orderId: order._id }, session));
            await order.save({ session });
        } else if (legacy) {
            refreshSummary(legacy, await ledger({ enquiryId: legacy._id }, session));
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
                    { _id: attempt._id, ...pendingGateway, debitClaim: { $exists: false } },
                    { $set: { verificationPending: true, checkAfter: new Date() } },
                );
                return res.status(202).json({ success: true, data: { pending: true } });
            }
            await settle({ id: pid, order_id: oid, amount: money(attempt) }, 'checkout.verified', 'verify:' + pid);
        }
        const receipt = await Payment.findOne({ _id: attempt._id, razorpayPaymentId: pid, status: { $in: ['verified', 'Success'] } });
        if (!receipt) throw new AppError('Payment needs review. Do not pay again.', 409);
        const job = attempt.orderId ? await Order.findById(attempt.orderId) : await Enquiry.findById(attempt.enquiryId);
        if (!job) throw denied;
        const result = await ledger('state' in job ? { orderId: job._id } : { enquiryId: job._id });
        requireReconciled(result);
        const summary = summaryFor(job, result);
        res.set('Cache-Control', 'no-store').json({
            success: true,
            data: {
                status: job.status,
                ...summary,
                paymentSummary: { settledPaise: summary.amountPaid, outstandingPaise: summary.balanceDue },
            },
        });
    } catch (error) {
        next(error);
    }
}

export async function initializeCheckout(payment: IPayment, created: boolean) {
    if (hasUncertainReference(payment) || payment.provider !== 'razorpay')
        throw new AppError('Check the previous payment with the studio before retrying.', 409);
    if (payment.debitClaim) throw new AppError('Checkout closed. Check the payment status.', 409);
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
            if (active?.status !== 'pending' || active.debitClaim) throw new AppError('Refresh payment status', 409);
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
                    debitClaim: { $exists: false },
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
            debitClaim: { $exists: false },
            $or: [{ razorpayOrderId: { $exists: false } }, { razorpayOrderId: id }],
        },
        { $set: { razorpayOrderId: id, checkAfter: new Date(Date.now() + 60000) }, $unset: { leaseUntil: 1 } },
    );
    if (!saved || !id) throw new AppError('Refresh payment status', 409);
    return id;
}

export async function reconcile(payment: IPayment, claim?: string) {
    if (payment.provider !== 'razorpay' || !pendingStatuses.includes(payment.status) ||
        (payment.debitClaim && payment.debitClaim !== 'checking')) return;
    let id = payment.razorpayOrderId;
    const expired = payment.expiresAt && payment.expiresAt <= new Date();
    if (!id) {
        if (!expired && !payment.debitClaim && payment.status === 'pending' && payment.purpose) {
            await initializeCheckout(payment, false);
            return;
        }
        // Never create a replacement gateway order during recovery of a closed sale.
        const receipt = String(payment._id);
        const matches = await bounded(getRazorpayInstance().orders.all({ receipt }));
        const found = matches.items[0];
        if (matches.items.length !== 1 || !found?.id || found.receipt !== receipt ||
            found.currency !== 'INR' || Number(found.amount) !== money(payment))
            throw new AppError('Missing or ambiguous payment order. Check the provider before retrying.', 409);
        id = found.id;
        const bound = await Payment.updateOne(
            { _id: payment._id, ...pendingGateway, razorpayOrderId: { $exists: false } },
            { $set: { razorpayOrderId: id } });
        if (!bound.modifiedCount) return;
    }
    const payments = await bounded(getRazorpayInstance().orders.fetchPayments(id));
    let unresolved = false;
    for (const item of payments.items) {
        if (item.order_id !== id || item.currency !== 'INR' || !item.id || !Number.isSafeInteger(Number(item.amount)) ||
            Number(item.amount) <= 0) throw new AppError('Check payment reference', 409);
        if (item.captured === true && ['captured', 'refunded'].includes(item.status)) {
            const reversed = item.status === 'refunded' || Number(item.amount_refunded) > 0;
            await settle({ id: item.id, order_id: id, amount: Number(item.amount) },
                reversed ? 'refund.processed' : 'reconciled', 'sync:' + item.id);
        }
        if (item.status !== 'failed') unresolved = true;
    }
    // Expiry can win while the provider request is in flight. Re-read under
    // the same parent lock and never retire an uncertain debit from an empty page.
    await mongoose.connection.transaction(async session => {
        if (payment.orderId) await lockOrder(payment.orderId, session);
        else if (payment.enquiryId)
            await Enquiry.updateOne({ _id: payment.enquiryId }, { $inc: { settlementRevision: 1 } }, { session });
        else return;
        const current = await Payment.findById(payment._id).session(session);
        if (!current || (claim && current.pollClaim !== claim) || !pendingStatuses.includes(current.status) || current.razorpayOrderId !== id ||
            (current.debitClaim && current.debitClaim !== 'checking')) return;
        if (unresolved) current.verificationPending = true;
        else if (current.debitClaim && !payments.items.length) {
            current.checkAfter = new Date(Date.now() + (current.verificationPending ? 60_000 : 3600_000));
        } else if (!(current.verificationPending && !payments.items.length)) {
            current.verificationPending = false;
            if (current.debitClaim || (current.expiresAt && current.expiresAt <= new Date())) {
                current.status = 'failed';
                current.debitClaim = undefined;
            }
        }
        await current.save({ session });
    });
}
export async function reconcilePending() {
    for (let i = 0; !workerControl.stopping && i < 12; i++) {
        const p = await Payment.findOneAndUpdate(
            {
                ...pendingGateway,
                debitClaim: { $nin: ['review', 'refunded'] },
                $and: [availablePoll()],
                $or: [
                    { checkAfter: { $lte: new Date() } },
                    { checkAfter: { $exists: false }, createdAt: { $lte: new Date(Date.now() - 60000) } },
                ],
            },
            { $set: { ...pollLease(), checkAfter: new Date(Date.now() + 60000) } },
            { sort: { checkAfter: 1, _id: 1 }, returnDocument: 'after' },
        );
        if (!p) return;
        await runPaymentCheck(p, 'capture', reconcile);
    }
}
