import mongoose from 'mongoose';
import Order from '../models/Order';
import Payment from '../models/Payment';
import Enquiry from '../models/Enquiry';
import StockReservation from '../models/StockReservation';
import { ledger, refreshSummary } from '../services/finance';

export async function auditPayments() {
    const duplicate = async (key: string) =>
        Payment.aggregate([
            { $match: { [key]: { $type: 'string' } } },
            { $group: { _id: '$' + key, count: { $sum: 1 } } },
            { $match: { count: { $gt: 1 } } },
            { $count: 'count' },
        ]).then((rows) => rows[0]?.count ?? 0);
    const now = new Date();
    return {
        duplicatePayments: await duplicate('razorpayPaymentId'),
        duplicateOrders: await duplicate('razorpayOrderId'),
        conflictingUnits: await Payment.countDocuments({
            amount: { $exists: true },
            amountPaise: { $exists: true },
            $expr: { $ne: ['$amountPaise', { $round: [{ $multiply: ['$amount', 100] }] }] },
        }),
        missingEvidence: await Payment.countDocuments({
            status: { $in: ['verified', 'Success'] },
            provider: { $ne: 'offline' },
            razorpayPaymentId: { $exists: false },
        }),
        active: await Payment.countDocuments({ status: { $in: ['pending', 'Pending'] } }),
        expiredHolds: await StockReservation.countDocuments({ state: 'held', expiresAt: { $lte: now } }),
    };
}

// Offline migration. Resume from the last printed ID within the same collection.
export async function repair(kind: 'order' | 'enquiry', apply = false, after?: string, limit = 500) {
    const model = kind === 'order' ? Order.collection : Enquiry.collection;
    const ids = await model
        .find(after ? { _id: { $gt: new mongoose.Types.ObjectId(after) } } : {}, { projection: { _id: 1 } })
        .sort({ _id: 1 })
        .limit(limit)
        .toArray();
    let changed = 0,
        review = 0;
    for (const { _id } of ids) {
        const result = await mongoose.connection.transaction(async (session) => {
            const job =
                kind === 'order'
                    ? await Order.findById(_id).session(session)
                    : await Enquiry.findById(_id).session(session);
            if (!job) return;
            const key = kind === 'order' ? { orderId: _id } : { enquiryId: _id };
            const result = await ledger(key, session);
            const total =
                'state' in job ? job.priceSnapshot.totalPaise : Math.round(job.pricingSnapshot.totalPayable * 100);
            if (
                result.review || result.paid + result.waivedPaise > total ||
                (await Payment.exists({
                    ...key,
                    status: { $in: ['verified', 'Success'] },
                    provider: { $ne: 'offline' },
                    razorpayPaymentId: { $exists: false },
                }).session(session))
            )
                return 'review';
            refreshSummary(job, result);
            if (!job.isModified()) return;
            if (apply)
                await model.updateOne(
                    { _id },
                    {
                        $set: {
                            amountPaid: job.amountPaid,
                            balanceDue: job.balanceDue,
                            paymentStatus: job.paymentStatus,
                            status: job.status,
                        },
                    },
                    { session },
                );
            return 'changed';
        });
        if (result === 'review') review++;
        if (result === 'changed') changed++;
    }
    return { kind, checked: ids.length, changed, review, after: ids.at(-1)?._id.toString() };
}
if (require.main === module) {
    const { serverEnvironment } = require('../config/env');
    mongoose
        .connect(serverEnvironment.MONGO_URI, { autoIndex: false, autoCreate: false })
        .then(async () => {
            const report = await auditPayments();
            console.log(report);
            if (report.conflictingUnits || report.duplicatePayments || report.duplicateOrders)
                throw Error('Resolve conflicts first');
            const [, , kind, mode, after] = process.argv;
            if (kind === 'order' || kind === 'enquiry') console.log(await repair(kind, mode === 'apply', after));
        })
        .catch((e) => {
            console.error(e.message);
            process.exitCode = 1;
        })
        .finally(() => mongoose.disconnect());
}
