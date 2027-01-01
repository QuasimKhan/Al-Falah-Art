import { readAppToken } from '../auth/authService';
import {promote,redeem} from '../services/promotions';
import {readQuoteSettings} from '../models/SiteSettings';
import {randomUUID} from 'node:crypto';
import { uploadIdentity } from '../services/spool';
import { deliveryAddress } from '../../../shared/address.mjs';
import { jobFilter } from '../services/jobFilters';
import { carrierDestination } from '../../../shared/carrier.mjs';
import { serverEnvironment } from '../config/env';
import { linkAssets } from '../services/assetLifecycle';
import { fields, detailView, summaryView, proofView } from '../services/orderViews';
import { reserveCoupon } from '../services/couponRedemption';
import { z } from 'zod';
import { identity } from '../services/identity';
import type { Submission, EstimateRequest } from '../../../shared/print';
import { clearCommitments, lockOrder, retainDebitClaims } from '../services/orderLocks';
import GatewayEvent from '../models/GatewayEvent';
import StockReservation from '../models/StockReservation';
import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';

import Order, { type IOrder } from '../models/Order';
import Customer from '../models/Customer';
import Product from '../models/Product';
import Category, { briefTypeFor } from '../models/Category';
import DesignSample from '../models/DesignSample';
import { createFormSnapshot, validateCustomFormData, effectiveVersion } from '../services/customFormSchema';
import { validatePosterForm, validateTextDirections, validateWeddingForm } from '../services/curatedPrintForms';
import { confirmQuoteSettings, estimateOrderPrice, requireQuote } from '../services/orderPricing';
import { canTransitionOrder, transitionOrder } from '../services/orderTransitions';
import { AppError, FormIssue } from '../utils/AppError';
import { ORDER_STATES, type OrderState } from '../models/Order';
import { paymentPage } from '../services/paymentReporting';
import { checkoutState, groupByParent, ledger, orderAmounts, requireReconciled, statuses, summarizeLedger } from '../services/finance';
import Payment from '../models/Payment';
import { privateCloudinary } from '../config/cloudinary';
import Proof from '../models/Proof';
import DesignTemplate from '../models/DesignTemplate';
import {
    inspectPrintArtwork,
    validateArtworkCount,
    validatePrintSpecifications,
} from '../services/printArtworkValidation';
import { STOCK_RESERVATION_TTL_MS, consumeOrderStock, releaseOrderStock, reserveOrderStock } from '../services/stockReservations';
import { submissionFingerprints, isDuplicateKeyError, readIdempotencyKey } from '../services/idempotency';

import { cleanupPrivateArtworkAssets, uploadPrivateArtwork } from '../services/privateAssets';
export { cleanupPrivateArtworkAssets } from '../services/privateAssets';
type ArtworkFile = Express.Multer.File;
type UploadedArtworkAsset = { publicId: string; resourceType: 'raw' | 'image' };

function parseDesignSelection(value: unknown) {
    const selection = parseObject(value ?? {}, 'Design selection');
    if (!selection || typeof selection !== 'object' || Array.isArray(selection)) {
        throw new AppError('Choose a design source', 400);
    }
    const data = selection as Record<string, unknown>;
    if (data.source !== 'admin_template' && data.source !== 'customer_artwork' && data.source !== 'studio_request') {
        throw new AppError('Choose a design method', 400);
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
        source: 'admin_template' | 'customer_artwork' | 'studio_request';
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

const phoneField = z.string().trim().max(32).regex(/^[+()\d. -]+$/).refine(value => {
    const count = value.replace(/\D/g, '').length;
    return count >= 7 && count <= 15;
}, 'Enter a phone number with 7 to 15 digits.');
const contactFields = z.object({
    name: z.string().trim().min(1).max(120), phone: phoneField,
    email: z.union([z.string().trim().email().max(254), z.literal('')]).optional(),
});
function contactErrors(error: z.ZodError) {
    return new FormIssue(Object.fromEntries(error.issues.map(issue => {
        const field = String(issue.path[0] ?? '_form');
        return [field === 'recipientName' ? 'name' : field, issue.message];
    })), 3);
}

function parseObject(value: unknown, label: string) {
    if (typeof value === 'string') {
        try {
            return JSON.parse(value);
        } catch {
            throw new AppError(`${label} must be valid JSON`, 400);
        }
    }
    return value;
}

type ProductImageOrder = { productSnapshot: { productId: mongoose.Types.ObjectId; imageUrl?: string } };

async function includeProductImages<T extends ProductImageOrder>(orders: T[]): Promise<T[]> {
    const missingImageOrders = orders.filter((order) => !order.productSnapshot.imageUrl);
    if (!missingImageOrders.length) return orders;
    const productIds = [
        ...new Map(
            missingImageOrders.map((order) => [
                String(order.productSnapshot.productId),
                order.productSnapshot.productId,
            ]),
        ).values(),
    ];
    const products = await Product.find({ _id: { $in: productIds } })
        .select('_id imageUrl')
        .lean();
    const images = new Map(
        products.filter((product) => product.imageUrl).map((product) => [String(product._id), product.imageUrl!]),
    );
    return orders.map((order) => {
        const imageUrl = order.productSnapshot.imageUrl ?? images.get(String(order.productSnapshot.productId));
        return imageUrl ? ({ ...order, productSnapshot: { ...order.productSnapshot, imageUrl } } as T) : order;
    });
}

export async function estimatePrice(req: Request<object, unknown, EstimateRequest>, res: Response, next: NextFunction) {
    try {
        const estimate = await estimateOrderPrice({
            buyer: readAppToken(req.cookies?.jwt,serverEnvironment.JWT_SECRET)?.sub,
            offlineBalance:req.body.offlineBalance===true,
            productId: String(req.body.productId ?? ''),
            quantity: req.body.quantity,
            fulfillmentMode: req.body.fulfillmentMode,
            couponCode: req.body.couponCode,
            stockVariant: req.body.stockVariant,
            choice: req.body.choice,
        });
        const { product, settingsAt: _settingsAt, ...price } = estimate;
        res.json({ success: true, data: { ...price, currency: 'INR', productName: product?.name } });
    } catch (error) {
        next(error);
    }
}

export async function recoverCustomerOrder(req: Request, res: Response, next: NextFunction) {
    res.set('Cache-Control', 'private, no-store');
    try {
        if (!req.user?._id) throw new AppError('Sign in to check this submission', 401);
        const idempotencyKey = readIdempotencyKey(req.get('Idempotency-Key'));
        if (!idempotencyKey) throw new AppError('Enter a valid submission reference', 400);
        const order = await Order.findOne({ userId: req.user._id, idempotencyKey })
            .select('_id orderNumber state').lean();
        res.json({ success: true, data: order ?
            { id: String(order._id), orderNumber: order.orderNumber, state: order.state } : null });
    } catch (error) {
        next(error);
    }
}

async function prepareItem(
    user: NonNullable<Request['user']>,
    body: Record<string, unknown>,
    files: ArtworkFile[],
    uploadedAssets: UploadedArtworkAsset[],
    orderIdempotencyKey: string,
    fingerprint: { current: string },
    checkoutId?: string,
    provided?: Awaited<ReturnType<typeof estimateOrderPrice>>,
) {
    const { productId, quantity, fulfillmentMode, couponCode, formSchemaVersion, shippingAddress, designSampleId } =
        body as unknown as Submission & { designSampleId?: string };
    validateArtworkCount(files.length);
    if (!mongoose.Types.ObjectId.isValid(String(productId ?? '')))
        throw new AppError('Choose a valid product', 400);
    const contact = contactFields.safeParse({ name: body.contactName, phone: body.phone, email: body.email });
    if (!contact.success) throw contactErrors(contact.error);
    const { name: contactName, phone, email } = contact.data;

    const estimate =
        provided ??
        (await estimateOrderPrice({
            buyer: String(user._id),
            offlineBalance: body.offlineBalance === true || body.offlineBalance === 'true',
            productId,
            quantity,
            fulfillmentMode,
            couponCode,
            stockVariant: body.stockVariant,
            choice: parseObject(body.choice, 'Size') as Submission['choice'],
        }));
    if (!provided) requireQuote(body, estimate, serverEnvironment.BASE_QUOTE_COMPAT_UNTIL);
    const stockVariant =
        estimate.printChoice?.stockKey ??
        (typeof body.stockVariant === 'string' ? body.stockVariant.trim().toLowerCase() : 'default');
    const product = estimate.product;
    if (!product) throw new AppError('Product is unavailable', 404);
    const category = await Category.findById(product.categoryId);
    if (!category || !category.isActive) throw new AppError('Product category is unavailable', 404);
    const ready = product.fulfillmentType === 'READY_TO_SHIP';
    if (ready && (files.length || designSampleId || body.designSelection || body.choice))
        throw new AppError('This product ships without artwork', 400);
    const effectivePolicy = product.designSourcePolicy ?? category.designSourcePolicy;
    if (!ready && !effectivePolicy)
        throw new AppError('This product is not yet classified for print design. Contact the studio.', 409);
    const designSelection = ready
        ? { source: 'none' as const, personalizationData: {}, templateId: undefined }
        : parseDesignSelection(body.designSelection);
    if (!ready && effectivePolicy === 'admin_template_only' && designSelection.source !== 'admin_template') {
        throw new AppError('This product accepts admin-provided templates only', 400);
    }
    const studioPolicy = effectivePolicy === 'studio_or_customer_artwork';
    const studioRequest = designSelection.source === 'studio_request';
    if (
        studioRequest &&
        (!studioPolicy || files.length || designSelection.templateId !== undefined || designSampleId)
    ) {
        throw new AppError('Choose an available studio design request without an artwork file or template', 400);
    }
    if (studioPolicy && designSelection.source === 'admin_template')
        throw new AppError('Request a studio design or upload print-ready artwork', 400);
    if (designSelection.source === 'customer_artwork' && designSelection.templateId !== undefined) {
        throw new AppError('Choose either a template or customer artwork, not both', 400);
    }
    if (
        designSelection.source === 'admin_template' &&
        (!mongoose.Types.ObjectId.isValid(String(designSelection.templateId ?? '')) || files.length > 0)
    ) {
        throw new AppError('Choose one active admin template without uploading customer artwork', 400);
    }
    const selectedTemplateId =
        designSelection.source === 'admin_template'
            ? new mongoose.Types.ObjectId(String(designSelection.templateId))
            : undefined;
    if (designSelection.source === 'customer_artwork' && files.length === 0) {
        throw new AppError('Upload at least one print-ready artwork file', 400);
    }
    const selectedTemplate =
        designSelection.source === 'admin_template'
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
        validateTemplatePersonalization(
            selectedTemplate.personalizationFields,
            designSelection.personalizationData,
        );
    } else if (Object.keys(designSelection.personalizationData).length) {
        throw new AppError('Personalization is only available for an admin template', 400);
    }
    let validatedPrintSpecifications = validatePrintSpecifications(
        estimate.printChoice ? undefined : product.printSpecificationOptions,
        parseObject(body.printSpecifications ?? {}, 'Print specifications'),
    );
    const artworkMetadata = files.map((file) =>
        inspectPrintArtwork(
            (file as ArtworkFile).buffer,
            file.mimetype,
            product.printSpecificationOptions?.minimumImageResolutionPx,
            file.size,
        ),
    );
    const version = ready ? effectiveVersion(product, category) : Number(formSchemaVersion ?? 1);
    if (!Number.isSafeInteger(version) || version !== effectiveVersion(product, category))
        throw new AppError('The order form changed. Refresh and try again.', 409);

    let customization = parseObject(body.customizationData ?? {}, 'Customization data') as Record<string, unknown>;
    if (!customization || typeof customization !== 'object' || Array.isArray(customization))
        throw new AppError('Customization data must be an object', 400);
    const categoryFields = customization.categoryFields ?? {};
    const formValidation = validateCustomFormData(
        ready ? [] : (product.formSchema ?? category.formSchema ?? []),
        categoryFields,
    );
    if (!formValidation.valid) throw FormIssue.custom(formValidation.errors);
    customization.categoryFields = formValidation.data;

    const configuredBrief = product.briefType ?? briefTypeFor(category);
    // A finished file for this policy already contains the wedding or poster copy.
    const kind = ready || (studioPolicy && !studioRequest) ? 'General' : configuredBrief;
    if (
        studioRequest &&
        kind === 'General' &&
        (typeof customization.designBrief !== 'string' ||
            !customization.designBrief.trim() ||
            customization.designBrief.length > 8000)
    ) {
        throw new FormIssue({ designBrief: 'Describe your design in up to 8,000 characters' });
    }
    if (studioPolicy && !studioRequest) customization = { categoryFields: formValidation.data };
    const directions = validateTextDirections(customization.textDirections ?? {});
    if (!directions.valid) throw new AppError('Text directions must be auto, left-to-right, or right-to-left', 400);
    const textDirections = directions.data;
    if (kind === 'Wedding Card') {
        const weddingInput = { ...customization };
        delete weddingInput.categoryFields;
        delete weddingInput.textDirections;
        const wedding = validateWeddingForm(weddingInput);
        if (!wedding.valid) throw new FormIssue(wedding.fields);
        customization = { categoryFields: formValidation.data, textDirections, ...wedding.data };
    } else if (kind === 'Poster/Banner') {
        const posterInput = { ...customization };
        delete posterInput.categoryFields;
        delete posterInput.textDirections;
        const poster = validatePosterForm(posterInput, estimate.printChoice?.label);
        if (!poster.valid) throw new FormIssue(poster.fields);
        customization = { categoryFields: formValidation.data, textDirections, ...poster.data };
    }

    if (kind === 'General') {
        customization = {
            categoryFields: formValidation.data,
            ...(studioRequest && { designBrief: String(customization.designBrief).trim() }),
            textDirections: Object.fromEntries(
                Object.entries(textDirections).filter(
                    ([key]) => Object.hasOwn(formValidation.data, key) || (studioRequest && key === 'designBrief'),
                ),
            ),
        };
    }

    let parsedShippingAddress: Record<string, string> | undefined;
    if (fulfillmentMode === 'courier') {
        const address = deliveryAddress(parseObject(shippingAddress, 'Shipping address'));
        if (address.errors)
            throw new FormIssue(
                Object.fromEntries(
                    Object.entries(address.errors).map(([key, value]) => [
                        key === 'recipientName' ? 'name' : key,
                        value,
                    ]),
                ),
                3,
            );
        parsedShippingAddress = address.data;
    }
    let designSampleSnapshot: { sampleId: mongoose.Types.ObjectId; title: string; imageUrl: string } | undefined;
    if (designSampleId) {
        const sample = mongoose.Types.ObjectId.isValid(String(designSampleId))
            ? await DesignSample.findOne({ _id: designSampleId, isActive: true })
            : null;
        if (
            !sample ||
            (sample.productId && sample.productId.toString() !== product._id.toString()) ||
            (sample.categoryId && sample.categoryId.toString() !== category._id.toString())
        )
            throw new AppError('Selected design reference is unavailable for this product', 400);
        designSampleSnapshot = { sampleId: sample._id, title: sample.title, imageUrl: sample.imageUrl };
    }
    const normalizedEmail = typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : user.email;
    const attachments: IOrder['attachments'] = [];
    for (const [index, file] of files.entries()) {
        const uploaded = await uploadPrivateArtwork(file as ArtworkFile, user._id, artworkMetadata[index].mimeType);
        uploadedAssets.push({ publicId: uploaded.publicId, resourceType: uploaded.resourceType });
        attachments.push({
            storageKey: uploaded.publicId,
            originalName: file.originalname,
            mimeType: artworkMetadata[index].mimeType,
            sizeBytes: file.size,
        });
    }
    return async (session: mongoose.ClientSession) => {
        const currentProduct = await Product.findOne({ _id: product._id, isActive: true }).session(session);
        const currentCategory = currentProduct
            ? await Category.findOne({ _id: currentProduct.categoryId, isActive: true }).session(session)
            : null;
        if (!currentProduct || !currentCategory)
            throw new AppError('Product is no longer available. Refresh and try again.', 409);
        if (
            currentCategory.id !== category.id ||
            effectiveVersion(currentProduct, currentCategory) !== version ||
            (currentProduct.briefType ?? briefTypeFor(currentCategory)) !== configuredBrief ||
            currentProduct.updatedAt.getTime() !== product.updatedAt.getTime()
        ) {
            throw new AppError('Print details have changed. Refresh the price and details.', 409);
        }
        const settings = await confirmQuoteSettings(estimate.settingsAt, session);
        const currentPolicy = currentProduct.designSourcePolicy ?? currentCategory.designSourcePolicy;
        if (currentPolicy !== effectivePolicy)
            throw new AppError('Product design policy changed during checkout. Refresh and try again.', 409);
        validatedPrintSpecifications = validatePrintSpecifications(
            estimate.printChoice ? undefined : currentProduct.printSpecificationOptions,
            parseObject(body.printSpecifications ?? {}, 'Print specifications'),
        );
        files.forEach((file, index) => {
            inspectPrintArtwork(
                (file as ArtworkFile).buffer,
                file.mimetype,
                currentProduct.printSpecificationOptions?.minimumImageResolutionPx,
                file.size,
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
            })
                .session(session)
                .lean();
            if (!template)
                throw new AppError(
                    'The selected template is no longer available. Refresh and choose another.',
                    409,
                );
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
            else
                customer = new Customer({
                    userId: user._id,
                    name: contactName.trim(),
                    phone: phone.trim(),
                    email: normalizedEmail,
                    addresses: [],
                });
        }
        customer.name = contactName.trim();
        customer.phone = phone.trim();
        customer.email = normalizedEmail;
        if (
            (body.emailOptIn === 'true' || body.emailOptIn === true) &&
            user.emailVerified &&
            normalizedEmail === user.email.toLowerCase() &&
            !customer.withdrawnAt
        ) {
            customer.emailOptIn = true;
            customer.consentedEmail = normalizedEmail;
            customer.consentedAt = new Date();
            customer.consentSource = 'checkout';
        }
        try {
            await customer.save({ session });
        } catch (error) {
            if ((error as { code?: number }).code === 11000)
                throw new AppError('This phone number is already linked to a different customer record', 409);
            throw error;
        }

        if (!checkoutId) await redeem(estimate, user._id, session);
        const couponId = await reserveCoupon(estimate, session);
        const advanceExpiresAt =
            estimate.advancePaise > 0 ? new Date(Date.now() + STOCK_RESERVATION_TTL_MS) : undefined;
        const [order] = await Order.create(
            [
                {
                    userId: user._id,
                    idempotencyKey: orderIdempotencyKey,
                    requestFingerprint: fingerprint.current,
                    customerId: customer._id,
                    checkoutId,
                    fulfillmentType: currentProduct.fulfillmentType ?? 'PRINT_CUSTOM',
                    feeBreakdownSnapshot: estimate.feeBreakdownSnapshot,
                    promotionGroupSize: estimate.promotionGroupSize,
                    promotionId: estimate.promotionId,
                    promotionDiscountPaise: estimate.promotionDiscountPaise,
                    stockVariant,
                    printChoice: estimate.printChoice,
                    estimatedReadyDate: estimate.estimatedReadyDate,
                    estimatedDeliveryDate: estimate.estimatedDeliveryDate,
                    recordSnapshot: {
                        shop: identity(settings),
                        customer: { name: customer.name, phone: customer.phone, email: customer.email },
                        product: currentProduct.name,
                    },
                    productSnapshot: {
                        productId: currentProduct._id,
                        categoryId: currentCategory._id,
                        productSlug: currentProduct.slug ?? currentProduct._id.toString(),
                        productName: currentProduct.name,
                        sku: currentProduct.sku,
                        compareAtPaise: estimate.compareAtPaise,
                        offerLabel: estimate.offerLabel,
                        categoryName: currentCategory.name,
                        imageUrl: currentProduct.imageUrl,
                        sizeLabel: currentProduct.sizeLabel,
                        unitPricePaise: estimate.unitPricePaise,
                    },
                    designSampleSnapshot,
                    designSourceSnapshot:
                        designSelection.source === 'none'
                            ? undefined
                            : {
                                  source: designSelection.source,
                                  ...(templateSnapshot ? { template: templateSnapshot } : {}),
                                  personalizationData: designSelection.personalizationData,
                              },
                    printSpecificationsSnapshot: validatedPrintSpecifications,
                    formSnapshot: {
                        categoryId: currentCategory._id,
                        ...createFormSnapshot(
                            version,
                            ready ? [] : (currentProduct.formSchema ?? currentCategory.formSchema ?? []),
                        ),
                    },
                    customizationData: structuredClone(customization),
                    attachments,
                    quantity: estimate.quantity,
                    fulfillmentMode,
                    shippingWeightGrams: estimate.shippingWeightGrams
                        ? estimate.shippingWeightGrams * estimate.quantity
                        : undefined,
                    shippingAddress: fulfillmentMode === 'courier' ? parsedShippingAddress : undefined,
                    couponSnapshot: estimate.couponSnapshot ? { ...estimate.couponSnapshot, couponId } : undefined,
                    priceSnapshot: {
                        currency: 'INR',
                        unitPricePaise: estimate.unitPricePaise,
                        subtotalPaise: estimate.subtotalPaise,
                        discountPaise: estimate.discountPaise,
                        deliveryChargePaise: estimate.deliveryChargePaise,
                        platformFeePaise: estimate.platformFeePaise,
                        totalPaise: estimate.totalPaise,
                        advancePaise: estimate.advancePaise,
                        balancePaise: estimate.balancePaise,
                    },
                    advanceExpiresAt,
                    state: 'PENDING_ADVANCE',
                },
            ],
            { session },
        );
        await linkAssets(
            attachments.map((file) => file.storageKey),
            user._id,
            session,
        );
        const reserved = await reserveOrderStock({
            orderId: order._id,
            productId: currentProduct._id,
            quantity: estimate.quantity,
            session,
            variantKey: stockVariant,
            orderDeadline: advanceExpiresAt,
            holdForPayment: estimate.advancePaise > 0,
        });
        if (ready && !reserved) throw new AppError('Stock has not been opened for this product', 409);
        if (estimate.advancePaise === 0) {
            transitionOrder(
                order,
                ready ? 'CONFIRMED' : 'ARTWORK_REVIEW',
                { type: 'system' },
                'No advance payment is due',
            );
            await order.save({ session });
        }
        return {
            id: order.id,
            orderNumber: order.orderNumber,
            trackingToken: order.trackingToken,
            state: order.state,
        };
    };
}

export async function createCustomerOrder(req: Request, res: Response, next: NextFunction) {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const uploadedAssets: UploadedArtworkAsset[] = [];
    let idempotencyKey: string | null = null;
    let matchesFingerprint: ((value?: string) => boolean) | undefined;
    let committed = false;
    try {
        const user = req.user;
        if (!user) throw new AppError('Sign in to place an order', 401);
        const orderIdempotencyKey = readIdempotencyKey(req.get('Idempotency-Key'));
        if (!orderIdempotencyKey) throw new AppError('A valid Idempotency-Key header is required', 400);
        const fingerprint = submissionFingerprints(
            (req.body ?? {}) as Record<string, unknown>,
            files.map(uploadIdentity),
        );
        idempotencyKey = orderIdempotencyKey;
        matchesFingerprint = fingerprint.matches;
        const previousOrder = await Order.findOne({ userId: user._id, idempotencyKey: orderIdempotencyKey }).lean();
        if (previousOrder) {
            if (!fingerprint.matches(previousOrder.requestFingerprint)) {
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
        const place=await prepareItem(user,req.body,files,uploadedAssets,orderIdempotencyKey,fingerprint);
        const session = await mongoose.startSession();
        let createdOrder: { id: string; orderNumber: string; trackingToken: string; state: string } | undefined;
        let reusedExistingOrder = false;
        try {
            await session.withTransaction(async () => {
                const concurrentOrder = await Order.findOne({
                    userId: user._id,
                    idempotencyKey: orderIdempotencyKey,
                }).session(session);
                if (concurrentOrder) {
                    if (!fingerprint.matches(concurrentOrder.requestFingerprint)) {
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
                createdOrder=await place(session);
            });
            committed = Boolean(createdOrder) && !reusedExistingOrder;
        } finally {
            await session.endSession();
        }
        if (!createdOrder) throw new AppError('Order could not be created', 500);
        if (reusedExistingOrder) await cleanupPrivateArtworkAssets(uploadedAssets);
        res.status(reusedExistingOrder ? 200 : 201).json({ success: true, data: createdOrder });
    } catch (error) {
        if (committed || res.headersSent) return next(error);
        const uncertain = (error as { hasErrorLabel?: (label: string) => boolean } | null)
            ?.hasErrorLabel?.('UnknownTransactionCommitResult') === true;
        if (idempotencyKey && matchesFingerprint && (uncertain || isDuplicateKeyError(error))) {
            try {
                const existing = await Order.findOne({ userId: req.user?._id, idempotencyKey }).lean();
                if (existing) {
                    const live = new Set(existing.attachments?.map(file => file.storageKey));
                    await cleanupPrivateArtworkAssets(uploadedAssets.filter(asset => !live.has(asset.publicId)));
                    if (!matchesFingerprint(existing.requestFingerprint))
                        return next(new AppError('This idempotency key was already used with different order details', 409));
                    return res.status(200).json({ success: true, data: {
                        id: String(existing._id), orderNumber: existing.orderNumber,
                        trackingToken: existing.trackingToken, state: existing.state,
                    } });
                }
            } catch (lookupError) {
                return next(lookupError);
            }
        }
        // A transaction with an unknown outcome may still own these private files.
        if (!uncertain) await cleanupPrivateArtworkAssets(uploadedAssets);
        next(error);
    }
}

export async function listMyOrders(req: Request, res: Response, next: NextFunction) {
    try {
        const orders = await includeProductImages(
            await Order.find({ userId: req.user?._id })
                .select('orderNumber quantity state createdAt productSnapshot priceSnapshot fulfillmentType checkoutId')
                .sort({ createdAt: -1,_id:-1 }).skip((Number(req.query?.page || 1)-1)*40).limit(40)
                .lean(),
        );
        const ids = orders.map((order) => order._id);
        const receipts = groupByParent(await Payment.find({ orderId: { $in: ids } }).lean()).orders;
        const data = orders.map((order) => ({
            ...summaryView(order),
            ...orderAmounts(order, summarizeLedger(receipts.get(String(order._id)) ?? [])),
        }));
        res.json({ success: true, data });
    } catch (error) {
        next(error);
    }
}

export async function getMyOrder(req: Request, res: Response, next: NextFunction) {
    try {
        const foundOrder = await Order.findOne({ _id: req.params.id, userId: req.user?._id })
            .select('-queuedUpdates -pendingMilestones -settlementRevision -idempotencyKey -requestFingerprint')
            .lean();
        if (!foundOrder) throw new AppError('Order not found', 404);
        const [order] = await includeProductImages([foundOrder]);
        const [proofs, hold, result] = await Promise.all([
            Proof.find({ orderId: order._id }).sort({ version: -1 }).lean(),
            StockReservation.findOne({ orderId: order._id, state: 'held' }).lean(),
            ledger({ orderId: order._id }),
        ]);
        const amounts = orderAmounts(order, result);
        const deadline = order.state === 'PENDING_ADVANCE' ? order.advanceExpiresAt ?? hold?.expiresAt : undefined;
        res.json({
            success: true,
            data: {
                ...detailView(order),
                ...amounts,
                transactionHistory: result.history,
                ...checkoutState(result, order.state, amounts.balanceDue, deadline),
                holdExpiresAt: deadline,
                proofs: proofs.map(proofView),
            },
        });
    } catch (error) {
        next(error);
    }
}

export async function listAdminOrders(req: Request, res: Response, next: NextFunction) {
    try {
        const states = String(req.query.state ?? '')
            .split(',')
            .filter((v) => ORDER_STATES.includes(v as OrderState));
        const page = Math.min(100000, Math.max(1, Math.floor(Number(req.query.page) || 1)));
        const limit = 24;
        const payment = statuses.find(s => s === req.query.payment);
        const filter = await jobFilter(false, states, String(req.query.q ?? ''));
        if (payment) {
            const candidates = Order.find(filter).select('state priceSnapshot').sort({ createdAt: -1, _id: -1 }).lean().cursor();
            filter._id = { $in: await paymentPage(candidates, payment, (page - 1) * limit, limit + 1) };
        }
        const result = await Order.find(filter)
            .populate('customerId', 'name phone email')
            .sort({ createdAt: -1, _id: -1 })
            .skip(payment ? 0 : (page - 1) * limit)
            .limit(limit + 1)
            .lean();
        const orders = await includeProductImages(result.slice(0, limit));
        const ids = orders.map((order) => order._id);
        const failures = await GatewayEvent.find({ orderId: { $in: ids }, kind: 'payment.failed' })
            .sort({ createdAt: 1 })
            .lean();
        const receipts = await Payment.find({ orderId: { $in: ids } })
            .sort({ createdAt: 1 })
            .lean();
        const proofs = await Proof.find({ orderId: { $in: ids } }).sort({ version: -1 }).lean();
        const byOrder = groupByParent(receipts).orders;
        const failed = groupByParent(failures).orders;
        const latestProof = new Map<string, (typeof proofs)[number]>();
        for (const proof of proofs)
            if (!latestProof.has(String(proof.orderId))) latestProof.set(String(proof.orderId), proof);
        const data = orders.map((order) => {
            const key = String(order._id);
            const result = summarizeLedger(byOrder.get(key) ?? [], failed.get(key));
            const proof = latestProof.get(key);
            return {
                ...detailView(order, true),
                ...orderAmounts(order, result),
                transactionHistory: result.history,
                hasReceipt: result.history.some(m => ['verified', 'Success'].includes(m.status)),
                refundReferences: order.state === 'REFUND_PENDING' ? result.references : undefined,
                latestProof: proof ? proofView(proof) : undefined,
            };
        });
        res.json({ success: true, data, pagination: { page, hasMore: result.length > limit } });
    } catch (error) {
        next(error);
    }
}

// A free gift cannot be packed on the strength of an abandoned basket.
// Serialize with cancellation, expiry and settlement on the same item documents.
async function checkPromotionAdvances(order: IOrder, session: mongoose.ClientSession) {
    if (!order.promotionGroupSize) return;
    const group = {
        userId: order.userId, checkoutId: order.checkoutId, promotionId: order.promotionId,
        promotionGroupSize: order.promotionGroupSize, _id: { $ne: order._id },
    };
    const peers = await Order.find(group).select('_id state priceSnapshot.advancePaise')
        .sort({ _id: 1 }).limit(10).session(session).lean();
    if (peers.length !== order.promotionGroupSize - 1)
        throw new AppError('Check the linked promotion orders before proceeding', 409);
    await Order.updateMany(group, { $inc: { settlementRevision: 1 } }, { session, timestamps: false });
    for (const peer of peers) {
        if (['PENDING_ADVANCE', 'CANCELLATION_REQUESTED', 'CANCELLED', 'REFUND_PENDING', 'REFUNDED'].includes(peer.state) ||
            requireReconciled(await ledger({ orderId: peer._id }, session)) < peer.priceSnapshot.advancePaise)
            throw new AppError('Check all linked promotion advances before packing or printing', 409);
    }
}

export async function changeAdminOrderState(req: Request, res: Response, next: NextFunction) {
    const session = await mongoose.startSession();
    try {
        const toState = String(req.body.toState) as OrderState;
        if (
            ![
                'DESIGNING',
                'PRINTING',
                'QUALITY_CHECK',
                'READY_FOR_PICKUP',
                'READY_FOR_DISPATCH',
                'CANCELLED',
                'CANCELLATION_REQUESTED',
                'REFUND_PENDING',
                'ARTWORK_CHANGES_REQUIRED',
            ].includes(toState)
        )
            throw new AppError('Use the dedicated action for this transition', 409);
        if (toState === 'COMPLETED')
            throw new AppError('Use the fulfillment completion action after payment and collection are confirmed', 409);
        const changedOrder: { value: IOrder | null; fromState?: OrderState } = { value: null };
        await session.withTransaction(async () => {
            const order = await lockOrder(String(req.params.id), session);
            if (req.body.version !== undefined && Number(req.body.version) !== order.get('__v'))
                throw new AppError('Order changed. Refresh before continuing.', 409);
            if (
                toState === 'ARTWORK_CHANGES_REQUIRED' &&
                (order.designSourceSnapshot?.source !== 'customer_artwork' || !req.body.note?.trim())
            )
                throw new AppError('Provide correction instructions for customer artwork', 400);
            if (toState === 'DESIGNING' && order.state === 'PROOF_SHARED') {
                if (await Proof.exists({ orderId: order._id, customerDecision: 'pending' }).session(session))
                    throw new AppError('A proof is awaiting approval', 409);
                order.stateHistory.push({
                    fromState: order.state,
                    toState: 'DESIGNING',
                    actorType: 'admin',
                    actorId: req.user!._id,
                    occurredAt: new Date(),
                    note: 'Recovered a missing proof',
                });
                order.state = 'DESIGNING';
                await order.save({ session });
                changedOrder.value = order;
                return;
            }
            if (!order) throw new AppError('Order not found', 404);
            if (toState === 'DISPATCHED')
                throw new AppError('Use the courier dispatch action to record tracking and dispatch together', 409);
            if (toState === 'READY_FOR_PICKUP' && order.fulfillmentMode !== 'pickup') {
                throw new AppError('Only pickup orders can be marked ready for collection', 409);
            }
            if (toState === 'READY_FOR_DISPATCH' && order.fulfillmentMode !== 'courier') {
                throw new AppError('Only courier orders can be marked ready for dispatch', 409);
            }
            if (toState === 'PRINTING' || (order.state === 'CONFIRMED' &&
                ['READY_FOR_DISPATCH', 'READY_FOR_PICKUP'].includes(toState))) {
                await checkPromotionAdvances(order, session);
                await consumeOrderStock(order._id, session);
            }
            if (toState === 'CANCELLED' || toState === 'REFUND_PENDING') {
                if (!canTransitionOrder(order.state, toState, 'admin'))
                    throw new AppError('The order can no longer be cancelled from this stage', 409);
                const result = await ledger({ orderId: order._id }, session);
                const paid = toState === 'REFUND_PENDING'
                    ? result.history.some(m => ['verified', 'Success'].includes(m.status))
                    : requireReconciled(result);
                if (Boolean(paid) !== (toState === 'REFUND_PENDING'))
                    throw new AppError('Paid orders require a refund. Unpaid orders can be cancelled directly.', 409);
                await retainDebitClaims(order, session);
                await releaseOrderStock(order._id, session);
                await clearCommitments(order, session);
            }
            changedOrder.fromState = order.state;
            transitionOrder(order, toState, { type: 'admin', id: req.user?._id.toString() }, req.body.note);
            await order.save({ session });
            changedOrder.value = order;
        });
        const order = changedOrder.value;
        if (!order) throw new AppError('Order state could not be updated', 500);
        res.json({ success: true, data: fields(order, '_id __v state orderNumber') });
    } catch (error) {
        next(error);
    } finally {
        await session.endSession();
    }
}

export async function dispatchCourierOrder(req: Request, res: Response, next: NextFunction) {
    try {
        const data = await mongoose.connection.transaction(async (session) => {
            const order = await lockOrder(String(req.params.id), session);
            if (order.fulfillmentMode !== 'courier' || order.state !== 'READY_FOR_DISPATCH')
                throw new AppError('Only ready courier orders can be dispatched', 409);
            const paid = requireReconciled(await ledger({ orderId: order._id }, session));
            if (paid < order.priceSnapshot.totalPaise)
                throw new AppError('Settle the full order balance and delivery charge before dispatch', 409);
            const carrier = typeof req.body.carrier === 'string' ? req.body.carrier.trim() : '';
            const trackingNumber = typeof req.body.trackingNumber === 'string' ? req.body.trackingNumber.trim() : '';
            const trackingUrl = carrierDestination(req.body.trackingUrl);
            if (!carrier || !trackingNumber || trackingUrl === null)
                throw new AppError('Enter the carrier, tracking number, and a valid HTTPS tracking link', 400);
            order.deliveryTracking = {
                carrier,
                trackingNumber,
                trackingUrl: trackingUrl || undefined,
                dispatchedAt: new Date(),
            };
            transitionOrder(
                order,
                'DISPATCHED',
                { type: 'admin', id: req.user?._id.toString() },
                `Dispatched via ${carrier} · ${trackingNumber}`,
            );
            await order.save({ session });
            return order.deliveryTracking;
        });
        res.json({ success: true, data });
    } catch (error) {
        next(error);
    }
}

export async function completeOrder(req: Request, res: Response, next: NextFunction) {
    try {
        const data = await mongoose.connection.transaction(async (session) => {
            const order = await lockOrder(String(req.params.id), session);
            const pickupReady =
                order.fulfillmentMode === 'pickup' && ['READY_FOR_PICKUP', 'READY_FOR_DISPATCH'].includes(order.state);
            const courierReady =
                order.fulfillmentMode === 'courier' &&
                (order.state === 'DISPATCHED' ||
                    (order.state === 'READY_FOR_DISPATCH' && Boolean(order.deliveryTracking?.dispatchedAt)));
            if (!pickupReady && !courierReady)
                throw new AppError('Only collected pickup orders or dispatched courier orders can be completed', 409);
            if (order.fulfillmentMode === 'pickup' && req.body.collectionConfirmed !== true)
                throw new AppError('Confirm that the customer collected the order', 400);
            if (
                order.fulfillmentMode === 'courier' &&
                (!order.deliveryTracking?.dispatchedAt || req.body.deliveryConfirmed !== true)
            )
                throw new AppError('Record dispatch and confirm delivery before completion', 400);
            const paid = requireReconciled(await ledger({ orderId: order._id }, session));
            if (paid < order.priceSnapshot.totalPaise)
                throw new AppError('Settle the full outstanding balance before completion', 409);
            transitionOrder(
                order,
                'COMPLETED',
                { type: 'admin', id: req.user?._id.toString() },
                order.fulfillmentMode === 'pickup' ? 'Collected at shop' : 'Delivery confirmed',
            );
            await order.save({ session });
            return fields(order, '_id __v state orderNumber');
        });
        res.json({ success: true, data });
    } catch (error) {
        next(error);
    }
}

export async function getReferenceAccessUrl(req: Request, res: Response, next: NextFunction) {
    try {
        const filter: Record<string, unknown> = { _id: req.params.id };
        if (req.user?.role !== 'admin') filter.userId = req.user?._id;
        const order = await Order.findOne(filter).select('attachments designSourceSnapshot');
        if (!order) throw new AppError('Order not found', 404);
        const templateId = order.designSourceSnapshot?.template?.templateId;
        const index = Number(req.params.index);
        const file =
            req.params.index === undefined && req.user?.role === 'admin' && templateId
                ? await DesignTemplate.findById(templateId).select('mimeType storageKey').lean()
                : Number.isSafeInteger(index) && index >= 0
                  ? order.attachments[index]
                  : undefined;
        if (!file) throw new AppError('Reference file not found', 404);
        const isPdf = file.mimeType === 'application/pdf';
        const format = isPdf
            ? 'pdf'
            : file.mimeType === 'image/png'
              ? 'png'
              : file.mimeType === 'image/webp'
                ? 'webp'
                : 'jpg';
        const url = privateCloudinary.utils.private_download_url(file.storageKey, format, {
            resource_type: isPdf ? 'raw' : 'image',
            type: 'authenticated',
            expires_at: Math.floor(Date.now() / 1000) + 300,
            attachment: req.query.download === '1',
        });
        res.set('Cache-Control', 'private, no-store').json({ success: true, data: { url, expiresInSeconds: 300 } });
    } catch (error) {
        next(error);
    }
}

const cartItems = z
    .array(
        z
            .object({
                productId: z.string().regex(/^[a-f0-9]{24}$/i),
                quantity: z.number().int().positive().max(1000000),
                fulfillmentMode: z.enum(['pickup', 'courier']),
                couponCode: z.string().max(32).optional(),
                stockVariant: z.string().max(64).optional(),
                choice: z
                    .object({
                        variantId: z.string().max(100),
                        width: z.number().optional(),
                        height: z.number().optional(),
                        unit: z.enum(['inch', 'ft']).optional(),
                    })
                    .strict()
                    .optional(),
                offlineBalance: z.boolean().optional(),
                fileCount: z.number().int().min(0).max(5).default(0),
            })
            .passthrough(),
    )
    .min(1)
    .max(10);
async function cartQuote(raw: unknown, buyer?: string) {
    const items = cartItems.parse(raw);
    const quotes = [];
    for (const item of items)
        quotes.push(
            await estimateOrderPrice({
                ...item,
                buyer,
                deferPromotion: true,
                choice: item.choice as Submission['choice'],
            }),
        );
    await promote(quotes, await readQuoteSettings(), buyer);
    const revision = submissionFingerprints({ items: quotes.map((q) => q.revision) }, []).current;
    return { items, quotes, revision };
}
export async function estimateCart(req: Request, res: Response) {
    const { quotes, revision } = await cartQuote(
        req.body.items,
        readAppToken(req.cookies?.jwt, serverEnvironment.JWT_SECRET)?.sub,
    );
    res.json({
        success: true,
        data: {
            revision,
            lines: quotes.map(({ product, settingsAt, ...line }) => ({ ...line, name: product.name })),
        },
    });
}

export async function placeCart(req: Request, res: Response) {
    const key = readIdempotencyKey(req.get('Idempotency-Key'));
    if (!key || key.length > 100) throw new AppError('Supply a checkout reference', 400);
    const files = (req.files ?? []) as ArtworkFile[];
    const user = req.user!;
    const raw = parseObject(req.body.items, 'Cart items');
    const fingerprint = submissionFingerprints(
        { items: raw, revision: req.body.revision },
        files.map(uploadIdentity),
    );
    const assets: UploadedArtworkAsset[] = [];
    const recover = async () => {
        const previous = await Order.findOne({ userId: user._id, idempotencyKey: key })
            .select('checkoutId requestFingerprint')
            .lean();
        if (!previous) return;
        if (!previous.checkoutId || !fingerprint.matches(previous.requestFingerprint))
            throw new AppError('Checkout reference already used', 409);
        const orders = await Order.find({ userId: user._id, checkoutId: previous.checkoutId })
            .select('orderNumber state')
            .limit(10)
            .lean();
        return orders.map((o) => ({ id: String(o._id), orderNumber: o.orderNumber, state: o.state }));
    };
    const existing = await recover();
    if (existing) return res.json({ success: true, data: existing });
    const { items, quotes, revision } = await cartQuote(raw, String(user._id));
    if (revision !== req.body.revision) throw new AppError('Cart prices changed. Refresh your cart.', 409);
    const checkoutId = randomUUID();
    try {
        const commands: Awaited<ReturnType<typeof prepareItem>>[] = [];
        let cursor = 0;
        for (const [i, item] of items.entries()) {
            const slice = files.slice(cursor, cursor + item.fileCount);
            cursor += item.fileCount;
            commands.push(
                await prepareItem(
                    user,
                    item,
                    slice,
                    assets,
                    i ? checkoutId + ':' + i : key,
                    fingerprint,
                    checkoutId,
                    quotes[i],
                ),
            );
        }
        if (cursor !== files.length) throw new AppError('Attach the files for each item again', 400);
        const result = await mongoose.connection.transaction(async (session) => {
            const orders = [];
            const discounted = quotes.find((q) => q.promotionId);
            if (discounted) await redeem(discounted, user._id, session);
            for (const place of commands) orders.push(await place(session));
            return orders;
        });
        return res.status(201).json({ success: true, data: result });
    } catch (err) {
        const uncertain = (err as { hasErrorLabel?: (s: string) => boolean })?.hasErrorLabel?.(
            'UnknownTransactionCommitResult',
        );
        if (!uncertain) await cleanupPrivateArtworkAssets(assets);
        if (uncertain || isDuplicateKeyError(err)) {
            const replay = await recover();
            if (replay) return res.json({ success: true, data: replay });
        }
        throw err;
    }
}
