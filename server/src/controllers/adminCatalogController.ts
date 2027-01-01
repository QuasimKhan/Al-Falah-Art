import { slabPrice } from '../services/money';
import { adminWindow, adminSort, searchPattern } from '../services/adminPages';
import { checkAdjustment, transferStock } from '../services/stockKeys';
import type { StockMove } from '../../../shared/stockKeys.mjs';
import type { PrintVariant } from '../../../shared/print';
import { productFormRevision, sameQuestions } from '../services/customFormSchema';
import { stageAsset, finishAsset, saveWithAssets } from '../services/assetLifecycle';
import { uploadSource } from '../services/spool';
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
import { AppError, EditConflict } from '../utils/AppError';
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
            .map((issue) => issue.code === 'unrecognized_keys'
                ? 'Remove unsupported fields'
                : `${issue.path.join('.') || 'body'}: ${issue.message}`)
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

function endpoint(operation: (req: Request) => Promise<{ status?: number; data: unknown; pagination?: unknown }>): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
        operation(req)
            .then(({ status = 200, data, pagination }) => res.status(status).json({ success: true, data, pagination }))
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

function editableRecord(model: AnyModel, record: any) {
    const plain = typeof record.toObject === 'function' ? record.toObject() : record;
    const data = model === Coupon ? couponForClient(plain) : plain;
    // Old imports can predate Mongoose version keys.
    return { ...data, __v: data.__v ?? 0 };
}

function crudHandlers(
    model: AnyModel,
    createSchema: BodySchema,
    updateSchema: BodySchema,
    beforeSave?: (data: Record<string, unknown>, existing?: any) => Promise<void>,
    transform = (data: Record<string, unknown>) => data,
) {
    function edit(deactivate: boolean) {
        return endpoint(async (req) => {
            const id = parseId(req.params.id);
            const { expectedVersion, ...fields } = req.body ?? {};
            if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0)
                throw new AppError('Reload this record before editing. An edit version is required.', 400);
            if (deactivate && Object.keys(fields).length)
                throw new AppError('Only an edit version is allowed when hiding a record.', 400);

            const patch = deactivate ? { isActive: false } : transform(parseBody(updateSchema, fields));
            const record = await model.findById(id);
            if (!record) throw new AppError('Record not found', 404);
            if ((record.__v ?? 0) !== expectedVersion)
                throw new EditConflict(record.__v ?? 0);

            // Include the original revision in the actual write, even for scalar edits.
            // A coupon redemption can race a change to the redemption ceiling.
            record.$where = {
                __v: record.__v ?? { $exists: false },
                ...(model === Coupon ? { redemptionCount: record.redemptionCount } : {}),
            };
            if (!deactivate) await beforeSave?.(patch, record);
            const priorSizes: PrintVariant[] = record.variants ?? [];
            const nextSizes = model === Product && Array.isArray(patch.variants) ? patch.variants as PrintVariant[] : undefined;
            const moves = (patch.stockMoves ?? []) as StockMove[];
            if (moves.length && !nextSizes) throw new AppError('Review sizes before moving stock', 400);
            delete patch.stockMoves;
            Object.assign(record, patch);
            record.increment();
            try {
                await saveWithAssets(patch, req.user?._id, async session => {
                    if (nextSizes && session)
                        await transferStock(record._id, priorSizes, nextSizes, moves, req.user!._id, expectedVersion, session);
                    return record.save({ session });
                }, Boolean(nextSizes));
            } catch (error) {
                if (!(error instanceof mongoose.Error.VersionError)) throw error;
                const latest = await model.findById(id).select('__v').lean();
                if (!latest || Array.isArray(latest)) throw new AppError('Record not found', 404);
                throw new EditConflict(latest.__v ?? 0);
            }
            return { data: editableRecord(model, record) };
        });
    }

    return {
        list: endpoint(async req => {
            const filter: Record<string, unknown> = {};
            const pattern = searchPattern(req.query?.q);
            if (req.query?.visibility) filter.isActive = req.query.visibility === 'visible';
            if (model === DesignTemplate && req.query?.productId) filter.productId = parseId(req.query.productId);
            if (pattern) {
                const keys = model === Coupon ? ['code'] : model === DesignTemplate ? ['title', 'code'] :
                    model === DesignSample ? ['title', 'slug'] : ['name', 'slug', 'localizedName.hi', 'localizedName.ur'];
                const conditions: Record<string, unknown>[] = keys.map(key => ({ [key]: pattern }));
                if (model === Product) conditions.push({ sizeLabel: pattern },
                    { categoryId: { $in: await Category.distinct('_id', { name: pattern }) } });
                filter.$or = conditions;
            }
            const window = adminWindow(model.modelName, req.query, filter);
            const result = window.page(await model.find(window.where).sort(adminSort).limit(window.limit).lean());
            return { ...result, data: result.data.map(record => editableRecord(model, record)) };
        }),
        get: endpoint(async (req) => {
            const record = await model.findById(parseId(req.params.id)).lean();
            if (!record) throw new AppError('Record not found', 404);
            return { data: editableRecord(model, record) };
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
            const record = await saveWithAssets(data, req.user?._id, async session =>
                session ? (await model.create([data], { session }))[0] : model.create(data));
            return { status: 201, data: editableRecord(model, record) };
        }),
        update: edit(false),
        deactivate: edit(true),
    };
}

async function validateProductCategory(data: Record<string, unknown>, existing?: any) {
    if ((data.fulfillmentType ?? existing?.fulfillmentType) === 'READY_TO_SHIP') {
        if (existing?.variants?.length || (Array.isArray(data.variants) && data.variants.length))
            throw new AppError('Reconcile size stock and remove print sizes before switching fulfillment.',409);
        for (const key of ['formSchema','customSizing','briefType','printSpecificationOptions','designSourcePolicy'])
            data[key]=undefined;
    }
    if (existing?.pricingSlabs?.length && Array.isArray(data.pricingSlabs)) {
        const prior=slabPrice(existing.pricingSlabs[0]);
        if (prior!==slabPrice(data.pricingSlabs[0])) data.priorPricePaise=prior;
    }
    if (data.shippingWeightGrams === null) data.shippingWeightGrams = undefined;
    if (Array.isArray(data.gallery)) data.imageUrl = data.gallery[0];
    else if (typeof data.imageUrl === 'string' && existing?.gallery?.length && data.imageUrl !== existing.imageUrl) {
        const photos = [data.imageUrl, ...existing.gallery.filter((photo: string) => photo !== data.imageUrl)].filter(
            Boolean,
        );
        if (photos.length > 12) throw new AppError('Remove a product photo before adding another cover.', 400);
        data.gallery = photos;
        data.imageUrl = (data.gallery as string[])[0] ?? '';
    }
    const sizing = 'customSizing' in data ? data.customSizing : existing?.customSizing;
    if (sizing && !(Array.isArray(data.variants) ? data.variants : existing?.variants)?.length)
        throw new AppError('Add a size before enabling custom sizing', 400);
    const categoryId = data.categoryId ?? existing?.categoryId;
    if (!categoryId || !(await Category.exists({ _id: categoryId })))
        throw new AppError('A valid product category is required', 400);
    if (existing && ('formSchema' in data || String(categoryId) !== String(existing.categoryId))) {
        const before = await Category.findById(existing.categoryId).lean();
        const after = String(categoryId) === String(existing.categoryId) ? before : await Category.findById(categoryId).lean();
        if (!before || !after) throw new AppError('Refresh product categories before editing', 409);
        const override = 'formSchema' in data ? data.formSchema : existing.formSchema;
        Object.assign(data, productFormRevision(existing, before, after, override));
    }
    if (data.formSchema === null) data.formSchema = undefined;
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
    if (existing && data.isActive === true && await DesignTemplate.exists({
        productId: existing.productId, code: existing.code, version: { $gt: existing.version },
    })) throw new AppError('A newer version exists. Publish a new version instead.', 409);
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
    async (data, existing) => {
        if (data.imageUrl === '') data.imageUrl = undefined;
        if (existing && Array.isArray(data.formSchema) && !sameQuestions(existing.formSchema ?? [], data.formSchema))
            data.formSchemaVersion = (existing.formSchemaVersion ?? 1) + 1;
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
async function checkReplacement(input: Record<string, unknown>, session?: mongoose.ClientSession) {
    const latest = await DesignTemplate.findOne({ productId: String(input.productId), code: String(input.code) })
        .sort({ version: -1 }).session(session ?? null).lean();
    const approved = input.replace as { id: string; expectedVersion: number } | undefined;
    if (input.version !== (latest?.version ?? 0) + 1 ||
        (latest ? !input.isActive || approved?.id !== String(latest._id) ||
            approved.expectedVersion !== (latest.__v ?? 0) : approved != null))
        throw new AppError('Template changed. Refresh and confirm the next version.', 409);
    return latest;
}

async function publishTemplate(input: Record<string, unknown>, owner: mongoose.Types.ObjectId) {
    await validateTemplateRelations(input);
    return saveWithAssets(input, owner, async session => {
        const current = await checkReplacement(input, session);
        if (current) {
            const hidden = await DesignTemplate.updateOne({
                _id: current._id, __v: current.__v ?? { $exists: false },
            }, { $set: { isActive: false }, $inc: { __v: 1 } }, { session });
            if (!hidden.modifiedCount) throw new AppError('Template changed. Review the replacement.', 409);
        }
        const { replace: _confirmation, ...fields } = input;
        const [record] = await DesignTemplate.create([fields], { session });
        return { status: 201, data: editableRecord(DesignTemplate, record) };
    }, true);
}

export const adminDesignTemplateHandlers = {
    ...crudHandlers(DesignTemplate, templateCreateSchema, templateUpdateSchema, validateTemplateRelations),
    create: endpoint(async req => publishTemplate(parseBody(templateCreateSchema, req.body), req.user!._id)),
};
export const adminCouponHandlers = crudHandlers(
    Coupon,
    couponCreateSchema,
    couponUpdateSchema,
    async (patch, existing) => {
        if (!existing) return;
        if (patch.discountType === 'fixed') patch.maximumDiscountPaise = undefined;
        if (typeof patch.maxRedemptions === 'number' && patch.maxRedemptions < existing.redemptionCount)
            throw new AppError('Total uses cannot be lower than uses already recorded', 400);
        if ((patch.validUntil ?? existing.validUntil) <= (patch.validFrom ?? existing.validFrom))
            throw new AppError('Expiry must be after the start date', 400);
    },
    couponInputToModel,
);

export const uploadDesignTemplateAsset = endpoint(async (req) => {
    if (!req.file) throw new AppError('Choose a PDF, PNG, or JPG template file', 400);
    let input: Record<string, unknown> | undefined;
    if (req.body.details) {
        let details;
        try { details = JSON.parse(req.body.details); }
        catch { throw new AppError('Invalid template details', 400); }
        input = parseBody(templateCreateSchema, { ...details, storageKey: 'pending', mimeType: req.file.mimetype });
        await validateTemplateRelations(input);
        await checkReplacement(input);
    }
    const asset = await uploadPrivateArtwork(req.file, req.user!._id);
    const data = {
        storageKey: asset.publicId,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        originalName: req.file.originalname,
    };
    if (!input) return { status: 201, data };
    try {
        return await publishTemplate({ ...input, storageKey: data.storageKey }, req.user!._id);
    } catch (error) {
        await cleanupPrivateArtworkAssets([asset]);
        throw error;
    }
});

export const listAdminInventory: RequestHandler = endpoint(async req => {
    const productId = req.query.productId ? parseId(req.query.productId) : undefined;
    const pattern = searchPattern(req.query.q);
    if (req.query.history === '1') {
        const window = adminWindow('adjustments', req.query, {
            ...(productId && { inventoryItemId: { $in: await InventoryItem.distinct('_id', { productId }) } }),
            ...(pattern && { reason: pattern }),
        });
        return window.page(await InventoryAdjustment.find(window.where).sort(adminSort).limit(window.limit)
            .populate({ path: 'inventoryItemId', populate: { path: 'productId', select: 'name' } }).lean());
    }
    const window = adminWindow('inventory', req.query, {
        ...(productId && { productId }), ...(pattern && { variantKey: pattern }),
    });
    return window.page(await InventoryItem.find(window.where).sort(adminSort).limit(window.limit)
        .populate('productId', 'name slug isActive').lean());
});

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

            // Serialize first counts with size edits. A stock-only write must not expire a price quote.
            const product = await Product.findOneAndUpdate({ _id: input.productId }, { $inc: { stockRevision: 1 } },
                { session, timestamps: false, returnDocument: 'after' }).select('_id variants');
            if (!product) throw new AppError('Inventory product not found', 404);
            const exists = await InventoryItem.exists({ productId: product._id, variantKey: input.variantKey }).session(session);
            checkAdjustment(product.variants, !!exists, input);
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
        if (error instanceof Error && error.name === 'ZodError') return next(new AppError('Invalid inventory adjustment', 400));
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
    data: editableRecord(SiteSettings, await getSiteSettingsSingleton()),
}));

export const uploadCatalogImage: RequestHandler = endpoint(async (req) => {
    if (!req.file) throw new AppError('Choose a photo', 400);
    await validateContent(req.file, true);
    const staged = await stageAsset(req.user!._id, 'upload', 'image');
    const { imageUrl, publicId } = await new Promise<{imageUrl: string; publicId: string}>((resolve, reject) => {
        const stream = privateCloudinary.uploader.upload_stream(
            { folder: staged.folder, public_id: staged.name, overwrite: false, resource_type: 'image', type: 'upload' },
            (err, result) =>
                err || !result?.secure_url
                    ? reject(new AppError('Image upload failed', 502))
                    : resolve({ imageUrl: result.secure_url, publicId: result.public_id }),
        );
        stream.once('error', reject);
        uploadSource(req.file!).once('error', reject).pipe(stream);
    });
    await finishAsset(staged.id, publicId, imageUrl);
    return { status: 201, data: { imageUrl } };
});

export const updateAdminSiteSettings: RequestHandler = endpoint(async (req) => {
    const data = parseBody(settingsUpdateSchema, req.body);
    const settings = await getSiteSettingsSingleton();
    if (data.expectedVersion !== (settings.__v ?? 0)) throw new EditConflict(settings.__v ?? 0);
    settings.$where = { __v: settings.__v ?? { $exists: false } };
    delete data.expectedVersion;
    const banner = data.offerBanner as Record<string, unknown> | undefined;
    delete data.offerBanner;
    if (data.maximumDeliveryChargePaise === null) {
        delete data.maximumDeliveryChargePaise;
        settings.maximumDeliveryChargePaise = undefined;
    }
    if (data.ownerName !== undefined && data.ownerName !== settings.ownerName && data.ownerIsFounder !== true)
        settings.ownerIsFounder = false;
    Object.assign(settings, data);
    if (settings.ownerIsFounder && !settings.ownerName?.trim())
        throw new AppError('Confirm the founder only after entering the owner name.', 400);
    if (banner) Object.assign(settings.offerBanner, banner);
    if (settings.maximumDeliveryChargePaise != null &&
        settings.maximumDeliveryChargePaise < settings.minimumDeliveryChargePaise)
        throw new AppError('Maximum delivery charge must be at least the minimum', 400);
    try {
        await saveWithAssets(data, req.user?._id, session => settings.save({ session }));
    } catch (error) {
        if (!(error instanceof mongoose.Error.VersionError)) throw error;
        const latest = await SiteSettings.findById(settings._id).select('__v').lean();
        throw new EditConflict(latest?.__v ?? 0);
    }
    return { data: editableRecord(SiteSettings, settings) };
});

export const adminSiteSettingsKey = SITE_SETTINGS_KEY;
