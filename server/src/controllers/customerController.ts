import { checkedPaise } from '../services/money';
import { businessMonth, monthWindow } from '../../../shared/businessTime.mjs';
import { adminWindow, adminSort } from '../services/adminPages';
import { addressView, customerView, fields, summaryView } from '../services/orderViews';
import { accountTotals, groupByParent, orderAmounts, receiptMovements, receiptStatuses, summarizeLedger } from '../services/finance';
import { allSales } from '../services/paymentReporting';
import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Customer from '../models/Customer';
import Order from '../models/Order';
import Payment from '../models/Payment';
import { deliveryAddress } from '../../../shared/address.mjs';
import { AppError, FormIssue } from '../utils/AppError';

function escapeRegex(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function getMyCustomerProfile(req: Request, res: Response, next: NextFunction) {
    try {
        const customer = await Customer.findOne({ userId: req.user?._id });
        const orders = await Order.find({ userId: req.user?._id }).sort({ createdAt: -1 }).select('orderNumber quantity state createdAt productSnapshot priceSnapshot fulfillmentType').limit(100).lean();
        const { orders: receipts } = groupByParent(await Payment.find({ orderId: { $in: orders.map(o => o._id) } }).lean());
        res.json({
            success: true,
            data: {
                customer: customer ? fields(customer, '_id name email phone') : null,
                orders: orders.map(order => ({
                    ...summaryView(order), ...orderAmounts(order, summarizeLedger(receipts.get(String(order._id)) ?? [])),
                })),
                addresses: customer?.addresses.map(addressView) ?? [],
            },
        });
    } catch (error) {
        next(error);
    }
}

export async function saveMyAddress(req: Request, res: Response, next: NextFunction) {
    try {
        const result = deliveryAddress(req.body, true);
        if (result.errors) throw new FormIssue(result.errors, 3);
        const address = result.data;
        let customer = await Customer.findOne({ userId: req.user?._id });
        if (!customer)
            customer = new Customer({
                userId: req.user?._id,
                name: req.user?.name,
                email: req.user?.email,
                phone: address.phone,
                addresses: [],
            });
        else if (!customer.phone) customer.phone = address.phone;
        const item = { ...address, isDefault: req.body.isDefault === true };
        if (item.isDefault)
            customer.addresses.forEach((existing) => {
                existing.isDefault = false;
            });
        customer.addresses.push(item);
        await customer.save();
        res.status(201).json({ success: true, data: addressView(customer.addresses.at(-1)) });
    } catch (error) {
        next(error);
    }
}

// Fold the whole ledger in bounded pages. Only the display history is truncated.
async function customerTotals(ids: mongoose.Types.ObjectId[]) {
    const totals = new Map(ids.map(id => [String(id), accountTotals([], new Map())]));
    let after: mongoose.Types.ObjectId | undefined;
    while (ids.length) {
        const orders = await Order.find({ customerId: { $in: ids }, ...(after && { _id: { $gt: after } }) })
            .sort({ _id: 1 }).limit(100)
            .select('customerId state priceSnapshot.totalPaise priceSnapshot.advancePaise').lean();
        if (!orders.length) break;
        const receipts = groupByParent(await Payment.find({ orderId: { $in: orders.map(o => o._id) } }).lean());
        for (const order of orders) {
            const entry = accountTotals([order], receipts.orders);
            const total = totals.get(String(order.customerId))!;
            total.orderCount++;
            total.settledPaise = checkedPaise(total.settledPaise + entry.settledPaise);
            total.duesPaise = checkedPaise(total.duesPaise + entry.duesPaise);
            total.paymentReview ||= entry.paymentReview;
        }
        if (orders.length < 100) break;
        after = orders[orders.length - 1]._id;
    }
    return totals;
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
        const window = adminWindow('customers', req.query, filter);
        const { data: customers, pagination } = window.page(await Customer.find(window.where).sort(adminSort).limit(window.limit).lean());
        const ids = customers.map((customer) => customer._id);
        const totals = await customerTotals(ids);
        res.json({
            success: true,
            pagination,
            data: customers.map(customer => ({
                ...customerView(customer), ...totals.get(String(customer._id)),
            })),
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
        const orders = await Order.find({ customerId: customer._id }).sort({ createdAt: -1 }).select('orderNumber quantity state createdAt productSnapshot priceSnapshot fulfillmentType').limit(100).lean();
        const payments = await Payment.find({ orderId: { $in: orders.map(o => o._id) } }).sort({ verifiedAt: -1 }).lean();
        const receipts = groupByParent(payments).orders;
        res.json({
            success: true,
            data: {
                customer: customerView(customer, true),
                orders: orders.map(order => ({
                    ...summaryView(order), ...orderAmounts(order, summarizeLedger(receipts.get(String(order._id)) ?? [])),
                })),
                payments: payments.flatMap(p => receiptStatuses.includes(p.status) ? receiptMovements(p) ?? [] : []),
                ...orders.length < 100 ? accountTotals(orders, receipts) : (await customerTotals([customer._id])).get(customerId),
            },
        });
    } catch (error) {
        next(error);
    }
}

export async function getAdminMetrics(req: Request, res: Response, next: NextFunction) {
    try {
        const month = req.query.month ?? businessMonth();
        const period = monthWindow(month);
        if (!period) throw new AppError('Enter a valid reporting month', 400);
        const { start, end } = period;
        const [ordersCreated, payments] = await Promise.all([
            Order.countDocuments({ createdAt: { $gte: start, $lt: end } }),
            allSales({ start, end }),
        ]);
        res.json({
            success: true,
            data: { month, ordersCreated, settledRevenuePaise: payments.revenuePaise, paymentReviewCount: payments.reviewCount },
        });
    } catch (error) {
        next(error);
    }
}
