import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Order from '../models/Order';
import Customer from '../models/Customer';
import Product from '../models/Product';
import Coupon from '../models/Coupon';
import Category from '../models/Category';
import DesignSample from '../models/DesignSample';
import { createFormSnapshot, validateCustomFormData } from '../services/customFormSchema';
import { validatePosterForm, validateTextDirections, validateWeddingForm } from '../services/curatedPrintForms';
import { estimateOrderPrice } from '../services/orderPricing';
import { transitionOrder } from '../services/orderTransitions';
import { AppError } from '../utils/AppError';
import type { OrderState } from '../models/Order';
import { queueOrderMilestone } from '../services/communications';
import Payment from '../models/Payment';
import { privateCloudinary } from '../config/cloudinary';
import Proof from '../models/Proof';

function parseObject(value: unknown, label: string) {
    if (typeof value === 'string') {
        try { return JSON.parse(value); } catch { throw new AppError(`${label} must be valid JSON`, 400); }
    }
    return value;
}

type ProductImageOrder = { productSnapshot: { productId: mongoose.Types.ObjectId; imageUrl?: string } };

async function includeProductImages<T extends ProductImageOrder>(orders: T[]): Promise<T[]> {
    const missingImageOrders = orders.filter((order) => !order.productSnapshot.imageUrl);
    if (!missingImageOrders.length) return orders;
    const productIds = [...new Map(missingImageOrders.map((order) => [String(order.productSnapshot.productId), order.productSnapshot.productId])).values()];
    const products = await Product.find({ _id: { $in: productIds } }).select('_id imageUrl').lean();
    const images = new Map(products.filter((product) => product.imageUrl).map((product) => [String(product._id), product.imageUrl!]));
    return orders.map((order) => {
        const imageUrl = order.productSnapshot.imageUrl ?? images.get(String(order.productSnapshot.productId));
        return imageUrl ? { ...order, productSnapshot: { ...order.productSnapshot, imageUrl } } as T : order;
    });
}

export async function estimatePrice(req: Request, res: Response, next: NextFunction) {
    try {
        const estimate = await estimateOrderPrice({ productId: String(req.body.productId ?? ''), quantity: req.body.quantity, fulfillmentMode: req.body.fulfillmentMode, couponCode: req.body.couponCode });
        const { product, ...price } = estimate;
        res.json({ success: true, data: { ...price, currency: 'INR', productName: product?.name } });
    } catch (error) { next(error); }
}

export async function createCustomerOrder(req: Request, res: Response, next: NextFunction) {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    try {
        const user = req.user;
        if (!user) throw new AppError('Sign in to place an order', 401);
        const { productId, quantity, fulfillmentMode, couponCode, contactName, phone, email, formSchemaVersion, shippingAddress, designSampleId } = req.body;
        if (!mongoose.Types.ObjectId.isValid(String(productId ?? ''))) throw new AppError('Choose a valid product', 400);
        if (typeof contactName !== 'string' || !contactName.trim() || typeof phone !== 'string' || !phone.trim()) throw new AppError('Contact name and phone are required', 400);

        const estimate = await estimateOrderPrice({ productId, quantity, fulfillmentMode, couponCode });
        const product = estimate.product;
        if (!product) throw new AppError('Product is unavailable', 404);
        const category = await Category.findById(product.categoryId);
        if (!category || !category.isActive) throw new AppError('Product category is unavailable', 404);
        const version = Number(formSchemaVersion ?? 1);
        if (!Number.isSafeInteger(version) || version !== (category.formSchemaVersion || 1)) throw new AppError('The order form changed. Refresh and try again.', 409);

        let customization = parseObject(req.body.customizationData ?? {}, 'Customization data') as Record<string, unknown>;
        if (!customization || typeof customization !== 'object' || Array.isArray(customization)) throw new AppError('Customization data must be an object', 400);
        const categoryFields = customization.categoryFields ?? {};
        const formValidation = validateCustomFormData(category.formSchema ?? [], categoryFields);
        if (!formValidation.valid) throw new AppError(`Please correct form fields: ${Object.values(formValidation.errors).join(' ')}`, 400);
        customization.categoryFields = formValidation.data;

        const kind = String(req.body.printType ?? '');
        const directions = validateTextDirections(customization.textDirections ?? {});
        if (!directions.valid) throw new AppError('Text directions must be auto, left-to-right, or right-to-left', 400);
        const textDirections = directions.data;
        if (kind === 'Wedding Card') {
            const weddingInput = { ...customization };
            delete weddingInput.categoryFields; delete weddingInput.textDirections;
            const wedding = validateWeddingForm(weddingInput);
            if (!wedding.valid) throw new AppError(`Please correct wedding details: ${wedding.errors.join(' ')}`, 400);
            customization = { categoryFields: formValidation.data, textDirections, ...wedding.data };
        } else if (kind === 'Poster/Banner') {
            const posterInput = { ...customization };
            delete posterInput.categoryFields; delete posterInput.textDirections;
            const poster = validatePosterForm(posterInput);
            if (!poster.valid) throw new AppError(`Please correct poster details: ${poster.errors.join(' ')}`, 400);
            customization = { categoryFields: formValidation.data, textDirections, ...poster.data };
        }

        let parsedShippingAddress: Record<string, string> | undefined;
        if (fulfillmentMode === 'courier') {
            const address = parseObject(shippingAddress, 'Shipping address') as Record<string, unknown>;
            if (!address || typeof address !== 'object' || Array.isArray(address)) throw new AppError('Enter a complete shipping address', 400);
            const requiredAddressFields = ['recipientName', 'phone', 'addressLine1', 'city', 'postalCode'];
            if (requiredAddressFields.some((key) => typeof address[key] !== 'string' || !(address[key] as string).trim())) throw new AppError('Recipient, phone, street, city, and postal code are required for courier delivery', 400);
            parsedShippingAddress = Object.fromEntries(Object.entries(address).filter(([, value]) => typeof value === 'string').map(([key, value]) => [key, (value as string).trim()]));
            if (!parsedShippingAddress.country) parsedShippingAddress.country = 'India';
        }
        let designSampleSnapshot: { sampleId: mongoose.Types.ObjectId; title: string; imageUrl: string } | undefined;
        if (designSampleId) {
            const sample = mongoose.Types.ObjectId.isValid(String(designSampleId)) ? await DesignSample.findOne({ _id: designSampleId, isActive: true }) : null;
            if (!sample || (sample.productId && sample.productId.toString() !== product._id.toString()) || (sample.categoryId && sample.categoryId.toString() !== category._id.toString())) throw new AppError('Selected design reference is unavailable for this product', 400);
            designSampleSnapshot = { sampleId: sample._id, title: sample.title, imageUrl: sample.imageUrl };
        }
        const normalizedEmail = typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : user.email;
        const session = await mongoose.startSession();
        let createdOrder: { id: string; orderNumber: string; trackingToken: string; state: string } | undefined;
        try {
            await session.withTransaction(async () => {
                let customer = await Customer.findOne({ userId: user._id }).session(session);
                if (!customer) {
                    customer = await Customer.findOne({ email: user.email, userId: { $exists: false } }).session(session);
                    if (customer && user.emailVerified) customer.userId = user._id;
                    else customer = new Customer({ userId: user._id, name: contactName.trim(), phone: phone.trim(), email: normalizedEmail, addresses: [] });
                }
                customer.name = contactName.trim(); customer.phone = phone.trim(); customer.email = normalizedEmail;
                try { await customer.save({ session }); }
                catch (error) { if ((error as { code?: number }).code === 11000) throw new AppError('This phone number is already linked to a different customer record', 409); throw error; }

                if (estimate.couponSnapshot) {
                    const now = new Date();
                    const coupon = await Coupon.findOne({
                        code: estimate.couponSnapshot.code,
                        isActive: true,
                        validFrom: { $lte: now },
                        validUntil: { $gt: now },
                        minimumSubtotalPaise: { $lte: estimate.subtotalPaise },
                        discountType: estimate.couponSnapshot.discountType,
                        discountValue: estimate.couponSnapshot.discountValue,
                    }).session(session);
                    if (!coupon || (coupon.maxRedemptions !== undefined && coupon.redemptionCount >= coupon.maxRedemptions)) {
                        throw new AppError('Coupon is no longer available. Recalculate the order total.', 409);
                    }
                    const countCondition = coupon.maxRedemptions === undefined
                        ? coupon.redemptionCount
                        : { $lt: coupon.maxRedemptions, $eq: coupon.redemptionCount };
                    const update = await Coupon.updateOne(
                        { _id: coupon._id, isActive: true, validFrom: { $lte: now }, validUntil: { $gt: now }, redemptionCount: countCondition },
                        { $inc: { redemptionCount: 1 } },
                        { session },
                    );
                    if (update.modifiedCount !== 1) throw new AppError('Coupon redemption limit has been reached', 409);
                }

                const [order] = await Order.create([{
                    userId: user._id,
                    customerId: customer._id,
                    productSnapshot: {
                        productId: product._id, categoryId: category._id, productSlug: product.slug ?? product._id.toString(),
                        productName: product.name, categoryName: category.name, imageUrl: product.imageUrl, sizeLabel: product.sizeLabel,
                        unitPricePaise: estimate.unitPricePaise,
                    },
                    designSampleSnapshot,
                    formSnapshot: { categoryId: category._id, ...createFormSnapshot(category.formSchemaVersion || 1, category.formSchema ?? []) },
                    customizationData: structuredClone(customization),
                    attachments: files.map((file) => ({ storageKey: (file as Express.Multer.File & { filename?: string }).filename ?? file.path, originalName: file.originalname, mimeType: file.mimetype, sizeBytes: file.size })),
                    quantity: estimate.quantity,
                    fulfillmentMode,
                    shippingWeightGrams: estimate.shippingWeightGrams ? estimate.shippingWeightGrams * estimate.quantity : undefined,
                    shippingAddress: fulfillmentMode === 'courier' ? parsedShippingAddress : undefined,
                    couponSnapshot: estimate.couponSnapshot,
                    priceSnapshot: {
                        currency: 'INR', unitPricePaise: estimate.unitPricePaise, subtotalPaise: estimate.subtotalPaise,
                        discountPaise: estimate.discountPaise, deliveryChargePaise: estimate.deliveryChargePaise,
                        platformFeePaise: estimate.platformFeePaise, totalPaise: estimate.totalPaise,
                        advancePaise: estimate.advancePaise, balancePaise: estimate.balancePaise,
                    },
                    state: 'PENDING_ADVANCE',
                }], { session });
                if (estimate.advancePaise === 0) {
                    transitionOrder(order, 'DESIGNING', { type: 'system' }, 'No advance payment is due');
                    await order.save({ session });
                }
                createdOrder = { id: order.id, orderNumber: order.orderNumber, trackingToken: order.trackingToken, state: order.state };
            });
        } finally { await session.endSession(); }
        if (!createdOrder) throw new AppError('Order could not be created', 500);
        res.status(201).json({ success: true, data: createdOrder });
    } catch (error) {
        await Promise.allSettled(files.map((file) => {
            const filename = (file as Express.Multer.File & { filename?: string }).filename;
            if (!filename) return Promise.resolve();
            const resourceType = file.mimetype === 'application/pdf' ? 'raw' : 'image';
            return privateCloudinary.uploader.destroy(filename, { resource_type: resourceType, type: 'authenticated' });
        }));
        next(error);
    }
}

export async function listMyOrders(req: Request, res: Response, next: NextFunction) {
    try {
        const orders = await includeProductImages(await Order.find({ userId: req.user?._id }).sort({ createdAt: -1 }).lean());
        const ids = orders.map((order) => order._id);
        const totals = await Payment.aggregate([{ $match: { orderId: { $in: ids }, status: 'verified' } }, { $group: { _id: '$orderId', settledPaise: { $sum: '$amountPaise' } } }]);
        const paid = new Map(totals.map((item) => [String(item._id), item.settledPaise]));
        const data = orders.map((order) => ({ ...order, attachments: order.attachments.map(({ storageKey: _storageKey, ...file }) => file), paymentSummary: { settledPaise: paid.get(String(order._id)) ?? 0, outstandingPaise: Math.max(0, order.priceSnapshot.totalPaise - (paid.get(String(order._id)) ?? 0)) } }));
        res.json({ success: true, data });
    }
    catch (error) { next(error); }
}

export async function getMyOrder(req: Request, res: Response, next: NextFunction) {
    try {
        const foundOrder = await Order.findOne({ _id: req.params.id, userId: req.user?._id }).lean();
        if (!foundOrder) throw new AppError('Order not found', 404);
        const [order] = await includeProductImages([foundOrder]);
        const [payments, proofs] = await Promise.all([
            Payment.aggregate([{ $match: { orderId: order._id, status: 'verified' } }, { $group: { _id: null, settledPaise: { $sum: '$amountPaise' } } }]),
            Proof.find({ orderId: order._id }).sort({ version: -1 }).lean(),
        ]);
        const settledPaise = payments[0]?.settledPaise ?? 0;
        res.json({ success: true, data: { ...order, attachments: order.attachments.map(({ storageKey: _storageKey, ...file }) => file), paymentSummary: { settledPaise, outstandingPaise: Math.max(0, order.priceSnapshot.totalPaise - settledPaise) }, proofs: proofs.map(({ storageKey: _key, ...proof }) => proof) } });
    } catch (error) { next(error); }
}

export async function listAdminOrders(req: Request, res: Response, next: NextFunction) {
    try {
        const state = req.query.state;
        const filter: { state?: OrderState } = {};
        if (typeof state === 'string' && ['PENDING_ADVANCE','DESIGNING','PROOF_SHARED','REVISION_REQUESTED','APPROVED_FOR_PRINT','PRINTING','READY_FOR_DISPATCH','COMPLETED'].includes(state)) filter.state = state as OrderState;
        const orders = await includeProductImages(await Order.find(filter).populate('customerId', 'name phone email').sort({ createdAt: -1 }).lean());
        const ids = orders.map((order) => order._id);
        const [payments, proofs] = await Promise.all([
            Payment.aggregate([{ $match: { orderId: { $in: ids }, status: 'verified' } }, { $group: { _id: '$orderId', settledPaise: { $sum: '$amountPaise' } } }]),
            Proof.find({ orderId: { $in: ids } }).sort({ version: -1 }).lean(),
        ]);
        const paid = new Map(payments.map((item) => [String(item._id), item.settledPaise]));
        const latestProof = new Map<string, typeof proofs[number]>();
        for (const proof of proofs) if (!latestProof.has(String(proof.orderId))) latestProof.set(String(proof.orderId), proof);
        const data = orders.map((order) => {
            const settledPaise = paid.get(String(order._id)) ?? 0;
            const proof = latestProof.get(String(order._id));
            return { ...order, attachments: order.attachments.map(({ storageKey: _storageKey, ...file }) => file), paymentSummary: { settledPaise, outstandingPaise: Math.max(0, order.priceSnapshot.totalPaise - settledPaise) }, latestProof: proof ? (({ storageKey: _key, ...safeProof }) => safeProof)(proof) : undefined };
        });
        res.json({ success: true, data });
    } catch (error) { next(error); }
}

export async function changeAdminOrderState(req: Request, res: Response, next: NextFunction) {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) throw new AppError('Order not found', 404);
        const toState = String(req.body.toState) as OrderState;
        if (toState === 'COMPLETED') throw new AppError('Use the fulfillment completion action after payment and collection are confirmed', 409);
        transitionOrder(order, toState, { type: 'admin', id: req.user?._id.toString() }, req.body.note);
        await order.save();
        if (order.state === 'READY_FOR_DISPATCH') void queueOrderMilestone(order.id, 'ready_for_pickup', 'Order ready', 'Your order is ready. Sign in to see pickup or delivery details.').catch((error) => console.error('[ORDER_NOTIFICATION]', error));
        res.json({ success: true, data: order });
    } catch (error) { next(error); }
}

export async function dispatchCourierOrder(req: Request, res: Response, next: NextFunction) {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) throw new AppError('Order not found', 404);
        if (order.fulfillmentMode !== 'courier' || order.state !== 'READY_FOR_DISPATCH') throw new AppError('Only ready courier orders can be dispatched', 409);
        const settled = await Payment.aggregate([{ $match: { orderId: order._id, status: 'verified' } }, { $group: { _id: null, total: { $sum: '$amountPaise' } } }]);
        if ((settled[0]?.total ?? 0) < order.priceSnapshot.totalPaise) throw new AppError('Settle the full order balance and delivery charge before dispatch', 409);
        const carrier = typeof req.body.carrier === 'string' ? req.body.carrier.trim() : '';
        const trackingNumber = typeof req.body.trackingNumber === 'string' ? req.body.trackingNumber.trim() : '';
        const trackingUrl = typeof req.body.trackingUrl === 'string' ? req.body.trackingUrl.trim() : '';
        if (!carrier || !trackingNumber || (trackingUrl && !/^https:\/\//i.test(trackingUrl))) throw new AppError('Enter the carrier, tracking number, and a valid HTTPS tracking link', 400);
        order.deliveryTracking = { carrier, trackingNumber, trackingUrl: trackingUrl || undefined, dispatchedAt: new Date() };
        await order.save();
        void queueOrderMilestone(order.id, 'shipped', 'Order dispatched', `${carrier} tracking number: ${trackingNumber}`).catch((error) => console.error('[ORDER_NOTIFICATION]', error));
        res.json({ success: true, data: order.deliveryTracking });
    } catch (error) { next(error); }
}

export async function completeOrder(req: Request, res: Response, next: NextFunction) {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) throw new AppError('Order not found', 404);
        if (order.state !== 'READY_FOR_DISPATCH') throw new AppError('Only ready orders can be completed', 409);
        if (order.fulfillmentMode === 'pickup' && req.body.collectionConfirmed !== true) throw new AppError('Confirm that the customer collected the order', 400);
        if (order.fulfillmentMode === 'courier' && (!order.deliveryTracking?.dispatchedAt || req.body.deliveryConfirmed !== true)) throw new AppError('Record dispatch and confirm delivery before completion', 400);
        const settled = await Payment.aggregate([{ $match: { orderId: order._id, status: 'verified' } }, { $group: { _id: null, total: { $sum: '$amountPaise' } } }]);
        if ((settled[0]?.total ?? 0) < order.priceSnapshot.totalPaise) throw new AppError('Settle the full outstanding balance before completion', 409);
        transitionOrder(order, 'COMPLETED', { type: 'admin', id: req.user?._id.toString() }, order.fulfillmentMode === 'pickup' ? 'Collected at shop' : 'Delivery confirmed');
        await order.save();
        void queueOrderMilestone(order.id, 'order_completed', 'Order completed', 'Your order has been completed. Thank you for choosing Al-Falah Art.').catch((error) => console.error('[ORDER_NOTIFICATION]', error));
        res.json({ success: true, data: order });
    } catch (error) { next(error); }
}

export async function getReferenceAccessUrl(req: Request, res: Response, next: NextFunction) {
    try {
        const filter: Record<string, unknown> = { _id: req.params.id };
        if (req.user?.role !== 'admin') filter.userId = req.user?._id;
        const order = await Order.findOne(filter).select('attachments');
        if (!order) throw new AppError('Order not found', 404);
        const index = Number(req.params.index);
        if (!Number.isSafeInteger(index) || index < 0 || index >= order.attachments.length) throw new AppError('Reference file not found', 404);
        const file = order.attachments[index];
        const isPdf = file.mimeType === 'application/pdf';
        const format = isPdf ? 'pdf' : file.mimeType === 'image/png' ? 'png' : 'jpg';
        const url = privateCloudinary.utils.private_download_url(file.storageKey, format, { resource_type: isPdf ? 'raw' : 'image', type: 'authenticated', expires_at: Math.floor(Date.now() / 1000) + 300, attachment: false });
        res.json({ success: true, data: { url, expiresInSeconds: 300 } });
    } catch (error) { next(error); }
}
