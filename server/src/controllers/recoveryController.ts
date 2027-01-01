import { retryEmail } from '../services/communications';
import { outboxIncidents, retryOutbox } from '../services/outbox';
import { linkAssets } from '../services/assetLifecycle';
import { refundQueue, resolveReversal, verifyCancellation } from '../services/refunds';
import { allSales } from '../services/paymentReporting';
import { type RequestHandler } from 'express';
import mongoose from 'mongoose';
import GatewayEvent from '../models/GatewayEvent';
import StockReservation from '../models/StockReservation';
import EmailJob from '../models/EmailJob';
import InventoryItem from '../models/InventoryItem';
import Order from '../models/Order';
import Payment from '../models/Payment';
import Enquiry from '../models/Enquiry';
import { bounded, getRazorpayInstance } from '../config/razorpay';
import { lockOrder } from '../services/orderLocks';
import { transitionOrder } from '../services/orderTransitions';
import { AppError } from '../utils/AppError';
import { uploadPrivateArtwork, cleanupPrivateArtworkAssets } from '../services/privateAssets';
import { inspectPrintArtwork } from '../services/printArtworkValidation';
import Product from '../models/Product';

export const operations: RequestHandler = async (_req, res) => {
    const [states, issues, holds, emails, stock, totals, refunds] = await Promise.all([
        Order.aggregate([{ $group: { _id: '$state', count: { $sum: 1 } } }]),
        GatewayEvent.find({ outcome: 'review' }).sort({ createdAt: 1 }).limit(50).lean(),
        StockReservation.find({ state: 'held', failures: { $gte: 6 } })
            .limit(50)
            .lean(),
        EmailJob.find({ attempts: { $gte: 6 }, uncertain: { $ne: true }, dispatchStartedAt: { $exists: false }, deliveredAt: { $exists: false } })
            .select('_id subject')
            .limit(50)
            .lean(),
        InventoryItem.countDocuments({
            $expr: { $lte: [{ $subtract: ['$onHandQuantity', '$reservedQuantity'] }, 10] },
        }),
        allSales(),
        refundQueue(),
    ]);
    res.json({
        data: {
            states: Object.fromEntries(states.map((row) => [row._id, row.count])),
            issues,
            outbox: await outboxIncidents(),
            refunds,
            holds,
            expiredAdvances: await Order.find({ state: 'PENDING_ADVANCE', expiryFailures: { $gte: 6 } })
                .select('_id').limit(50).lean(),
            emails,
            stock,
            revenue: totals.revenuePaise,
            paymentReviewCount: totals.reviewCount,
            paymentReviewIds: totals.reviewIds,
            delayedChecks: await Payment.find({ pollFailures: { $gte: 6 }, pollError: { $exists: true } })
                .select('_id orderId enquiryId pollFailures pollError').sort({ updatedAt: 1 }).limit(50).lean(),
        },
    });
};

async function verifyRefund(id: string, amount: number, providerOrder: string) {
    const payment = await bounded(getRazorpayInstance().payments.fetch(id));
    if (
        payment.id !== id ||
        payment.order_id !== providerOrder ||
        payment.captured !== true ||
        payment.currency !== 'INR' ||
        Number(payment.amount) !== amount ||
        Number(payment.amount_refunded) !== amount ||
        payment.status !== 'refunded'
    ) {
        throw new AppError('Full refund has not yet been verified by Razorpay. Complete it in Razorpay first.', 409);
    }
}

export async function resolveCapture(id: string, actor: mongoose.Types.ObjectId) {
    if (!mongoose.isObjectIdOrHexString(id)) throw new AppError('Capture not found', 404);
    const initial = await GatewayEvent.findById(id);
    if (initial?.outcome === 'refunded') return;
    if (initial?.outcome !== 'review' || !initial.paymentId || !initial.amountPaise)
        throw new AppError('Capture not found', 404);
    await verifyRefund(initial.paymentId, initial.amountPaise, initial.gatewayOrderId);
    // Legacy incidents may predate attemptId. The gateway order is also unique.
    const linked = await Payment.findOne({ razorpayOrderId: initial.gatewayOrderId }).lean();
    await mongoose.connection.transaction(async session => {
        const orderId = initial.orderId ?? linked?.orderId;
        const enquiryId = initial.enquiryId ?? linked?.enquiryId;
        if (orderId && enquiryId) throw new AppError('Conflicting payment parents', 409);
        if (orderId) await lockOrder(orderId, session);
        else if (enquiryId) {
            const job = await Enquiry.findOneAndUpdate({ _id: enquiryId }, { $inc: { settlementRevision: 1 } },
                { session, timestamps: false });
            if (!job) throw new AppError('Enquiry not found', 409);
        }
        const event = await GatewayEvent.findById(id).session(session);
        if (event?.outcome === 'refunded') return;
        if (!event || event.outcome !== 'review' || event.paymentId !== initial.paymentId ||
            event.gatewayOrderId !== initial.gatewayOrderId || event.amountPaise !== initial.amountPaise)
            throw new AppError('Review evidence changed', 409);
        const attempt = await Payment.findOne({ razorpayOrderId: event.gatewayOrderId }).session(session);
        if ((event.attemptId && !event.attemptId.equals(attempt?._id)) ||
            (attempt && (String(attempt.orderId) !== String(orderId) || String(attempt.enquiryId) !== String(enquiryId))))
            throw new AppError('Review the linked payment before closing this incident', 409);
        if (attempt) {
            event.attemptId = attempt._id;
            event.orderId = orderId;
            event.enquiryId = enquiryId;
            if (attempt.razorpayPaymentId === event.paymentId)
                throw new AppError('Use the credited receipt reversal workflow', 409);
            if (!attempt.razorpayPaymentId && ['pending', 'Pending', 'failed', 'Failed'].includes(attempt.status)) {
                const other = await GatewayEvent.exists({ _id: { $ne: event._id },
                    gatewayOrderId: event.gatewayOrderId, outcome: 'review' }).session(session);
                if (!other) {
                    attempt.status = 'failed';
                    attempt.debitClaim = 'refunded';
                    attempt.verificationPending = false;
                    attempt.checkAfter = undefined;
                    attempt.leaseUntil = undefined;
                    await attempt.save({ session });
                }
            }
        }
        event.outcome = 'refunded';
        event.resolvedAt = new Date();
        event.resolvedBy = actor;
        await event.save({ session });
    });
}

export const recover: RequestHandler = async (req, res) => {
    const id = String(req.params.id);
    if (req.body.kind === 'email') {
        await retryEmail(id);
    } else if (req.body.kind === 'outbox') {
        await retryOutbox(id, req.body.stream, req.body.event);
    } else if (req.body.kind === 'check') {
        const updated = await Payment.updateOne({ _id: id, pollFailures: { $gte: 6 }, pollClaim: { $exists: false } },
            { $set: { checkAfter: new Date(), refundCheckAfter: new Date() }, $unset: { pollFailures: 1, pollError: 1 } });
        if (!updated.modifiedCount) throw new AppError('This check was already retried. Refresh status.', 409);
    } else if (req.body.kind === 'expiry') {
        const update = await Order.updateOne(
            { _id: id, state: 'PENDING_ADVANCE', expiryFailures: { $gte: 6 } },
            { $unset: { expiryFailures: 1, expiryRetryAt: 1 } },
        );
        if (!update.modifiedCount) throw new AppError('This release was already retried. Refresh status.', 409);
    } else if (req.body.kind === 'stock') {
        await StockReservation.updateOne(
            { _id: id, state: 'held', failures: { $gte: 6 } },
            { $unset: { failures: 1, retryAt: 1 } },
        );
    } else if (req.body.kind === 'capture') {
        await resolveCapture(id, req.user!._id);
    } else if (req.body.kind === 'refund') {
        await verifyCancellation(id, req.user!._id);
    } else if (req.body.kind === 'reversal') {
        await resolveReversal(id, req.body, req.user!._id);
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
        product?.printSpecificationOptions?.minimumImageResolutionPx, req.file.size,
    );
    const asset = await uploadPrivateArtwork(req.file, req.user!._id, metadata.mimeType);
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
            await linkAssets([asset.publicId], req.user!._id, session);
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
