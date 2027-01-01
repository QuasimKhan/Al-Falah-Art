import { Activity, DailyMetric } from '../models/Activity';
import { businessDay } from './activity';
import Product from '../models/Product';
import Order from '../models/Order';
import InventoryItem from '../models/InventoryItem';
import Payment from '../models/Payment';
import { receiptMovements, receiptStatuses } from './finance';
import { Promotion } from './promotions';
import { fee, defaults, remainingFee } from './fees';
const rate = (n: number, d: number) => (d ? Math.round((10000 * n) / d) / 100 : 0);
export async function report(start: Date, end: Date, detail: boolean) {
    const range = { $gte: start, $lt: end };
    const days = { $gte: businessDay(start), $lt: businessDay(end) };
    const sales = await Order.aggregate([
        { $match: { createdAt: range } },
        // A buyer ordering two items in a single cart has made one purchase.
        {
            $group: {
                _id: { user: '$userId', checkout: { $ifNull: ['$checkoutId', '$_id'] } },
                paid: { $sum: '$amountPaid' },
            },
        },
        {
            $group: {
                _id: '$_id.user',
                orders: { $sum: 1 },
                paid: { $sum: '$paid' },
                purchases: { $sum: { $cond: [{ $gt: ['$paid', 0] }, 1, 0] } },
            },
        },
        {
            $group: {
                _id: null,
                orders: { $sum: '$orders' },
                buyers: { $sum: { $cond: [{ $gt: ['$purchases', 0] }, 1, 0] } },
                repeat: { $sum: { $cond: [{ $gt: ['$purchases', 1] }, 1, 0] } },
                paid: { $sum: '$paid' },
            },
        },
    ]);
    const s = sales[0] ?? { orders: 0, buyers: 0, repeat: 0, paid: 0 };
    const events = await DailyMetric.aggregate([
        { $match: { day: days } },
        { $group: { _id: '$name', n: { $sum: '$count' } } },
    ]);
    const views = events.find((x) => x._id === 'page_view')?.n ?? 0;
    // Only report session conversion when the entire period is within raw retention.
    const [sessions] =
        +start < Date.now() - 90 * 86400000
            ? []
            : await Activity.aggregate([
                  { $match: { at: range, name: { $in: ['page_view', 'payment_succeeded'] } } },
                  {
                      $group: {
                          _id: '$sessionId',
                          visited: { $max: { $eq: ['$name', 'page_view'] } },
                          paid: { $max: { $eq: ['$name', 'payment_succeeded'] } },
                      },
                  },
                  { $match: { visited: true } },
                  { $group: { _id: null, visits: { $sum: 1 }, paid: { $sum: { $cond: ['$paid', 1, 0] } } } },
              ]).option({ maxTimeMS: 5000 });
    let gross = 0,
        refunds = 0,
        recovered = 0,
        gst = 0,
        cost = 0,
        review = 0;
    const trend: Record<string, number> = {};
    const cursor = Payment.find({
        status: { $in: receiptStatuses as import('../models/Payment').PaymentStatus[] },
        $or: [
            { verifiedAt: range },
            { verifiedAt: null, createdAt: range },
            { refundedAt: range },
            { 'reversals.at': range },
        ],
    })
        .select(
            'orderId enquiryId status provider currency method recordedBy amountPaise amount verifiedAt createdAt refundedAt reversals razorpayOrderId razorpayPaymentId feeBreakdownSnapshot',
        )
        .lean()
        .cursor({ batchSize: 100 });
    for await (const row of cursor) {
        const moves = receiptMovements(row);
        if (!moves) {
            review++;
            continue;
        }
        const f = row.feeBreakdownSnapshot;
        let balance = 0;
        for (const movement of moves) {
            const prev = balance;
            balance += movement.amountPaise;
            if (movement.at < start || movement.at >= end) continue;
            const n = movement.amountPaise;
            const day = businessDay(movement.at);
            trend[day] = (trend[day] ?? 0) + n;
            if (n < 0) refunds -= n;
            else {
                gross += n;
                if (row.provider === 'razorpay')
                    cost += fee(n, {
                        ...defaults,
                        enabled: true,
                        feeMode: 'ADDITIVE_PERCENT',
                        percentBps: f?.percentBps ?? 200,
                        gstOnFeePercentBps: f?.gstOnFeePercentBps ?? 1800,
                    });
            }
            if (f) {
                const from = remainingFee(f, prev),
                    to = remainingFee(f, balance);
                recovered += to.total - from.total;
                gst += to.gst - from.gst;
            }
        }
    }
    const kpi = {
        grossPaise: gross,
        refundsPaise: refunds,
        netPaise: gross - refunds - cost,
        orders: s.orders,
        aovPaise: s.orders ? Math.round(s.paid / s.orders) : 0,
        ordersPer100Views: rate(s.orders, views),
        ...(sessions && { sessionConversionPercent: rate(sessions.paid, sessions.visits) }),
        repeatPercent: rate(s.repeat, s.buyers),
        gatewayEstimatePaise: cost,
        recoveredPaise: recovered,
        gstPaise: gst,
        deltaPaise: recovered - cost,
        review,
    };
    if (!detail) return { kpi };
    const dimensions = await DailyMetric.aggregate([
        { $match: { day: days, name: { $ne: 'search_query' } } },
        { $group: { _id: { key: '$key', name: '$name' }, n: { $sum: '$count' } } },
        { $sort: { n: -1 } },
        { $limit: 2000 },
    ]);
    const metrics = new Map(dimensions.map((r) => [r._id.key + ':' + r._id.name, r.n as number]));
    const metric = (key: string, name: string) => metrics.get(key + ':' + name) ?? 0;
    const searches = await DailyMetric.aggregate([
        { $match: { day: days, name: 'search_query' } },
        { $group: { _id: '$key', searches: { $sum: '$count' }, zero: { $sum: '$zero' } } },
        { $project: { _id: 0, term: '$_id', searches: 1, zero: 1 } },
        {
            $facet: {
                top: [{ $sort: { searches: -1 } }, { $limit: 25 }],
                missed: [{ $match: { zero: { $gt: 0 } } }, { $sort: { zero: -1 } }, { $limit: 25 }],
            },
        },
    ]);
    const active = { $not: [{ $in: ['$state', ['CANCELLED', 'REFUNDED', 'REFUND_PENDING']] }] };
    const rows = await Order.aggregate([
        { $match: { createdAt: range } },
        {
            $group: {
                _id: '$productSnapshot.productId',
                orders: { $sum: 1 },
                cancelled: { $sum: { $cond: [active, 0, 1] } },
                units: { $sum: { $cond: [active, '$quantity', 0] } },
                revenue: { $sum: '$amountPaid' },
            },
        },
        { $sort: { revenue: -1 } },
        { $limit: 500 },
    ]);
    const products = await Product.aggregate([
        { $match: { isActive: true } },
        { $sort: { createdAt: -1 } },
        { $limit: 250 },
        {
            $lookup: {
                from: InventoryItem.collection.name,
                localField: '_id',
                foreignField: 'productId',
                as: 'stock',
                pipeline: [
                    {
                        $group: {
                            _id: null,
                            qty: { $sum: { $subtract: ['$onHandQuantity', '$reservedQuantity'] } },
                        },
                    },
                ],
            },
        },
        { $project: { name: 1, ratingAvg: 1, stock: { $first: '$stock.qty' } } },
    ]);
    const items = products.map((p) => {
        const id = String(p._id),
            views = metric(id, 'product_view'),
            adds = metric(id, 'add_to_cart');
        const r = rows.find((x) => String(x._id) === id) ?? { orders: 0, units: 0, revenue: 0, cancelled: 0 };
        return {
            product: p.name,
            views,
            addPercent: rate(adds, views),
            ordersPer100Views: rate(r.orders - r.cancelled, views),
            revenuePaise: r.revenue,
            units: r.units,
            rating: p.ratingAvg?.toFixed(1) ?? '—',
            cancelPercent: rate(r.cancelled, r.orders),
            stock: p.stock ?? '—',
            unitsPerDay: Math.round((r.units * 8640000000) / (+end - +start)) / 100,
            action: p.stock <= 5 ? 'Check stock' : !views ? 'No views' : !r.units ? 'Review listing' : 'Selling',
        };
    });
    const offers = await Promotion.find().select('rule.title.en').sort({ updatedAt: -1 }).limit(100).lean();
    const attributed = await Order.aggregate([
        {
            $match: {
                createdAt: range,
                promotionId: { $exists: true },
                state: { $nin: ['CANCELLED', 'REFUNDED'] },
            },
        },
        {
            $group: {
                _id: { promo: '$promotionId', checkout: { $ifNull: ['$checkoutId', '$_id'] } },
                revenue: { $sum: '$amountPaid' },
                discount: { $sum: '$promotionDiscountPaise' },
            },
        },
        {
            $group: {
                _id: '$_id.promo',
                orders: { $sum: 1 },
                revenue: { $sum: '$revenue' },
                discount: { $sum: '$discount' },
            },
        },
        { $limit: 500 },
    ]);
    const promos = offers.map((p) => {
        const id = String(p._id),
            impressions = metric(id, 'promo_impression'),
            a = attributed.find((x) => x._id === id);
        return {
            offer: p.rule.title.en,
            impressions,
            ctr: rate(metric(id, 'promo_click'), impressions),
            dismissPercent: rate(metric(id, 'promo_dismiss'), impressions),
            orders: a?.orders ?? 0,
            revenuePaise: a?.revenue ?? 0,
            discountPaise: a?.discount ?? 0,
        };
    });
    const proofs = await Order.countDocuments({
        state: { $in: ['DESIGNING', 'PROOF_SHARED', 'REVISION_REQUESTED'] },
    });
    const packing = await Order.countDocuments({
        state: { $in: ['CONFIRMED', 'READY_FOR_DISPATCH', 'READY_FOR_PICKUP'] },
    });
    return {
        kpi,
        proofs,
        packing,
        trend,
        items,
        promos,
        searches: searches[0]?.top ?? [],
        missed: searches[0]?.missed ?? [],
        funnel: events.map((e) => ({ event: e._id, count: e.n })),
    };
}
