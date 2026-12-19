import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Enquiry from '../models/Enquiry';
import Payment from '../models/Payment';
import GatewayEvent from '../models/GatewayEvent';
import { ledger, money } from '../services/finance';
import { AppError } from '../utils/AppError';
import { serverEnvironment } from '../config/env';
import { initializeCheckout, reconcile } from './orderPaymentController';

export async function createOrder(req: Request, res: Response, next: NextFunction) {
    try {
        const { trackingToken } = req.body ?? {};
        if (typeof trackingToken !== 'string' || !trackingToken) throw new AppError('Order not found', 404);
        const targetJob = await Enquiry.findOne({ trackingToken }).select('_id');
        if (!targetJob) throw new AppError('Order not found', 404);
        const expired = await Payment.findOne({
            enquiryId: targetJob._id,
            status: 'pending',
            $or: [{ expiresAt: { $lte: new Date() } }, { verificationPending: true }],
        });
        if (expired) await reconcile(expired);
        const { payment, created } = await mongoose.connection.transaction(async (session) => {
            const job = await Enquiry.findOneAndUpdate(
                { trackingToken },
                { $inc: { settlementRevision: 1 } },
                { session, returnDocument: 'after', timestamps: false },
            );
            if (!job) throw new AppError('Order not found', 404);
            if (
                job.status !== 'Awaiting Payment' ||
                (await GatewayEvent.exists({ enquiryId: job._id, outcome: 'review' }).session(session))
            )
                throw new AppError('This payment is unavailable. Check the order status.', 409);
            const { paid } = await ledger({ enquiryId: job._id }, session);
            const total = Math.round(job.pricingSnapshot.totalPayable * 100);
            const advance = Math.round(job.pricingSnapshot.advanceRequired * 100);
            const target = paid < advance ? advance : total;
            const amountPaise = target - paid;
            if (amountPaise <= 0 || target > total) throw new AppError('No payment is due', 409);
            const active = await Payment.findOne({
                enquiryId: job._id,
                status: { $in: ['pending', 'Pending'] },
            }).session(session);
            if (active) {
                if (money(active) !== amountPaise) throw new AppError('Check existing payment', 409);
                return { payment: active, created: false };
            }
            const [payment] = await Payment.create(
                [
                    {
                        enquiryId: job._id,
                        customerId: job.customerId,
                        purpose: target < total ? 'advance' : paid ? 'balance' : 'full',
                        amountPaise,
                        method: 'razorpay',
                        leaseUntil: new Date(Date.now() + 30000),
                        expiresAt: new Date(Date.now() + 1800000),
                    },
                ],
                { session },
            );
            return { payment, created: true };
        });
        const orderId = await initializeCheckout(payment, created);
        res.json({
            success: true,
            data: { orderId, amount: money(payment), currency: 'INR', keyId: serverEnvironment.RAZORPAY_KEY_ID },
        });
    } catch (error) {
        next(error);
    }
}
