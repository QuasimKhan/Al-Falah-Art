import { validateContent, uploadPrivateArtwork, cleanupPrivateArtworkAssets } from '../services/privateAssets';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import mongoose from 'mongoose';
import Category from '../models/Category';
import Coupon from '../models/Coupon';
import DesignSample from '../models/DesignSample';
import DesignTemplate from '../models/DesignTemplate';
import InventoryAdjustment from '../models/InventoryAdjustment';
import InventoryItem from '../models/InventoryItem';
import Product from '../models/Product';
import StockReservation from '../models/StockReservation';
import SiteSettings, { getSiteSettingsSingleton, SITE_SETTINGS_KEY } from '../models/SiteSettings';
import { AppError } from '../utils/AppError';
import { privateCloudinary } from '../config/cloudinary';
import {
    categoryCreateSchema,
    categoryUpdateSchema,
    couponCreateSchema,
    couponInputToModel,
    couponUpdateSchema,
    inventoryAdjustmentSchema,
    productCreateSchema,
    productUpdateSchema,
    sampleCreateSchema,
    sampleUpdateSchema,
    settingsUpdateSchema,
    templateCreateSchema,
    templateUpdateSchema,
} from '../services/catalogAdminContract';
import type { z } from 'zod';

type AnyModel = mongoose.Model<any>;
type BodySchema = z.ZodTypeAny;

function parseBody(schema: BodySchema, body: unknown): Record<string, unknown> {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
        const details = parsed.error.issues
            .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
            .join('; ');
        throw new AppError(`Invalid request: ${details}`, 400);
    }
    return parsed.data as Record<string, unknown>;
}

function parseId(value: unknown): string {
    if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) throw new AppError('Invalid record id', 400);
    return value;
}

function normalizeError(error: unknown): unknown {
    if (error instanceof AppError) return error;
    if (error instanceof mongoose.Error.VersionError) {
        return new AppError('This record changed in another session. Reload it before saving your changes.', 409);
    }
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
        return new AppError('A record with that slug or coupon code already exists', 409);
    }
    if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
        return new AppError('Saved content failed model validation', 400);
    }
    return error;
}

function endpoint(operation: (req: Request) => Promise<{ status?: number; data: unknown }>): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
        operation(req)
            .then(({ status = 200, data }) => res.status(status).json({ success: true, data }))
            .catch((error: unknown) => next(normalizeError(error)));
    };
}

function couponForClient(value: any) {
    const plain = typeof value?.toObject === 'function' ? value.toObject() : { ...value };
    const { discountValue, ...rest } = plain;
    return {
        ...rest,
        discountPercent: plain.discountType === 'percentage' ? discountValue : undefined,
        discountPaise: plain.discountType === 'fixed' ? discountValue : undefined,
    };
}

function crudHandlers(
    model: AnyModel,
    createSchema: BodySchema,
    updateSchema: BodySchema,
    beforeSave?: (data: Record<string, unknown>, existing?: any) => Promise<void>,
    transform = (data: Record<string, unknown>) => data,
) {
    return {
        list: endpoint(async () => {
            const records = await model.find({}).sort({ updatedAt: -1 }).lean();
            return { data: model === Coupon ? records.map(couponForClient) : records };
        }),
        get: endpoint(async (req) => {
            const record = await model.findById(parseId(req.params.id)).lean();
            if (!record) throw new AppError('Record not found', 404);
            return { data: model === Coupon ? couponForClient(record) : record };
        }),
        create: endpoint(async (req) => {
            const data = transform(parseBody(createSchema, req.body));
            await beforeSave?.(data);
            if (model === Category && !data.slug && typeof data.name === 'string') {
                const root =
                    data.name
                        .normalize('NFKD')
                        .toLowerCase()
                        .replace(/[^\p{L}\p{N}]+/gu, '-')
                        .replace(/^-+|-+$/g, '') || 'print';
                let slug = root;
                for (let n = 2; await Category.exists({ slug }); n++) slug = root + '-' + n;
                data.slug = slug;
            }
            const record = await model.create(data);
            return { status: 201, data: model === Coupon ? couponForClient(record) : record };
        }),
        update: endpoint(async (req) => {
            const id = parseId(req.params.id);
            const data = transform(parseBody(updateSchema, req.body));
            const record = await model.findById(id);
            if (!record) throw new AppError('Record not found', 404);
            await beforeSave?.(data, record);
            Object.assign(record, data);
            await record.save();
            return { data: model === Coupon ? couponForClient(record) : record };
        }),
        deactivate: endpoint(async (req) => {
            const record = await model.findById(parseId(req.params.id));
            if (!record) throw new AppError('Record not found', 404);
            record.isActive = false;
            await record.save();
            return { data: model === Coupon ? couponForClient(record) : record };
        }),
    };
}

async function validateProductCategory(data: Record<string, unknown>, existing?: any) {
    if (Array.isArray(data.gallery)) data.imageUrl = data.gallery[0] ?? '';
    else if (typeof data.imageUrl === 'string' && existing?.gallery?.length && data.imageUrl !== existing.imageUrl) {
        const photos = [data.imageUrl, ...existing.gallery.filter((photo: string) => photo !== data.imageUrl)].filter(
            Boolean,
        );
        if (photos.length > 12) throw new AppError('Remove a product photo before adding another cover.', 400);
        data.gallery = photos;
        data.imageUrl = (data.gallery as string[])[0] ?? '';
    }
    if (data.customSizing && !(Array.isArray(data.variants) ? data.variants : existing?.variants)?.length)
        throw new AppError('Add a size before enabling custom sizing', 400);
    const categoryId = data.categoryId ?? existing?.categoryId;
    if (!categoryId || !(await Category.exists({ _id: categoryId })))
        throw new AppError('A valid product category is required', 400);
}

async function validateSampleRelations(data: Record<string, unknown>, existing?: any) {
    const productId = data.productId ?? existing?.productId;
    const categoryId = data.categoryId ?? existing?.categoryId;
    if (!productId && !categoryId) throw new AppError('A sample must belong to a product or category', 400);
    const product = productId ? await Product.findById(productId).select('categoryId').lean() : null;
    if (productId && !product) throw new AppError('Sample product not found', 400);
    if (categoryId && !(await Category.exists({ _id: categoryId })))
        throw new AppError('Sample category not found', 400);
    if (product && categoryId && product.categoryId.toString() !== String(categoryId)) {
        throw new AppError('Sample category must match the product category', 400);
    }
}

async function validateTemplateRelations(data: Record<string, unknown>, existing?: any) {
    const productId = data.productId ?? existing?.productId;
    const categoryId = data.categoryId ?? existing?.categoryId;
    const product = productId ? await Product.findById(productId).select('categoryId').lean() : null;
    if (!product) throw new AppError('Template product not found', 400);
    if (!categoryId || product.categoryId.toString() !== String(categoryId)) {
        throw new AppError('Template category must match its product category', 400);
    }
}

export const adminCategoryHandlers = crudHandlers(
    Category,
    categoryCreateSchema,
    categoryUpdateSchema,
    async (data) => {
        if (data.imageUrl === '') data.imageUrl = undefined;
    },
);
export const adminProductHandlers = crudHandlers(
    Product,
    productCreateSchema,
    productUpdateSchema,
    validateProductCategory,
);
export const adminSampleHandlers = crudHandlers(
    DesignSample,
    sampleCreateSchema,
    sampleUpdateSchema,
    validateSampleRelations,
);
export const adminDesignTemplateHandlers = crudHandlers(
    DesignTemplate,
    templateCreateSchema,
    templateUpdateSchema,
    validateTemplateRelations,
);
export const adminCouponHandlers = crudHandlers(
    Coupon,
    couponCreateSchema,
    couponUpdateSchema,
    undefined,
    couponInputToModel,
);

export const uploadDesignTemplateAsset = endpoint(async (req) => {
    if (!req.file) throw new AppError('Choose a PDF, PNG, or JPG template file', 400);
    const asset = await uploadPrivateArtwork(req.file);
    const data = {
        storageKey: asset.publicId,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        originalName: req.file.originalname,
    };
    if (!req.body.details) return { status: 201, data };
    try {
        const input = parseBody(templateCreateSchema, {
            ...JSON.parse(req.body.details),
            storageKey: data.storageKey,
            mimeType: data.mimeType,
        });
        await validateTemplateRelations(input);
        const template = await DesignTemplate.create(input);
        return { status: 201, data: template };
    } catch (error) {
        await cleanupPrivateArtworkAssets([asset]);
        throw error;
    }
});

export const listAdminInventory: RequestHandler = endpoint(async (req) => ({
    data:
        req.query.history === '1'
            ? await InventoryAdjustment.find({})
                .sort({ createdAt: -1 })
                .limit(100)
                .populate({ path: 'inventoryItemId', populate: { path: 'productId', select: 'name' } })
                .lean()
            : await InventoryItem.find({}).populate('productId', 'name slug isActive').sort({ updatedAt: -1 }).lean(),
}));

export const adjustAdminInventory: RequestHandler = async (req, res, next) => {
    const session = await mongoose.startSession();
    let response: { adjustment: unknown; inventory: unknown } | undefined;
    let parsedInput: ReturnType<typeof inventoryAdjustmentSchema.parse> | undefined;
    try {
        const input = inventoryAdjustmentSchema.parse(req.body);
        parsedInput = input;
        const actorId = req.user?._id;
        if (!actorId) throw new AppError('Administrator identity is required', 401);

        await session.withTransaction(async () => {
            const prior = await InventoryAdjustment.findOne({ idempotencyKey: input.idempotencyKey }).session(session);
            if (prior) {
                const inventory = await InventoryItem.findOne({
                    productId: input.productId,
                    variantKey: input.variantKey,
                }).session(session);
                if (
                    !inventory ||
                    prior.inventoryItemId.toString() !== inventory._id.toString() ||
                    prior.delta !== input.delta ||
                    prior.reason !== input.reason
                ) {
                    throw new AppError('Inventory idempotency key was already used for a different adjustment', 409);
                }
                response = { adjustment: prior, inventory };
                return;
            }

            const product = await Product.findById(input.productId).select('_id').session(session);
            if (!product) throw new AppError('Inventory product not found', 404);
            const inventory = await InventoryItem.findOneAndUpdate(
                { productId: product._id, variantKey: input.variantKey },
                {
                    $setOnInsert: {
                        productId: product._id,
                        variantKey: input.variantKey,
                        onHandQuantity: 0,
                        reservedQuantity: 0,
                    },
                },
                { new: true, upsert: true, session, setDefaultsOnInsert: true },
            );
            const resultingOnHandQuantity = inventory.onHandQuantity + input.delta;
            if (
                !Number.isSafeInteger(resultingOnHandQuantity) ||
                resultingOnHandQuantity < inventory.reservedQuantity
            ) {
                throw new AppError('Adjustment cannot reduce on-hand stock below reserved stock', 409);
            }
            const update = await InventoryItem.updateOne(
                {
                    _id: inventory._id,
                    onHandQuantity: inventory.onHandQuantity,
                    reservedQuantity: { $lte: resultingOnHandQuantity },
                },
                { $inc: { onHandQuantity: input.delta } },
                { session },
            );
            if (update.modifiedCount !== 1)
                throw new AppError('Inventory changed concurrently; refresh and retry', 409);
            const updatedInventory = await InventoryItem.findById(inventory._id).session(session);
            if (!updatedInventory) throw new AppError('Inventory record disappeared during adjustment', 409);
            const [adjustment] = await InventoryAdjustment.create(
                [
                    {
                        inventoryItemId: updatedInventory._id,
                        actorId,
                        delta: input.delta,
                        resultingOnHandQuantity,
                        reason: input.reason,
                        idempotencyKey: input.idempotencyKey,
                    },
                ],
                { session },
            );
            response = { adjustment, inventory: updatedInventory };
        });
        if (!response) throw new AppError('Inventory adjustment could not be recorded', 500);
        res.status(201).json({ success: true, data: response });
    } catch (error) {
        if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
            return next(new AppError('Invalid inventory adjustment', 400));
        }
        if (error && typeof error === 'object' && 'code' in error && error.code === 11000 && parsedInput) {
            const prior = await InventoryAdjustment.findOne({ idempotencyKey: parsedInput.idempotencyKey }).lean();
            const inventory = await InventoryItem.findOne({
                productId: parsedInput.productId,
                variantKey: parsedInput.variantKey,
            }).lean();
            if (
                prior &&
                inventory &&
                prior.inventoryItemId.toString() === inventory._id.toString() &&
                prior.delta === parsedInput.delta &&
                prior.reason === parsedInput.reason
            ) {
                return res.status(200).json({ success: true, data: { adjustment: prior, inventory } });
            }
            return next(new AppError('Inventory adjustment conflicts with an existing record', 409));
        }
        next(normalizeError(error));
    } finally {
        await session.endSession();
    }
};

export const getAdminSiteSettings: RequestHandler = endpoint(async () => ({
    data: await getSiteSettingsSingleton(),
}));

export const uploadCatalogImage: RequestHandler = endpoint(async (req) => {
    if (!req.file) throw new AppError('Choose a photo', 400);
    await validateContent(req.file, true);
    const imageUrl = await new Promise<string>((resolve, reject) => {
        const stream = privateCloudinary.uploader.upload_stream(
            { folder: 'al-falah-art/catalog', resource_type: 'image', type: 'upload' },
            (err, result) =>
                err || !result?.secure_url
                    ? reject(new AppError('Image upload failed', 502))
                    : resolve(result.secure_url),
        );
        stream.once('error', reject);
        stream.end(req.file!.buffer);
    });
    return { status: 201, data: { imageUrl } };
});

export const updateAdminSiteSettings: RequestHandler = endpoint(async (req) => {
    const data = parseBody(settingsUpdateSchema, req.body);
    const settings = await getSiteSettingsSingleton();
    if (data.expectedVersion !== undefined && data.expectedVersion !== (settings.__v ?? 0)) {
        throw new AppError('Shop settings changed in another session. Reload and review before saving.', 409);
    }
    delete data.expectedVersion;
    const banner = data.offerBanner as Record<string, unknown> | undefined;
    delete data.offerBanner;
    if (data.maximumDeliveryChargePaise === null) {
        delete data.maximumDeliveryChargePaise;
        settings.maximumDeliveryChargePaise = undefined;
    }
    Object.assign(settings, data);
    if (banner) Object.assign(settings.offerBanner, banner);
    await settings.save();
    return { data: settings };
});

export const adminSiteSettingsKey = SITE_SETTINGS_KEY;
