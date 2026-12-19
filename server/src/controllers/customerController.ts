import { receiptPaise } from '../services/paymentReporting';
import { voidStates } from '../services/orderLocks';
import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Customer from '../models/Customer';
import Order from '../models/Order';
import Payment from '../models/Payment';
import { AppError } from '../utils/AppError';

function escapeRegex(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function getMyCustomerProfile(req: Request, res: Response, next: NextFunction) {
    try {
        const customer = await Customer.findOne({ userId: req.user?._id });
        const orders = await Order.find({ userId: req.user?._id }).sort({ createdAt: -1 }).lean();
        res.json({
            success: true,
            data: {
                customer,
                orders: orders.map(({ attachments, ...order }) => order),
                addresses: customer?.addresses ?? [],
            },
        });
    } catch (error) {
        next(error);
    }
}

export async function saveMyAddress(req: Request, res: Response, next: NextFunction) {
    try {
        const address = req.body;
        if (!address || typeof address !== 'object' || Array.isArray(address))
            throw new AppError('Address must be an object', 400);
        const required = ['recipientName', 'phone', 'addressLine1', 'city', 'postalCode'];
        if (required.some((key) => typeof address[key] !== 'string' || !address[key].trim()))
            throw new AppError('Recipient, phone, street, city, and postal code are required', 400);
        let customer = await Customer.findOne({ userId: req.user?._id });
        if (!customer)
            customer = new Customer({
                userId: req.user?._id,
                name: req.user?.name,
                email: req.user?.email,
                phone: address.phone.trim(),
                addresses: [],
            });
        else if (!customer.phone) customer.phone = address.phone.trim();
        const item = {
            recipientName: address.recipientName.trim().slice(0, 120),
            phone: address.phone.trim().slice(0, 32),
            addressLine1: address.addressLine1.trim().slice(0, 180),
            addressLine2:
                typeof address.addressLine2 === 'string' ? address.addressLine2.trim().slice(0, 180) : undefined,
            city: address.city.trim().slice(0, 100),
            state: typeof address.state === 'string' ? address.state.trim().slice(0, 100) : undefined,
            postalCode: address.postalCode.trim().slice(0, 20),
            country: typeof address.country === 'string' ? address.country.trim().slice(0, 100) : 'India',
            isDefault: address.isDefault === true,
        };
        if (item.isDefault)
            customer.addresses.forEach((existing) => {
                existing.isDefault = false;
            });
        customer.addresses.push(item);
        await customer.save();
        res.status(201).json({ success: true, data: customer.addresses.at(-1) });
    } catch (error) {
        next(error);
    }
}

export async function listCustomers(req: Request, res: Response, next: NextFunction) {
    try {
        const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
        const filter = q
            ? {
                  $or: [
                      { name: new RegExp(escapeRegex(q), 'i') },
                      { phone: new RegExp(escapeRegex(q), 'i') },
                      { email: new RegExp(escapeRegex(q), 'i') },
                  ],
              }
            : {};
        const customers = await Customer.find(filter).sort({ updatedAt: -1 }).limit(100).lean();
        const ids = customers.map((customer) => customer._id);
        const [orders, payments] = await Promise.all([
            Order.aggregate([
                { $match: { customerId: { $in: ids } } },
                {
                    $group: {
                        _id: '$customerId',
                        count: { $sum: 1 },
                        total: { $sum: { $cond: [{ $in: ['$state', voidStates] }, 0, '$priceSnapshot.totalPaise'] } },
                    },
                },
            ]),
            Payment.aggregate([
                { $match: { status: 'verified', customerId: { $in: ids } } },
                { $lookup: { from: Order.collection.name, localField: 'orderId', foreignField: '_id', as: 'order' } },
                { $match: { 'order.state': { $nin: voidStates } } },
                { $group: { _id: '$customerId', settled: { $sum: receiptPaise } } },
            ]),
        ]);
        const orderMap = new Map(orders.map((item) => [String(item._id), item]));
        const paymentMap = new Map(payments.map((item) => [String(item._id), item.settled ?? 0]));
        res.json({
            success: true,
            data: customers.map((customer) => {
                const summary = orderMap.get(String(customer._id));
                const settledPaise = paymentMap.get(String(customer._id)) ?? 0;
                return {
                    ...customer,
                    orderCount: summary?.count ?? 0,
                    settledPaise,
                    duesPaise: Math.max(0, (summary?.total ?? 0) - settledPaise),
                };
            }),
        });
    } catch (error) {
        next(error);
    }
}

export async function getCustomerProfile(req: Request, res: Response, next: NextFunction) {
    try {
        const customerId = typeof req.params.id === 'string' ? req.params.id : '';
        if (!mongoose.Types.ObjectId.isValid(customerId)) throw new AppError('Customer not found', 404);
        const customer = await Customer.findById(customerId).lean();
        if (!customer) throw new AppError('Customer not found', 404);
        const [orders, payments] = await Promise.all([
            Order.find({ customerId: customer._id }).sort({ createdAt: -1 }).lean(),
            Payment.find({
                status: 'verified',
                orderId: { $in: await Order.find({ customerId: customer._id }).distinct('_id') },
            })
                .sort({ verifiedAt: -1 })
                .lean(),
        ]);
        const activeIds = new Set(orders.filter((o) => !voidStates.includes(o.state)).map((o) => String(o._id)));
        const settledPaise = payments
            .filter((p) => activeIds.has(String(p.orderId)))
            .reduce((sum, payment) => sum + (payment.amountPaise ?? Math.round((payment.amount ?? 0) * 100)), 0);
        const totalPaise = orders
            .filter((order) => !voidStates.includes(order.state))
            .reduce((sum, order) => sum + order.priceSnapshot.totalPaise, 0);
        res.json({
            success: true,
            data: { customer, orders, payments, settledPaise, duesPaise: Math.max(0, totalPaise - settledPaise) },
        });
    } catch (error) {
        next(error);
    }
}

export async function getAdminMetrics(req: Request, res: Response, next: NextFunction) {
    try {
        const month =
            typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
                ? req.query.month
                : new Date().toISOString().slice(0, 7);
        const [year, monthNumber] = month.split('-').map(Number);
        const start = new Date(Date.UTC(year, monthNumber - 1, 1));
        const end = new Date(Date.UTC(year, monthNumber, 1));
        const [ordersCreated, payments] = await Promise.all([
            Order.countDocuments({ createdAt: { $gte: start, $lt: end } }),
            Payment.aggregate([
                { $match: { status: 'verified', verifiedAt: { $gte: start, $lt: end } } },
                { $group: { _id: null, revenuePaise: { $sum: receiptPaise } } },
            ]),
        ]);
        res.json({
            success: true,
            data: { month, ordersCreated, settledRevenuePaise: payments[0]?.revenuePaise ?? 0 },
        });
    } catch (error) {
        next(error);
    }
}
