import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import Order, { type IOrder } from '../models/Order';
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
import { ORDER_STATES, type OrderState } from '../models/Order';
import type { NotificationEvent } from '../models/Notification';
import { queueOrderMilestone } from '../services/communications';
import Payment from '../models/Payment';
import { privateCloudinary } from '../config/cloudinary';
import Proof from '../models/Proof';
import DesignTemplate from '../models/DesignTemplate';
import {
    inspectPrintArtwork,
    validateArtworkCount,
    validatePrintSpecifications,
} from '../services/printArtworkValidation';
import { consumeOrderStock, releaseOrderStock, reserveOrderStock } from '../services/stockReservations';
import { createRequestFingerprint, isDuplicateKeyError, readIdempotencyKey } from '../services/idempotency';

type ArtworkFile = Express.Multer.File & { buffer: Buffer };
type UploadedArtworkAsset = { publicId: string; resourceType: 'raw' | 'image' };

export async function cleanupPrivateArtworkAssets(assets: readonly UploadedArtworkAsset[]) {
    await Promise.allSettled(assets.map((asset) =>
        Promise.resolve().then(() => privateCloudinary.uploader.destroy(
            asset.publicId,
            { resource_type: asset.resourceType, type: 'authenticated' },
        )),
    ));
}

async function uploadPrivateArtwork(file: ArtworkFile, mimeType: string) {
    const resourceType: 'raw' | 'image' = mimeType === 'application/pdf' ? 'raw' : 'image';
    const uploaded = await new Promise<{ publicId: string; sizeBytes: number }>((resolve, reject) => {
        const uploadStream = privateCloudinary.uploader.upload_stream({
            folder: 'al-falah-art/private-references',
            public_id: randomUUID(),
            resource_type: resourceType,
            type: 'authenticated',
            access_mode: 'authenticated',
            format: mimeType === 'application/pdf' ? 'pdf' : undefined,
        }, (error, result) => {
            if (error || !result) {
                reject(error ?? new Error('Private artwork upload returned no asset'));
                return;
            }
            resolve({ publicId: result.public_id, sizeBytes: result.bytes });
        });
        Readable.from(file.buffer).pipe(uploadStream);
    });
    return { ...uploaded, resourceType };
}

function parseDesignSelection(value: unknown) {
    const selection = parseObject(value ?? {}, 'Design selection');
    if (!selection || typeof selection !== 'object' || Array.isArray(selection)) {
        throw new AppError('Choose a design source', 400);
    }
    const data = selection as Record<string, unknown>;
    if (data.source !== 'admin_template' && data.source !== 'customer_artwork') {
        throw new AppError('Choose an available admin template or customer artwork', 400);
    }
    if (Object.keys(data).some((key) => !['source', 'templateId', 'personalizationData'].includes(key))) {
        throw new AppError('Design selection contains an unsupported field', 400);
    }
    const personalizationData = data.personalizationData ?? {};
    if (!personalizationData || typeof personalizationData !== 'object' || Array.isArray(personalizationData)) {
        throw new AppError('Template personalization must be an object', 400);
    }
    const values = personalizationData as Record<string, unknown>;
    if (Object.values(values).some((entry) => typeof entry !== 'string' || entry.length > 2000)) {
        throw new AppError('Template personalization values must be text of 2000 characters or fewer', 400);
    }
    return {
        source: data.source,
        templateId: data.templateId,
        personalizationData: Object.fromEntries(
            Object.entries(values).map(([key, entry]) => [key, (entry as string).trim()]),
        ),
    } as {
        source: 'admin_template' | 'customer_artwork';
        templateId?: unknown;
        personalizationData: Record<string, string>;
    };
}

function validateTemplatePersonalization(
    fields: Array<{ key: string; required: boolean }>,
    values: Record<string, string>,
) {
    const allowedKeys = new Set(fields.map((field) => field.key));
    if (Object.keys(values).some((key) => !allowedKeys.has(key))) {
        throw new AppError('Template personalization contains an unsupported field', 400);
    }
    for (const field of fields) {
        if (field.required && !values[field.key]?.trim()) {
            throw new AppError(`Enter ${field.key} for the selected template`, 400);
        }
    }
}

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
    const uploadedAssets: UploadedArtworkAsset[] = [];
    let idempotencyKey: string | null = null;
    let requestFingerprint: string | undefined;
    try {
        const user = req.user;
        if (!user) throw new AppError('Sign in to place an order', 401);
        const orderIdempotencyKey = readIdempotencyKey(req.get('Idempotency-Key'));
        if (!orderIdempotencyKey) throw new AppError('A valid Idempotency-Key header is required', 400);
        const fingerprint = createRequestFingerprint(
            (req.body ?? {}) as Record<string, unknown>,
            files.map((file) => (file as ArtworkFile).buffer),
        );
        idempotencyKey = orderIdempotencyKey;
        requestFingerprint = fingerprint;
        const previousOrder = await Order.findOne({ userId: user._id, idempotencyKey: orderIdempotencyKey }).lean();
        if (previousOrder) {
            if (previousOrder.requestFingerprint !== fingerprint) {
                throw new AppError('This idempotency key was already used with different order details', 409);
            }
            return res.status(200).json({
                success: true,
                data: {
                    id: previousOrder._id.toString(),
                    orderNumber: previousOrder.orderNumber,
                    trackingToken: previousOrder.trackingToken,
                    state: previousOrder.state,
                },
            });
        }
        const { productId, quantity, fulfillmentMode, couponCode, contactName, phone, email, formSchemaVersion, shippingAddress, designSampleId } = req.body;
        validateArtworkCount(files.length);
        if (!mongoose.Types.ObjectId.isValid(String(productId ?? ''))) throw new AppError('Choose a valid product', 400);
        if (typeof contactName !== 'string' || !contactName.trim() || typeof phone !== 'string' || !phone.trim()) throw new AppError('Contact name and phone are required', 400);

        const estimate = await estimateOrderPrice({ productId, quantity, fulfillmentMode, couponCode });
        const product = estimate.product;
        if (!product) throw new AppError('Product is unavailable', 404);
        const category = await Category.findById(product.categoryId);
        if (!category || !category.isActive) throw new AppError('Product category is unavailable', 404);
        const effectivePolicy = product.designSourcePolicy ?? category.designSourcePolicy;
        if (effectivePolicy !== 'admin_template_only' && effectivePolicy !== 'template_or_customer_artwork') {
            throw new AppError('This product is not yet classified for print design. Contact the studio.', 409);
        }
        const designSelection = parseDesignSelection(req.body.designSelection);
        if (effectivePolicy === 'admin_template_only' && designSelection.source !== 'admin_template') {
            throw new AppError('This product accepts admin-provided templates only', 400);
        }
        if (designSelection.source === 'customer_artwork' && designSelection.templateId !== undefined) {
            throw new AppError('Choose either a template or customer artwork, not both', 400);
        }
        if (designSelection.source === 'admin_template' &&
            (!mongoose.Types.ObjectId.isValid(String(designSelection.templateId ?? '')) || files.length > 0)) {
            throw new AppError('Choose one active admin template without uploading customer artwork', 400);
        }
        const selectedTemplateId = designSelection.source === 'admin_template'
            ? new mongoose.Types.ObjectId(String(designSelection.templateId))
            : undefined;
        if (designSelection.source === 'customer_artwork' && files.length === 0) {
            throw new AppError('Upload at least one print-ready artwork file', 400);
        }
        const selectedTemplate = designSelection.source === 'admin_template'
            ? await DesignTemplate.findOne({
                _id: selectedTemplateId,
                productId: product._id,
                categoryId: category._id,
                isActive: true,
            }).lean()
            : null;
        if (designSelection.source === 'admin_template' && !selectedTemplate) {
            throw new AppError('The selected template is no longer available. Refresh and choose another.', 409);
        }
        if (selectedTemplate) {
            validateTemplatePersonalization(selectedTemplate.personalizationFields, designSelection.personalizationData);
        } else if (Object.keys(designSelection.personalizationData).length) {
            throw new AppError('Personalization is only available for an admin template', 400);
        }
        let validatedPrintSpecifications = validatePrintSpecifications(
            product.printSpecificationOptions,
            parseObject(req.body.printSpecifications ?? {}, 'Print specifications'),
        );
        const artworkMetadata = files.map((file) => inspectPrintArtwork(
            (file as ArtworkFile).buffer,
            file.mimetype,
            product.printSpecificationOptions?.minimumImageResolutionPx,
        ));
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
        const attachments: IOrder['attachments'] = [];
        for (const [index, file] of files.entries()) {
            const uploaded = await uploadPrivateArtwork(file as ArtworkFile, artworkMetadata[index].mimeType);
            uploadedAssets.push({ publicId: uploaded.publicId, resourceType: uploaded.resourceType });
            attachments.push({
                storageKey: uploaded.publicId,
                originalName: file.originalname,
                mimeType: artworkMetadata[index].mimeType,
                sizeBytes: file.size,
            });
        }
        const session = await mongoose.startSession();
        let createdOrder: { id: string; orderNumber: string; trackingToken: string; state: string } | undefined;
        let reusedExistingOrder = false;
        try {
            await session.withTransaction(async () => {
                const concurrentOrder = await Order.findOne({ userId: user._id, idempotencyKey: orderIdempotencyKey }).session(session);
                if (concurrentOrder) {
                    if (concurrentOrder.requestFingerprint !== fingerprint) {
                        throw new AppError('This idempotency key was already used with different order details', 409);
                    }
                    createdOrder = {
                        id: concurrentOrder.id,
                        orderNumber: concurrentOrder.orderNumber,
                        trackingToken: concurrentOrder.trackingToken,
                        state: concurrentOrder.state,
                    };
                    reusedExistingOrder = true;
                    return;
                }
                const currentProduct = await Product.findOne({ _id: product._id, isActive: true }).session(session);
                const currentCategory = currentProduct
                    ? await Category.findOne({ _id: currentProduct.categoryId, isActive: true }).session(session)
                    : null;
                if (!currentProduct || !currentCategory) throw new AppError('Product is no longer available. Refresh and try again.', 409);
                const currentPolicy = currentProduct.designSourcePolicy ?? currentCategory.designSourcePolicy;
                if (currentPolicy !== 'admin_template_only' && currentPolicy !== 'template_or_customer_artwork') {
                    throw new AppError('This product is not yet classified for print design', 409);
                }
                if (currentPolicy === 'admin_template_only' && designSelection.source !== 'admin_template') {
                    throw new AppError('Product design policy changed during checkout. Refresh and try again.', 409);
                }
                validatedPrintSpecifications = validatePrintSpecifications(
                    currentProduct.printSpecificationOptions,
                    parseObject(req.body.printSpecifications ?? {}, 'Print specifications'),
                );
                files.forEach((file, index) => {
                    inspectPrintArtwork(
                        (file as ArtworkFile).buffer,
                        file.mimetype,
                        currentProduct.printSpecificationOptions?.minimumImageResolutionPx,
                    );
                    if (artworkMetadata[index].mimeType !== file.mimetype) {
                        throw new AppError('Artwork content does not match the selected file type', 400);
                    }
                });
                let templateSnapshot: NonNullable<NonNullable<IOrder['designSourceSnapshot']>['template']> | undefined;
                if (designSelection.source === 'admin_template') {
                    const template = await DesignTemplate.findOne({
                        _id: selectedTemplateId,
                        productId: currentProduct._id,
                        categoryId: currentCategory._id,
                        isActive: true,
                    }).session(session).lean();
                    if (!template) throw new AppError('The selected template is no longer available. Refresh and choose another.', 409);
                    validateTemplatePersonalization(template.personalizationFields, designSelection.personalizationData);
                    templateSnapshot = {
                        templateId: template._id,
                        code: template.code,
                        version: template.version,
                        title: template.title,
                    };
                }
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
                    idempotencyKey: orderIdempotencyKey,
                    requestFingerprint: fingerprint,
                    customerId: customer._id,
                    productSnapshot: {
                        productId: currentProduct._id, categoryId: currentCategory._id, productSlug: currentProduct.slug ?? currentProduct._id.toString(),
                        productName: currentProduct.name, categoryName: currentCategory.name, imageUrl: currentProduct.imageUrl, sizeLabel: currentProduct.sizeLabel,
                        unitPricePaise: estimate.unitPricePaise,
                    },
                    designSampleSnapshot,
                    designSourceSnapshot: {
                        source: designSelection.source,
                        ...(templateSnapshot ? { template: templateSnapshot } : {}),
                        personalizationData: designSelection.personalizationData,
                    },
                    printSpecificationsSnapshot: validatedPrintSpecifications,
                    formSnapshot: { categoryId: currentCategory._id, ...createFormSnapshot(currentCategory.formSchemaVersion || 1, currentCategory.formSchema ?? []) },
                    customizationData: structuredClone(customization),
                    attachments,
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
                await reserveOrderStock({
                    orderId: order._id,
                    productId: currentProduct._id,
                    quantity: estimate.quantity,
                    session,
                    holdForPayment: estimate.advancePaise > 0,
                });
                if (estimate.advancePaise === 0) {
                    transitionOrder(order, 'ARTWORK_REVIEW', { type: 'system' }, 'No advance payment is due');
                    await order.save({ session });
                }
                createdOrder = { id: order.id, orderNumber: order.orderNumber, trackingToken: order.trackingToken, state: order.state };
            });
        } finally { await session.endSession(); }
        if (!createdOrder) throw new AppError('Order could not be created', 500);
        if (reusedExistingOrder) await cleanupPrivateArtworkAssets(uploadedAssets);
        res.status(reusedExistingOrder ? 200 : 201).json({ success: true, data: createdOrder });
    } catch (error) {
        await cleanupPrivateArtworkAssets(uploadedAssets);
        if (idempotencyKey && requestFingerprint && isDuplicateKeyError(error)) {
            try {
                const existing = await Order.findOne({ userId: req.user?._id, idempotencyKey }).lean();
                if (existing && existing.requestFingerprint === requestFingerprint) {
                    return res.status(200).json({
                        success: true,
                        data: {
                            id: existing._id.toString(),
                            orderNumber: existing.orderNumber,
                            trackingToken: existing.trackingToken,
                            state: existing.state,
                        },
                    });
                }
                if (existing) return next(new AppError('This idempotency key was already used with different order details', 409));
            } catch (lookupError) {
                return next(lookupError);
            }
        }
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
        if (typeof state === 'string' && ORDER_STATES.includes(state as OrderState)) filter.state = state as OrderState;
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
    const session = await mongoose.startSession();
    try {
        const toState = String(req.body.toState) as OrderState;
        if (toState === 'COMPLETED') throw new AppError('Use the fulfillment completion action after payment and collection are confirmed', 409);
        const changedOrder: { value: IOrder | null; fromState?: OrderState } = { value: null };
        await session.withTransaction(async () => {
            const order = await Order.findById(req.params.id).session(session);
            if (!order) throw new AppError('Order not found', 404);
            if (toState === 'DISPATCHED') throw new AppError('Use the courier dispatch action to record tracking and dispatch together', 409);
            if (toState === 'READY_FOR_PICKUP' && order.fulfillmentMode !== 'pickup') {
                throw new AppError('Only pickup orders can be marked ready for collection', 409);
            }
            if (toState === 'READY_FOR_DISPATCH' && order.fulfillmentMode !== 'courier') {
                throw new AppError('Only courier orders can be marked ready for dispatch', 409);
            }
            if (toState === 'PRINTING') await consumeOrderStock(order._id, session);
            if (toState === 'CANCELLED') {
                await releaseOrderStock(order._id, session);
                await Payment.updateMany({ orderId: order._id, status: 'pending' }, { $set: { status: 'failed' } }, { session });
            }
            changedOrder.fromState = order.state;
            transitionOrder(order, toState, { type: 'admin', id: req.user?._id.toString() }, req.body.note);
            await order.save({ session });
            changedOrder.value = order;
        });
        const order = changedOrder.value;
        if (!order) throw new AppError('Order state could not be updated', 500);
        const milestone: { eventType: NotificationEvent; title: string; message: string } | undefined =
            order.state === 'DESIGNING' && changedOrder.fromState === 'ARTWORK_REVIEW'
                ? { eventType: 'artwork_review', title: 'Artwork approved', message: 'Your artwork has passed review and design work can begin.' }
                : order.state === 'QUALITY_CHECK'
                    ? { eventType: 'quality_checked', title: 'Quality check complete', message: 'Your print job has passed its quality check.' }
                    : order.state === 'READY_FOR_PICKUP'
                        ? { eventType: 'ready_for_pickup', title: 'Order ready for pickup', message: 'Your order is ready for collection.' }
                        : order.state === 'READY_FOR_DISPATCH'
                            ? { eventType: 'ready_for_dispatch', title: 'Order ready to dispatch', message: 'Your order is ready and will be dispatched after the balance is settled.' }
                            : undefined;
        if (milestone) void queueOrderMilestone(order._id.toString(), milestone.eventType, milestone.title, milestone.message).catch((error) => console.error('[ORDER_NOTIFICATION]', error));
        res.json({ success: true, data: order });
    } catch (error) { next(error); }
    finally { await session.endSession(); }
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
        transitionOrder(order, 'DISPATCHED', { type: 'admin', id: req.user?._id.toString() }, `Dispatched via ${carrier} · ${trackingNumber}`);
        await order.save();
        void queueOrderMilestone(order.id, 'shipped', 'Order dispatched', `${carrier} tracking number: ${trackingNumber}`).catch((error) => console.error('[ORDER_NOTIFICATION]', error));
        res.json({ success: true, data: order.deliveryTracking });
    } catch (error) { next(error); }
}

export async function completeOrder(req: Request, res: Response, next: NextFunction) {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) throw new AppError('Order not found', 404);
        const pickupReady = order.fulfillmentMode === 'pickup' && ['READY_FOR_PICKUP', 'READY_FOR_DISPATCH'].includes(order.state);
        const courierReady = order.fulfillmentMode === 'courier' && (
            order.state === 'DISPATCHED' ||
            (order.state === 'READY_FOR_DISPATCH' && Boolean(order.deliveryTracking?.dispatchedAt))
        );
        if (!pickupReady && !courierReady) throw new AppError('Only collected pickup orders or dispatched courier orders can be completed', 409);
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
