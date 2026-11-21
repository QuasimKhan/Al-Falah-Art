import type { NextFunction, Request, RequestHandler, Response } from 'express';
import mongoose from 'mongoose';
import Category from '../models/Category';
import Coupon from '../models/Coupon';
import DesignSample from '../models/DesignSample';
import Product from '../models/Product';
import SiteSettings, { getSiteSettingsSingleton, SITE_SETTINGS_KEY } from '../models/SiteSettings';
import { AppError } from '../utils/AppError';
import { privateCloudinary } from '../config/cloudinary';
import {
    categoryCreateSchema,
    categoryUpdateSchema,
    couponCreateSchema,
    couponInputToModel,
    couponUpdateSchema,
    productCreateSchema,
    productUpdateSchema,
    sampleCreateSchema,
    sampleUpdateSchema,
    settingsUpdateSchema,
} from '../services/catalogAdminContract';
import type { z } from 'zod';

type AnyModel = mongoose.Model<any>;
type BodySchema = z.ZodTypeAny;

function parseBody(schema: BodySchema, body: unknown): Record<string, unknown> {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
        const details = parsed.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; ');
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

function crudHandlers(model: AnyModel, createSchema: BodySchema, updateSchema: BodySchema, beforeSave?: (data: Record<string, unknown>, existing?: any) => Promise<void>, transform = (data: Record<string, unknown>) => data) {
    return {
        list: endpoint(async () => ({ data: await model.find({}).sort({ updatedAt: -1 }).lean() })),
        get: endpoint(async (req) => {
            const record = await model.findById(parseId(req.params.id)).lean();
            if (!record) throw new AppError('Record not found', 404);
            return { data: model === Coupon ? couponForClient(record) : record };
        }),
        create: endpoint(async (req) => {
            const data = transform(parseBody(createSchema, req.body));
            await beforeSave?.(data);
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
    const categoryId = data.categoryId ?? existing?.categoryId;
    if (!categoryId || !await Category.exists({ _id: categoryId })) throw new AppError('A valid product category is required', 400);
}

async function validateSampleRelations(data: Record<string, unknown>, existing?: any) {
    const productId = data.productId ?? existing?.productId;
    const categoryId = data.categoryId ?? existing?.categoryId;
    if (!productId && !categoryId) throw new AppError('A sample must belong to a product or category', 400);
    const product = productId ? await Product.findById(productId).select('categoryId').lean() : null;
    if (productId && !product) throw new AppError('Sample product not found', 400);
    if (categoryId && !await Category.exists({ _id: categoryId })) throw new AppError('Sample category not found', 400);
    if (product && categoryId && product.categoryId.toString() !== String(categoryId)) {
        throw new AppError('Sample category must match the product category', 400);
    }
}

export const adminCategoryHandlers = crudHandlers(Category, categoryCreateSchema, categoryUpdateSchema);
export const adminProductHandlers = crudHandlers(Product, productCreateSchema, productUpdateSchema, validateProductCategory);
export const adminSampleHandlers = crudHandlers(DesignSample, sampleCreateSchema, sampleUpdateSchema, validateSampleRelations);
export const adminCouponHandlers = crudHandlers(Coupon, couponCreateSchema, couponUpdateSchema, undefined, couponInputToModel);

export const getAdminSiteSettings: RequestHandler = endpoint(async () => ({
    data: await getSiteSettingsSingleton(),
}));

export const uploadCatalogImage: RequestHandler = (req, res, next) => {
    const file = req.file as (Express.Multer.File & { filename?: string }) | undefined;
    if (!file) return next(new AppError('Choose a PNG or JPG catalog image', 400));
    if (!file.path?.startsWith('https://')) {
        if (file.filename) void privateCloudinary.uploader.destroy(file.filename, { resource_type: 'image', type: 'upload' }).catch(() => undefined);
        return next(new AppError('Catalog image storage did not return a secure URL', 502));
    }
    res.status(201).json({ success: true, data: { imageUrl: file.path } });
};

export const updateAdminSiteSettings: RequestHandler = endpoint(async (req) => {
    const data = parseBody(settingsUpdateSchema, req.body);
    const settings = await getSiteSettingsSingleton();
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
