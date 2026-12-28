import mongoose, { type ClientSession } from 'mongoose';
import Customer from '../models/Customer';
import Product from '../models/Product';

export async function jobFilter(legacy: boolean, states: string[], query: string, session?: ClientSession) {
    const filter: Record<string, unknown> = {};
    if (states.length) filter[legacy ? 'status' : 'state'] = { $in: states };
    const term = query.trim();
    if (!term) return filter;
    const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const customers = await Customer.find({ $or: [{ phone: pattern }, { name: pattern }, { email: pattern }] })
        .session(session ?? null).distinct('_id');
    const products = legacy ? await Product.find({ name: pattern }).session(session ?? null).distinct('_id') : [];
    filter.$or = [
        { 'recordSnapshot.customer.name': pattern },
        { 'recordSnapshot.customer.phone': pattern },
        { 'recordSnapshot.customer.email': pattern },
        { 'recordSnapshot.customer': null, customerId: { $in: customers } },
        ...(legacy ? [{ 'recordSnapshot.product': pattern }, { 'recordSnapshot.product': null, productId: { $in: products } }]
            : [{ orderNumber: pattern }, { 'productSnapshot.productName': pattern }, { 'deliveryTracking.trackingNumber': pattern }]),
        ...(mongoose.isObjectIdOrHexString(term) ? [{ _id: term }] : []),
    ];
    return filter;
}
