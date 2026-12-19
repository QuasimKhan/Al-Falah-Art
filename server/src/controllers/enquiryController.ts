import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import Payment from '../models/Payment';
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

import { ledger, summaryFor } from '../services/finance';
async function presentEnquiry(document: IEnquiry, tracking = false) {
    const { paid, history } = await ledger({ enquiryId: document._id });
    const summary = summaryFor(document, paid);
    const { privateFiles, privateProof, ...data } = document.toObject();
    return {
        ...(tracking
            ? {
                  _id: document._id,
                  quantity: document.quantity,
                  deliveryMode: document.deliveryMode,
                  pricingSnapshot: document.pricingSnapshot,
                  estimatedReadyDate: document.estimatedReadyDate,
                  estimatedDeliveryDate: document.estimatedDeliveryDate,
              }
            : data),
        ...summary,
        transactionHistory: history,
        shopName: document.recordSnapshot?.shop.shopName,
        proofType: privateProof?.mimeType,
        attachmentTypes: tracking ? undefined : privateFiles?.map((file: PrivateFile) => file.mimeType),
        verificationPending: Boolean(
            await Payment.exists({ enquiryId: document._id, status: 'pending', verificationPending: true }),
        ),
        productId: document.recordSnapshot ? { name: document.recordSnapshot.product } : data.productId,
        status: ['Awaiting Payment', 'Payment Confirmed'].includes(document.status)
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
import { promises } from '../services/variants';
import { getSiteSettingsSingleton } from '../models/SiteSettings';
import { calculateOrderPrice } from '../services/orderPricing';
import Settings from '../models/Settings';
import Offer from '../models/Offer';
import Category from '../models/Category';
import { AppError } from '../utils/AppError';
import mongoose from 'mongoose';
import { createFormSnapshot, validateCustomFormData } from '../services/customFormSchema';
import { validatePosterForm, validateWeddingForm } from '../services/curatedPrintForms';

// Internal helper to calculate price authoritatively
const calculateExactPrice = async (productId: string, quantity: number, deliveryMode: string, offerCode?: string) => {
    // 1. Validate ObjectId to prevent CastErrors
    if (!mongoose.Types.ObjectId.isValid(productId)) {
        throw new AppError('Invalid Product ID format', 400);
    }
    const product = await Product.findById(productId);
    if (!product) throw new AppError('Product not found', 404);
    if (!product.isActive) throw new AppError('Product is currently unavailable', 400);
    if (product.variants?.length) throw new AppError('Choose a size on the product page for an accurate quote.', 409);

    const applicableSlab = product.pricingSlabs.find(
        (slab) => quantity >= slab.minQty && (slab.maxQty === null || quantity <= slab.maxQty),
    );

    if (!applicableSlab) {
        throw new AppError(`No pricing configured for quantity: ${quantity}`, 400);
    }

    const unitPrice =
        applicableSlab.unitPricePaise !== undefined ? applicableSlab.unitPricePaise / 100 : applicableSlab.pricePerUnit;
    if (unitPrice === undefined) {
        throw new AppError('Pricing slab is missing a unit price', 500);
    }
    const subtotal = unitPrice * quantity;

    let settings = await Settings.findOne();
    if (!settings) {
        settings = await Settings.create({}); // Fallback to defaults if admin hasn't configured yet
    }

    if (!Number.isSafeInteger(quantity) || quantity < 1 || !['Delivery', 'Pickup'].includes(deliveryMode))
        throw new AppError('Invalid quantity or delivery method', 400);
    const shop = await getSiteSettingsSingleton();
    const deliveryCharge =
        calculateOrderPrice({
            product,
            quantity,
            fulfillmentMode: deliveryMode === 'Delivery' ? 'courier' : 'pickup',
            settings: shop,
        }).deliveryChargePaise / 100;

    let discount = 0;
    if (offerCode) {
        if (typeof offerCode !== 'string') throw new AppError('Enter a valid offer code', 400);
        const offer = await Offer.findOne({
            code: offerCode.toUpperCase(),
            isActive: true,
            validFrom: { $lte: new Date() },
            validUntil: { $gte: new Date() },
        });

        if (!offer) throw new AppError('Offer is no longer available', 409);
        if (offer) {
            if (offer.discountType === 'fixed') {
                discount = Math.min(offer.discountValue, subtotal);
            } else {
                discount = Math.min(subtotal, Math.round(subtotal * offer.discountValue) / 100);
            }
        }
    }

    const baseAmount = subtotal - discount;
    let platformFee = 0;
    if (settings.platformFeeType === 'fixed') {
        platformFee = settings.platformFeeValue;
    } else if (settings.platformFeeType === 'percentage') {
        platformFee = (baseAmount * settings.platformFeeValue) / 100;
    }

    const totalPayable = Math.round((baseAmount + deliveryCharge + platformFee) * 100) / 100;
    const advanceRequired = Math.round(totalPayable * shop.advancePaymentPercent) / 100;

    return {
        ...promises(product.estimatedDays ?? shop.processingDays, shop.deliveryDays, deliveryMode === 'Delivery'),
        unitPrice,
        subtotal,
        discount,
        deliveryCharge,
        platformFee,
        totalPayable,
        advanceRequired,
    };
};

// Endpoint: POST /api/v1/enquiries/calculate-price
// Called by the frontend when the user changes quantity/delivery options
export const getPriceEstimate = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { productId, quantity, deliveryMode, offerCode } = req.body;

        if (!productId || !quantity || !deliveryMode) {
            return next(new AppError('Product ID, quantity, and delivery mode are required', 400));
        }

        const pricing = await calculateExactPrice(productId, Number(quantity), deliveryMode, offerCode);

        res.status(200).json({
            success: true,
            data: pricing,
        });
    } catch (error) {
        next(error);
    }
};

// Endpoint: POST /api/v1/enquiries
// Called when the customer finally submits the form
export const submitEnquiry = async (req: Request, res: Response, next: NextFunction) => {
    const uploaded: Awaited<ReturnType<typeof uploadPrivateArtwork>>[] = [];
    let saved = false;
    try {
        const { name, phone, email, type, productId, designId, quantity, deliveryMode, offerCode, formData } = req.body;

        if (
            email != null &&
            (typeof email !== 'string' ||
                (email.trim() && !z.string().email().max(254).safeParse(email.trim()).success))
        )
            throw new AppError('Provide a valid email or leave it blank', 400);
        if (typeof phone !== 'string' || !phone.trim() || typeof name !== 'string' || !name.trim())
            throw new AppError('Provide a name and phone number', 400);
        if (!productId || !quantity || !deliveryMode) {
            return next(new AppError('Missing required product or pricing selection', 400));
        }

        // 1. Authoritative Backend Recalculation (Ignores frontend price completely)
        const pricingSnapshot = await calculateExactPrice(productId, Number(quantity), deliveryMode, offerCode);

        let parsedFormData: any;
        try {
            parsedFormData = typeof formData === 'string' ? JSON.parse(formData) : formData;
        } catch {
            throw new AppError('Order form data must be valid JSON', 400);
        }
        const submittedSchemaVersion = Number(req.body.formSchemaVersion ?? parsedFormData?.formSchemaVersion ?? 1);
        const product = await Product.findById(productId).select('categoryId name');
        if (!product) throw new AppError('Product not found', 404);
        const category = await Category.findById(product.categoryId).select('formSchemaVersion formSchema');
        if (!category) throw new AppError('Product category not found', 404);
        const currentVersion = category.formSchemaVersion || 1;
        const currentFields = category.formSchema || [];
        let categoryFields: Record<string, unknown> = parsedFormData?.categoryFields ?? {};
        if (!parsedFormData || typeof parsedFormData !== 'object' || Array.isArray(parsedFormData))
            throw new AppError('Enter valid form data', 400);
        if (type === 'Wedding Card' || type === 'Poster/Banner') {
            delete parsedFormData.categoryFields;
            delete parsedFormData.formSchemaVersion;
        }
        if (type === 'Wedding Card') {
            const wedding = validateWeddingForm(parsedFormData);
            if (!wedding.valid)
                throw new AppError(`Please correct the wedding details: ${wedding.errors.join(' ')}`, 400);
            parsedFormData = { ...wedding.data, categoryFields };
        } else if (type === 'Poster/Banner') {
            const poster = validatePosterForm(parsedFormData);
            if (!poster.valid) throw new AppError(`Please correct the poster details: ${poster.errors.join(' ')}`, 400);
            parsedFormData = { ...poster.data, categoryFields };
        }
        if (currentFields.length > 0) {
            if (!Number.isSafeInteger(submittedSchemaVersion) || submittedSchemaVersion !== currentVersion) {
                throw new AppError('This order form has changed. Refresh the product form and try again.', 409);
            }
            const validation = validateCustomFormData(currentFields, categoryFields);
            if (!validation.valid) {
                throw new AppError(
                    `Please correct the custom form fields: ${Object.values(validation.errors).join(' ')}`,
                    400,
                );
            }
            categoryFields = validation.data;
        } else if (Object.keys(categoryFields).length > 0) {
            throw new AppError('This product has no configured custom fields', 400);
        }
        const formSchemaSnapshot = createFormSnapshot(currentVersion, currentFields);
        if (parsedFormData && typeof parsedFormData === 'object') parsedFormData.categoryFields = categoryFields;

        // Create or find the customer only after all configured form validation passes.
        let customer = await Customer.findOne({ phone });
        if (!customer) customer = await Customer.create({ name, phone, email });
        const privateFiles: PrivateFile[] = [];
        for (const file of (req.files as Express.Multer.File[] | undefined) ?? []) {
            const asset = await uploadPrivateArtwork(file);
            uploaded.push(asset);
            privateFiles.push({ storageKey: asset.publicId, mimeType: file.mimetype });
        }
        // 5. Create Enquiry with the financial snapshot securely attached
        const enquiry = await Enquiry.create({
            customerId: customer._id,
            productId,
            designId: designId || undefined,
            type,
            quantity: Number(quantity),
            deliveryMode,
            pricingSnapshot,
            estimatedReadyDate: pricingSnapshot.estimatedReadyDate,
            estimatedDeliveryDate: pricingSnapshot.estimatedDeliveryDate,
            recordSnapshot: {
                product: product.name,
                shop: identity(await getSiteSettingsSingleton()),
                customer: { name: name.trim(), phone: phone.trim(), email: email?.trim().toLowerCase() || undefined },
            },
            formData: parsedFormData,
            formSchemaSnapshot,
            privateFiles,
            status: 'Submitted',
        });
        saved = true;

        res.status(201).json({
            success: true,
            message: 'Enquiry submitted successfully',
            trackingToken: enquiry.trackingToken,
        });
    } catch (error) {
        if (!saved) await cleanupPrivateArtworkAssets(uploaded);
        next(error);
    }
};

export const getAdminEnquiries = async (req: Request, res: Response, next: NextFunction) => {
    try {
        // Fetch latest enquiries, populate customer and product data
        const enquiries = await Enquiry.find({})
            .select('-privateFiles -privateProof')
            .populate('customerId', 'name phone')
            .populate('productId', 'name')
            .sort({ createdAt: -1 });

        res.status(200).json({ success: true, data: enquiries });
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

        const missingProof =
            enquiry.status === 'Content/Design Approved' && !enquiry.privateProof && !enquiry.designProofUrl;
        if (
            !missingProof &&
            !['Submitted', 'Under Review', 'Revision Requested', 'Revised by Customer'].includes(enquiry.status)
        ) {
            throw new AppError('A proof cannot be replaced at this stage', 409);
        }
        asset = await uploadPrivateArtwork(req.file);
        enquiry.privateProof = { storageKey: asset.publicId, mimeType: req.file.mimetype };
        enquiry.adminNotes = req.body.adminNotes || '';
        enquiry.status = 'Content/Design Approved'; // Moving to approval stage

        await enquiry.save();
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
            const { paid, history } = await ledger({ orderId: job._id });
            return res.set('Cache-Control', 'private, no-store').json({
                success: true,
                data: {
                    orderNumber: job.orderNumber,
                    status: job.state.replaceAll('_', ' '),
                    quantity: job.quantity,
                    priceSnapshot: job.priceSnapshot,
                    fulfillmentMode: job.fulfillmentMode,
                    printChoice: job.printChoice,
                    productId: { name: job.productSnapshot.productName },
                    estimatedReadyDate: job.estimatedReadyDate,
                    estimatedDeliveryDate: job.estimatedDeliveryDate,
                    transactionHistory: history,
                    ...summaryFor(job, paid),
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
export const approveDesignByCustomer = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const enquiry = await Enquiry.findOne({ trackingToken: req.params.trackingToken });
        if (!enquiry) return next(new AppError('Invalid tracking token', 404));

        if (enquiry.status !== 'Content/Design Approved') {
            return next(new AppError('Design is not in an approvable state', 400));
        }

        if (!enquiry.privateProof && !enquiry.designProofUrl)
            throw new AppError('Request a new proof from the studio', 409);
        enquiry.status = 'Awaiting Payment';
        await enquiry.save();

        res.status(200).json({
            success: true,
            message: 'Design approved successfully',
            data: await presentEnquiry(enquiry, true),
        });
    } catch (error) {
        next(error);
    }
};
