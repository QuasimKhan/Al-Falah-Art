import { uploadIdentity } from '../services/spool';
import { checkUpload, canShareProof, decideProof, proofVersion, shareProof } from '../services/legacyProof';
import { jobFilter } from '../services/jobFilters';
import { paymentPage } from '../services/paymentReporting';
import { linkAssets } from '../services/assetLifecycle';
import { fields, trackingView } from '../services/orderViews';
import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import Order from '../models/Order';
import Customer from '../models/Customer';
import Enquiry, { type IEnquiry, type PrivateFile } from '../models/Enquiry';
import { privateCloudinary } from '../config/cloudinary';
import { uploadPrivateArtwork, cleanupPrivateArtworkAssets } from '../services/privateAssets';

function temporaryLink(file: PrivateFile, download = false) {
    const pdf = file.mimeType === 'application/pdf';
    return privateCloudinary.utils.private_download_url(
        file.storageKey,
        pdf ? 'pdf' : file.mimeType === 'image/png' ? 'png' : file.mimeType === 'image/webp' ? 'webp' : 'jpg',
        {
            type: 'authenticated',
            resource_type: pdf ? 'raw' : 'image',
            attachment: download,
            expires_at: Math.floor(Date.now() / 1000) + 300,
        },
    );
}

import { checkoutState, ledger, summaryFor } from '../services/finance';
async function presentEnquiry(document: IEnquiry, tracking = false) {
    const result = await ledger({ enquiryId: document._id });
    const summary = summaryFor(document, result);
    const data = document.toObject();
    const { privateFiles, privateProof } = data;
    return {
        ...(tracking
            ? {
                  _id: document._id,
                  quantity: document.quantity,
                  deliveryMode: document.deliveryMode,
                  pricingSnapshot: document.pricingSnapshot, feeBreakdownSnapshot: document.feeBreakdownSnapshot,
                  estimatedReadyDate: document.estimatedReadyDate,
                  estimatedDeliveryDate: document.estimatedDeliveryDate,
              }
            : fields(data, '_id __v trackingToken customerId quantity deliveryMode pricingSnapshot feeBreakdownSnapshot estimatedReadyDate estimatedDeliveryDate formData formSchemaSnapshot adminNotes revisionNote recordSnapshot printChoice createdAt type')),
        ...summary,
        transactionHistory: result.history,
        ...checkoutState(result, document.status, summary.balanceDue),
        shopName: document.recordSnapshot?.shop.shopName,
        proofVersion: proofVersion(document),
        canUploadProof: tracking ? undefined : canShareProof(document),
        proofType: privateProof?.mimeType,
        attachmentTypes: tracking ? undefined : privateFiles?.map((file: PrivateFile) => file.mimeType),
        productId: document.recordSnapshot ? { name: document.recordSnapshot.product } : data.productId,
        status: !result.review && ['Awaiting Payment', 'Payment Confirmed'].includes(document.status)
            ? summary.balanceDue === 0
                ? 'Payment Confirmed'
                : 'Awaiting Payment'
            : document.status,
        attachments: tracking
            ? undefined
            : privateFiles?.length
              ? privateFiles.map((file: PrivateFile) => temporaryLink(file))
              : data.attachments,
        attachmentDownloads: tracking ? undefined : privateFiles?.map((file: PrivateFile) => temporaryLink(file, true)),
        proofDownload: privateProof ? temporaryLink(privateProof, true) : undefined,
        designProofUrl: privateProof ? temporaryLink(privateProof) : data.designProofUrl,
    };
}
import Product from '../models/Product';
import { identity } from '../services/identity';
import { confirmQuoteSettings, estimateOrderPrice, enquiryPrice } from '../services/orderPricing';
import { reserveCoupon } from '../services/couponRedemption';
import { readIdempotencyKey, submissionFingerprints, isDuplicateKeyError } from '../services/idempotency';
import Category, { briefTypeFor } from '../models/Category';
import { requireAvailableStock } from '../services/stockKeys';
import DesignSample from '../models/DesignSample';
import { AppError, FormIssue } from '../utils/AppError';
import mongoose from 'mongoose';
import { createFormSnapshot, validateCustomFormData, effectiveVersion } from '../services/customFormSchema';
import { validatePosterForm, validateWeddingForm, validateTextDirections } from '../services/curatedPrintForms';
import { inspectPrintArtwork, validateArtworkCount } from '../services/printArtworkValidation';

// A legacy brief can request only the base item. Recheck availability when accepting the brief.
async function legacyQuote(body: Request['body']) {
    const { productId, quantity, deliveryMode, offerCode } = body;
    if (typeof productId !== 'string' || !['Delivery', 'Pickup'].includes(deliveryMode))
        throw new AppError('Choose a product and delivery method', 400);
    const quote = await estimateOrderPrice({ productId, quantity, couponCode: offerCode,
        fulfillmentMode: deliveryMode === 'Delivery' ? 'courier' : 'pickup' });
    const product = quote.product;
    if(quote.promotionId||product.fulfillmentType==='READY_TO_SHIP')throw new AppError('Use direct checkout for this item',409);
    const category = await Category.findById(product.categoryId);
    if (!category?.isActive) throw new AppError('Product category is unavailable', 404);
    await requireAvailableStock(product._id, 'default', quote.quantity);
    const pricing = { ...enquiryPrice(quote), estimatedReadyDate: quote.estimatedReadyDate,
        estimatedDeliveryDate: quote.estimatedDeliveryDate };
    return { quote, pricing, product, category };
}

export const getPriceEstimate = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { pricing, quote } = await legacyQuote(req.body);
        res.status(200).json({ success: true, data: { ...pricing, feeBreakdownSnapshot:quote.feeBreakdownSnapshot, revision: quote.revision } });
    } catch (error) {
        next(error);
    }
};

type Receipt = Pick<IEnquiry, 'trackingToken' | 'requestFingerprint' | 'privateFiles'>;

export const submitEnquiry = async (req: Request, res: Response, next: NextFunction) => {
    const uploaded: Awaited<ReturnType<typeof uploadPrivateArtwork>>[] = [];
    let committed = false;
    const user = req.user!;
    const idempotencyKey = readIdempotencyKey(req.get('Idempotency-Key'));
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const reference = { submittedBy: user._id, idempotencyKey };
    const findReceipt = (session?: mongoose.ClientSession) => Enquiry.findOne(reference)
        .select('trackingToken requestFingerprint privateFiles').session(session ?? null).lean();
    const fingerprint = submissionFingerprints(req.body, files.map(uploadIdentity));
    function respond(receipt: Receipt, created = false) {
        if (!fingerprint.matches(receipt.requestFingerprint))
            throw new AppError('This reference was used for a different enquiry', 409);
        res.set('Cache-Control', 'private, no-store').status(created ? 201 : 200).json({
            success: true, message: 'Enquiry submitted successfully', trackingToken: receipt.trackingToken,
        });
    }
    try {
        if (!idempotencyKey) throw new AppError('A valid Idempotency-Key header is required', 400);
        const previous = await findReceipt();
        if (previous) return respond(previous);
        const { name, phone, email, type, productId, designId, deliveryMode, formData } = req.body;
        if (typeof phone !== 'string' || !phone.trim() || typeof name !== 'string' || !name.trim())
            throw new AppError('Provide a name and phone number', 400);
        if (email != null && (typeof email !== 'string' ||
            (email.trim() && !z.string().email().max(254).safeParse(email.trim()).success)))
            throw new AppError('Provide a valid email or leave it blank', 400);

        const { pricing, quote, category, product } = await legacyQuote(req.body);
        if (req.body.expectedRevision && req.body.expectedRevision !== quote.revision)
            throw new AppError('Review the updated quote', 409);
        if (type !== (product.briefType ?? briefTypeFor(category)))
            throw new AppError('The required brief changed. Refresh the product form.', 409);
        const policy = product.designSourcePolicy ?? category.designSourcePolicy;
        if (!policy || policy === 'admin_template_only')
            throw new AppError('Choose an available design on the product page', 409);
        validateArtworkCount(files.length);
        if (policy === 'template_or_customer_artwork' && !files.length)
            throw new AppError('Upload your artwork or choose a template on the product page', 400);
        const verifySample = async (session?: mongoose.ClientSession) => {
            if (!designId) return;
            if (typeof designId !== 'string' || !mongoose.Types.ObjectId.isValid(designId))
                throw new AppError('Choose an available design reference', 400);
            const sample = await DesignSample.findOne({ _id: designId, isActive: true }).session(session ?? null);
            if (!sample || (sample.productId && !sample.productId.equals(product._id)) ||
                (sample.categoryId && !sample.categoryId.equals(category._id)))
                throw new AppError('Selected design reference is unavailable for this product', 409);
        };
        await verifySample();

        let raw: unknown;
        try {
            raw = typeof formData === 'string' ? JSON.parse(formData) : formData;
        } catch {
            throw new AppError('Order form data must be valid JSON', 400);
        }
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new AppError('Enter valid form data', 400);
        const { categoryFields, textDirections, formSchemaVersion, ...brief } = raw as Record<string, unknown>;
        const version = effectiveVersion(product, category);
        if (Number(req.body.formSchemaVersion ?? formSchemaVersion ?? 1) !== version)
            throw new AppError('This order form has changed. Refresh the product form and try again.', 409);
        const fields = product.formSchema ?? category.formSchema ?? [];
        const validation = validateCustomFormData(fields, categoryFields ?? {});
        if (!validation.valid)
            throw FormIssue.custom(validation.errors);
        const directions = validateTextDirections(textDirections ?? {});
        if (!directions.valid) throw new AppError('Choose a valid text direction', 400);
        const curated = type === 'Wedding Card' ? validateWeddingForm(brief)
            : type === 'Poster/Banner' ? validatePosterForm(brief) : undefined;
        if (curated && !curated.valid) throw new FormIssue(curated.fields);
        const parsed = { ...(curated?.data ?? brief), categoryFields: validation.data, textDirections: directions.data };
        const snapshot = createFormSnapshot(version, fields);
        const metadata = files.map(file => inspectPrintArtwork(file.buffer, file.mimetype,
            product.printSpecificationOptions?.minimumImageResolutionPx, file.size,));
        const privateFiles: PrivateFile[] = [];
        for (const [index, file] of files.entries()) {
            const { mimeType } = metadata[index];
            const asset = await uploadPrivateArtwork(file, user._id, mimeType);
            uploaded.push(asset);
            privateFiles.push({ storageKey: asset.publicId, mimeType });
        }

        const result = await Enquiry.db.transaction(async session => {
            const existing = await findReceipt(session);
            if (existing) return { receipt: existing, created: false };
            const current = await Product.findOne({ _id: product._id, isActive: true, categoryId: category._id,
                updatedAt: product.updatedAt }).session(session);
            const active = await Category.findOne({ _id: category._id, isActive: true,
                updatedAt: category.updatedAt }).session(session);
            if (!current || !active) throw new AppError('Product or category changed. Refresh the form.', 409);
            await requireAvailableStock(product._id, 'default', quote.quantity, session);
            await verifySample(session);
            const settings = await confirmQuoteSettings(quote.settingsAt, session);
            const contact = { name: name.trim(), phone: phone.trim(), email: email?.trim().toLowerCase() || user.email };
            const customer = await Customer.findOne({ userId: user._id }).session(session)
                ?? new Customer({ ...contact, userId: user._id });
            if (customer.isNew) await customer.save({ session });
            const couponId = await reserveCoupon(quote, session);
            const enquiry = new Enquiry({
                ...reference, requestFingerprint: fingerprint.current, customerId: customer._id, productId,
                designId: designId || undefined, type, quantity: quote.quantity, deliveryMode,
                pricingSnapshot: pricing, feeBreakdownSnapshot:quote.feeBreakdownSnapshot, couponSnapshot: couponId ? { ...quote.couponSnapshot, couponId } : undefined,
                estimatedReadyDate: pricing.estimatedReadyDate, estimatedDeliveryDate: pricing.estimatedDeliveryDate,
                recordSnapshot: { product: product.name, shop: identity(settings), customer: contact },
                formData: parsed, formSchemaSnapshot: snapshot, privateFiles, status: 'Submitted',
            });
            await linkAssets(uploaded.map(file => file.publicId), user._id, session);
            await enquiry.save({ session });
            return { receipt: enquiry, created: true };
        });
        committed = result.created;
        if (!committed) await cleanupPrivateArtworkAssets(uploaded);
        respond(result.receipt, committed);
    } catch (error) {
        if (committed || res.headersSent) return next(error);
        const uncertain = (error as { hasErrorLabel?: (label: string) => boolean })
            ?.hasErrorLabel?.('UnknownTransactionCommitResult');
        if (idempotencyKey && (uncertain || isDuplicateKeyError(error))) {
            try {
                const existing = await findReceipt();
                if (existing) {
                    const live = new Set(existing.privateFiles?.map(file => file.storageKey));
                    await cleanupPrivateArtworkAssets(uploaded.filter(file => !live.has(file.publicId)));
                    return respond(existing);
                }
            } catch (lookupError) {
                return next(lookupError);
            }
        }
        if (!uncertain) await cleanupPrivateArtworkAssets(uploaded);
        next(isDuplicateKeyError(error) ? new AppError('Customer or enquiry already exists. Check the contact details.', 409) : error);
    }
};

export const getAdminEnquiries = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const page = Number(req.query.page || 1);
        const limit = 24;
        const start = (page - 1) * limit;
        const filter = await jobFilter(true, req.query.status ? [String(req.query.status)] : [], String(req.query.q ?? ''));
        const sort = { createdAt: -1, _id: -1 } as const;
        if (req.query.payment) {
            const candidates = Enquiry.find(filter).select('status pricingSnapshot').sort(sort).lean().cursor();
            filter._id = { $in: await paymentPage(candidates, String(req.query.payment), start, limit + 1) };
        }
        const results = await Enquiry.find(filter)
            .select('_id customerId productId createdAt status quantity type deliveryMode recordSnapshot.customer.name recordSnapshot.product')
            .populate('customerId', 'name').populate('productId', 'name')
            .sort(sort).skip(req.query.payment ? 0 : start).limit(limit + 1).lean();
        res.set('Cache-Control', 'private, no-store').json({ success: true, data: results.slice(0, limit),
            pagination: { page, hasMore: results.length > limit } });
    } catch (error) {
        next(error);
    }
};

// Endpoint: GET /api/v1/enquiries/:id
// Admin fetches full details of a single enquiry
export const getAdminEnquiryById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const enquiry = await Enquiry.findById(req.params.id).populate('customerId').populate('productId');

        if (!enquiry) return next(new AppError('Enquiry not found', 404));

        res.set('Cache-Control', 'private, no-store').json({ success: true, data: await presentEnquiry(enquiry) });
    } catch (error) {
        next(error);
    }
};

// Endpoint: PATCH /api/v1/enquiries/:id/proof
// Admin uploads a design proof and updates status
export const uploadDesignProof = async (req: Request, res: Response, next: NextFunction) => {
    let asset: Awaited<ReturnType<typeof uploadPrivateArtwork>> | undefined;
    let saved = false;
    try {
        const enquiry = await Enquiry.findById(req.params.id);
        if (!enquiry) return next(new AppError('Enquiry not found', 404));

        if (!req.file) return next(new AppError('Please upload a proof image file', 400));

        const request = z.strictObject({
            proofVersion: z.string().regex(/^(0|[1-9]\d{0,8})$/).transform(Number),
            adminNotes: z.string().trim().max(2000).optional(),
        }).safeParse(req.body);
        if (!request.success) throw new AppError('Check the proof version and notes.', 400);
        const { proofVersion: version, adminNotes } = request.data;
        checkUpload(enquiry, version);
        asset = await uploadPrivateArtwork(req.file, req.user!._id);
        shareProof(enquiry, version, { storageKey: asset.publicId, mimeType: req.file.mimetype });
        enquiry.adminNotes = adminNotes;

        const proofId = asset.publicId;
        await Enquiry.db.transaction(async session => {
            await linkAssets([proofId], req.user!._id, session);
            await enquiry.save({ session });
        });
        saved = true;

        res.set('Cache-Control', 'private, no-store').json({ success: true, data: await presentEnquiry(enquiry) });
    } catch (error) {
        if (asset && !saved) await cleanupPrivateArtworkAssets([asset]);
        next(error);
    }
};

// Endpoint: GET /api/v1/enquiries/track/:trackingToken
// Public endpoint for customer to view their order status
export const trackEnquiry = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const enquiry = await Enquiry.findOne({ trackingToken: req.params.trackingToken })
            .populate('productId', 'name')
            .select('-customerId'); // Hide customer ID for public link security, but keep order data

        if (!enquiry) {
            const job = await Order.findOne({ trackingToken: req.params.trackingToken }).lean();
            if (!job) throw new AppError('Invalid tracking token', 404);
            const result = await ledger({ orderId: job._id });
            return res.set('Cache-Control', 'private, no-store').json({
                success: true,
                data: {
                    ...trackingView(job),
                    transactionHistory: result.history,
                    ...summaryFor(job, result),
                    ...checkoutState(result, job.state, summaryFor(job, result).balanceDue),
                },
            });
        }

        res.set('Cache-Control', 'private, no-store').json({
            success: true,
            data: await presentEnquiry(enquiry, true),
        });
    } catch (error) {
        next(error);
    }
};

// Endpoint: PATCH /api/v1/enquiries/track/:trackingToken/approve
// Customer approves the design, moving it to Awaiting Payment
function decideByCustomer(revision: boolean) {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const request = z.strictObject({
                proofVersion: z.number().int().positive(),
                note: revision ? z.string().trim().min(1).max(2000) : z.never().optional(),
            }).safeParse(req.body);
            if (!request.success) throw new AppError('Check the proof version and requested changes.', 400);
            const enquiry = await Enquiry.findOne({ trackingToken: req.params.trackingToken });
            if (!enquiry) throw new AppError('Invalid tracking token', 404);
            decideProof(enquiry, request.data.proofVersion, request.data.note);
            // Optimistic concurrency also excludes simultaneous decisions and token renewals.
            enquiry.$where = { trackingToken: req.params.trackingToken };
            await enquiry.save();
            res.set('Cache-Control', 'private, no-store').json({ success: true, data: await presentEnquiry(enquiry, true) });
        } catch (error) { next(error); }
    };
}

export const approveDesignByCustomer = decideByCustomer(false);
export const requestDesignRevision = decideByCustomer(true);
