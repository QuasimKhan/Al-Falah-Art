import { MemoryCache, type CacheAdapter } from '../services/catalogCache';
import { catalogPath, productPath } from '../../../shared/returnPath.mjs';
import type { CatalogCategory, CatalogProduct } from '../../../shared/print';
import { customFormSchema, effectiveVersion } from '../services/customFormSchema';
import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Category, { ICategory, briefTypeFor } from '../models/Category';
import DesignSample, { IDesignSample } from '../models/DesignSample';
import Product, { IProduct } from '../models/Product';
import DesignTemplate from '../models/DesignTemplate';
import InventoryItem from '../models/InventoryItem';
import Coupon from '../models/Coupon';
import SiteSettings, { ISiteSettings } from '../models/SiteSettings';
import { serverEnvironment } from '../config/env';
import { AppError } from '../utils/AppError';
import {
    buildProductCursorFilter,
    buildPublicProductFilter,
    decodeProductCursor,
    encodeProductCursor,
    createCatalogMetadata,
    productSortOrder,
    toPublicPricingSlabs,
    type ProductSort,
} from '../services/catalogReadContract';

const canonicalUrl = (path: string) => new URL(path, serverEnvironment.CLIENT_URL).toString();

export function categoryData(category: ICategory): CatalogCategory {
    const title = category.seoTitle || category.localizedName?.en || category.name;
    const description = category.seoDescription || category.localizedDescription?.en || category.description || '';
    return {
        id: category._id.toString(),
        slug: category.slug,
        name: category.name,
        imageUrl: category.imageUrl || undefined,
        briefType: briefTypeFor(category), printFamily: category.printFamily,
        designSourcePolicy: category.designSourcePolicy,
        description: category.description || '',
        localizedName: category.localizedName,
        localizedDescription: category.localizedDescription,
        formSchemaVersion: category.formSchemaVersion ?? 1,
        formSchema: customFormSchema.parse(category.formSchema ?? []),
        metadata: createCatalogMetadata(title, description, canonicalUrl(catalogPath(category.slug))),
    };
}

import {Review,visible,publicFields} from '../models/Review';
export function productData(product: IProduct, category: ICategory): CatalogProduct {
    const title = product.seoTitle || product.localizedName?.en || product.name;
    const description = product.seoDescription || product.localizedDescription?.en || product.description || '';
    const slug = product.slug || product._id.toString();
    return {
        ratingCount:product.ratingCount??0,ratingAvg:product.ratingAvg??0,ratingDistribution:product.ratingDistribution,
        fulfillmentType:product.fulfillmentType??'PRINT_CUSTOM',sku:product.sku,
        requiresArtwork: false, // Printing allows studio work or a template without a customer upload.
        requiresProofApproval:product.fulfillmentType!=='READY_TO_SHIP',
        compareAtPaise:product.compareAtPaise,offerLabel:product.offerLabel,
        id: product._id.toString(),
        slug,
        name: product.name,
        description: product.description || '',
        gallery: product.gallery, estimatedDays: product.estimatedDays, printVariants: product.variants?.map(row => ({ ...row, tiers: toPublicPricingSlabs(row.tiers) })),
        customSizing: product.customSizing,
        sizeLabel: product.sizeLabel || '',
        imageUrl: product.imageUrl,
        localizedName: product.localizedName,
        localizedDescription: product.localizedDescription,
        shippingWeightGrams: product.shippingWeightGrams,
        designSourcePolicy: product.designSourcePolicy || category.designSourcePolicy,
        printSpecificationOptions: product.printSpecificationOptions,
        category: {
            id: category._id.toString(),
            slug: category.slug,
            name: category.name,
            localizedName: category.localizedName,
            briefType: product.briefType ?? briefTypeFor(category), printFamily: category.printFamily,
            designSourcePolicy: category.designSourcePolicy,
            formSchemaVersion: effectiveVersion(product, category),
            formSchema: customFormSchema.parse(product.formSchema ?? category.formSchema ?? []),
        },
        pricingSlabs: toPublicPricingSlabs(product.pricingSlabs),
        metadata: createCatalogMetadata(title, description, canonicalUrl(productPath(slug))),
    };
}

function sampleData(sample: IDesignSample, product?: IProduct, category?: ICategory) {
    const slug = sample.slug || sample._id.toString();
    return {
        id: sample._id.toString(),
        slug,
        title: sample.title,
        imageUrl: sample.imageUrl,
        description: sample.description || '',
        tags: sample.tags,
        product: product ? { id: product._id.toString(), slug: product.slug, name: product.name } : undefined,
        category: category ? { id: category._id.toString(), slug: category.slug, name: category.name } : undefined,
        metadata: createCatalogMetadata(sample.title, sample.description || '', canonicalUrl(product ? productPath(product.slug || product._id.toString()) : catalogPath(category?.slug))),
    };
}

function activeBanner(
    settings: Pick<ICatalogSiteSettings, 'offerBanner'> | null,
    now: Date,
) {
    const banner = settings?.offerBanner;
    if (!banner?.isEnabled) return undefined;
    if (banner.startsAt && banner.startsAt > now) return undefined;
    if (banner.endsAt && banner.endsAt < now) return undefined;
    return {
        text: banner.text || '',
        startsAt: banner.startsAt,
        endsAt: banner.endsAt,
        couponCode: banner.couponCode,
    };
}

type ICatalogSiteSettings = Pick<ISiteSettings, 'offerBanner' | 'heroTitle' | 'heroSummary'>;

const navigation: CacheAdapter|undefined = serverEnvironment.CACHE_STORE==='memory' && serverEnvironment.NODE_ENV==='production' ? new MemoryCache():undefined;
export const getCategories = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const cached = await navigation?.get('categories');
        if (cached) return res.type('json').send(cached);
        const categories = await Category.find({ isActive: true }).sort({ name: 1 }).limit(500).lean();
        const payload = { success: true, data: (categories as unknown as ICategory[]).map(categoryData) };
        if (navigation) await navigation.set('categories', JSON.stringify(payload), 10000);
        res.status(200).json(payload);
    } catch (error) {
        next(error);
    }
};

async function productStock(productIds: mongoose.Types.ObjectId[]) {
    const stock = new Map<string, { key: string; available: number }[]>();
    const items = await InventoryItem.find({ productId: { $in: productIds } })
        .select('productId variantKey onHandQuantity reservedQuantity').sort({ variantKey: 1 }).lean();
    for (const item of items) {
        const id = String(item.productId);
        const rows = stock.get(id) ?? [];
        rows.push({ key: item.variantKey, available: Math.max(0, item.onHandQuantity - item.reservedQuantity) });
        stock.set(id, rows);
    }
    return stock;
}

export const getProducts = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const activeCategories = await Category.find({ isActive: true }).sort({ name: 1 }).limit(500).lean();
        const categories = activeCategories as unknown as ICategory[];
        const requestedSlug = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : undefined;
        const selectedCategory = requestedSlug ? categories.find((category) => category.slug === requestedSlug) : undefined;
        if (requestedSlug && !selectedCategory) {
            return res.status(200).json({ success: true, data: [], pagination: { nextCursor: null, hasMore: false } });
        }

        const filter = buildPublicProductFilter(
            categories.map((category) => category._id),
            selectedCategory?._id,
        );
        const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'name_asc';
        if (!['name_asc', 'name_desc', 'newest'].includes(rawSort)) {
            throw new AppError('Unsupported catalog sort order', 400);
        }
        const sort = rawSort as ProductSort;
        const rawLimit = req.query.limit === undefined ? 24 : Number(req.query.limit);
        if (!Number.isSafeInteger(rawLimit) || rawLimit < 1 || rawLimit > 50) {
            throw new AppError('Catalog page size must be between 1 and 50', 400);
        }
        const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
        if (search.length > 120) throw new AppError('Catalog search is too long', 400);
        const cursorValue = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
        const cursor = cursorValue ? decodeProductCursor(cursorValue, sort) : undefined;
        if (cursorValue && !cursor) throw new AppError('Catalog cursor is invalid; refresh the results', 400);
        const conditions: Record<string, unknown>[] = [filter];
        if (search) {
            conditions.push({ $text: { $search: search } });
        }
        if (cursor) conditions.push(buildProductCursorFilter(sort, cursor));
        const products = await Product.find(conditions.length === 1 ? filter : { $and: conditions })
            .sort(productSortOrder(sort))
            .limit(rawLimit + 1)
            .lean();
        const hasMore = products.length > rawLimit;
        const pageProducts = hasMore ? products.slice(0, rawLimit) : products;
        const categoryById = new Map(categories.map((category) => [category._id.toString(), category]));
        const stock = await productStock(pageProducts.map(p => p._id));
        const data = (pageProducts as unknown as IProduct[]).flatMap((product) => {
            const category = categoryById.get(product.categoryId.toString());
            return category ? [{ ...productData(product, category), variants: stock.get(String(product._id)) ?? [] }] : [];
        });
        const lastProduct = pageProducts[pageProducts.length - 1];
        const nextCursor = hasMore && lastProduct
            ? encodeProductCursor({
                sort,
                key: sort === 'newest' ? lastProduct.createdAt.toISOString() : lastProduct.name,
                id: lastProduct._id.toString(),
            })
            : null;
        res.status(200).json({ success: true, data, pagination: { nextCursor, hasMore, limit: rawLimit } });
    } catch (error) {
        next(error);
    }
};

// Exact catalog identifiers always take precedence, including deactivated products.
async function publicProduct(key: string) {
    const exact = await Product.findOne({ slug: key }).lean();
    if (exact) return exact.isActive ? exact : null;
    if (mongoose.isObjectIdOrHexString(key)) return Product.findOne({ _id: key, isActive: true }).lean();
    return Product.findOne({ slugAliases: key, isActive: true }).lean();
}

export const getRecentProducts = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const ids = [...new Set(String(req.query.ids ?? '').slice(0, 512).toLowerCase().split(',').filter(id => mongoose.isObjectIdOrHexString(id)))].slice(0, 4);
        const products = await Product.find({ _id: { $in: ids }, isActive: true }).lean();
        const categories = await Category.find({ _id: { $in: products.map(p => p.categoryId) }, isActive: true }).lean();
        const stock = await productStock(products.map(p => p._id));
        const data = ids.flatMap(id => {
            const product = products.find(p => String(p._id) === id);
            const category = categories.find(c => String(c._id) === String(product?.categoryId));
            return product && category ? [{ ...productData(product as unknown as IProduct, category as unknown as ICategory), variants: stock.get(id) ?? [] }] : [];
        });
        res.json({ success: true, data });
    } catch (error) { next(error) }
};

export const getProductBySlug = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const product = await publicProduct(String(req.params.slug));
        if (!product) return next(new AppError('Product not found', 404));

        const category = await Category.findOne({ _id: product.categoryId, isActive: true }).lean();
        if (!category) return next(new AppError('Product not found', 404));

        res.status(200).json({
            success: true,
            data: {
                ...productData(product as unknown as IProduct, category as unknown as ICategory),
                reviews:product.ratingCount ? await Review.find({productId:product._id,...visible}).select(publicFields).sort({createdAt:-1}).limit(3).lean():[],
                variants: (await productStock([product._id])).get(String(product._id)) ?? [],
            },
        });
    } catch (error) {
        next(error);
    }
};

export const getProductTemplates = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const product = await publicProduct(String(req.params.slug));
        if (!product) throw new AppError('Product not found', 404);
        const category = await Category.findOne({ _id: product.categoryId, isActive: true }).select('_id').lean();
        if (!category) throw new AppError('Product not found', 404);
        const templates = await DesignTemplate.find({
            productId: product._id,
            categoryId: category._id,
            isActive: true,
        })
            .select('_id title code version previewUrl personalizationFields')
            .sort({ createdAt: -1, _id: -1 })
            .lean();
        res.status(200).json({
            success: true,
            data: templates.map((template) => ({
                id: template._id.toString(),
                title: template.title,
                code: template.code,
                version: template.version,
                previewUrl: template.previewUrl,
                personalizationFields: template.personalizationFields,
            })),
        });
    } catch (error) {
        next(error);
    }
};

export const getSamples = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const activeCategories = await Category.find({ isActive: true }).limit(500).lean();
        const categories = activeCategories as unknown as ICategory[];
        const activeCategoryIds = categories.map((category) => category._id);
        const visibility = buildPublicProductFilter(activeCategoryIds);
        const {product, category, sample} = req.query;
        const byKey = (key: string) => mongoose.isObjectIdOrHexString(key)
            ? { _id: new mongoose.Types.ObjectId(key) } : { slug: key.toLowerCase() };
        const chosen = typeof product === 'string' ? await Product.findOne({ ...visibility, ...byKey(product) })
            .select('categoryId').lean() : null;
        const group = categories.find(c => c.slug === category);
        if ((product && !chosen) || (!product && category && !group))
            return res.json({ success: true, data: [] });
        const samples = await DesignSample.aggregate<IDesignSample>([
            { $match: { isActive:true, ...(typeof sample === 'string' && { $or:[
                {slug:sample.toLowerCase()}, {...byKey(sample), ...(mongoose.isObjectIdOrHexString(sample) && {slug:{$in:[null,'']}})}
            ] }) } },
            { $sort: { createdAt:-1,_id:-1 } },
            { $lookup: { from:Product.collection.name, localField:'productId', foreignField:'_id',
                pipeline:[{$match:visibility},{$project:{categoryId:1,name:1,slug:1}}], as:'linked' } },
            { $set: { effective: { $ifNull:['$categoryId',{$first:'$linked.categoryId'}] } } },
            { $match: { effective: chosen?.categoryId ?? group?._id ?? {$in:activeCategoryIds},
                $or:[{productId:null},{'linked.0':{$exists:true}}] } },
            { $limit:100 }
        ]);
        const activeProducts = samples.flatMap(row => (row as IDesignSample & {linked:IProduct[]}).linked);
        const productById = new Map(activeProducts.map((product) => [product._id.toString(), product]));
        const categoryById = new Map(categories.map((category) => [category._id.toString(), category]));
        const visibleSamples = (samples as unknown as IDesignSample[]).filter((sample) => {
            const product = sample.productId ? productById.get(sample.productId.toString()) : undefined;
            if (sample.productId && !product) return false;
            if (product && sample.categoryId && product.categoryId.toString() !== sample.categoryId.toString()) return false;
            const categoryId = sample.categoryId || product?.categoryId;
            return Boolean(categoryId && categoryById.has(categoryId.toString()));
        });
        const data = visibleSamples.map((sample) => {
            const product = sample.productId ? productById.get(sample.productId.toString()) : undefined;
            const categoryId = sample.categoryId || product?.categoryId;
            const category = categoryId ? categoryById.get(categoryId.toString()) : undefined;
            return sampleData(sample, product, category);
        });

        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const getOffers = async (_req: Request, res: Response, next: NextFunction) => {
    try {
        const now = new Date();
        const [coupons, settings] = await Promise.all([
            Coupon.find({ isActive: true, validFrom: { $lte: now }, validUntil: { $gt: now } })
                .select('code discountType discountValue minimumSubtotalPaise maximumDiscountPaise maxRedemptions redemptionCount validFrom validUntil')
                .sort({ validUntil: 1 }).lean(),
            SiteSettings.findOne({ key: 'global' }).lean(),
        ]);

        const couponPromotions = coupons
            .filter((coupon) => coupon.maxRedemptions === undefined || coupon.redemptionCount < coupon.maxRedemptions)
            .map((coupon) => ({
                code: coupon.code,
                discountType: coupon.discountType,
                discountPercent: coupon.discountType === 'percentage' ? coupon.discountValue : undefined,
                discountPaise: coupon.discountType === 'fixed' ? coupon.discountValue : undefined,
                maximumDiscountPaise: coupon.maximumDiscountPaise,
                minimumSubtotalPaise: coupon.minimumSubtotalPaise,
                validFrom: coupon.validFrom,
                validUntil: coupon.validUntil,
            }));
        const banner = activeBanner(settings, now);
        const site = settings;
        const title = site?.heroTitle || 'Offers and promotions';
        const description = site?.heroSummary || 'Current printing offers from Al-Falah Art.';

        res.status(200).json({
            success: true,
            data: {
                hero: { title: site?.heroTitle, summary: site?.heroSummary, imageUrl: site?.heroImageUrl || undefined },
                banner: banner?.couponCode && !couponPromotions.some(c => c.code === banner.couponCode) ? undefined : banner,
                offers: couponPromotions,
                shop: {
                    name: site?.shopName,
                    email: site?.shopEmail || undefined,
                    logoUrl: site?.shopLogoUrl || undefined,
                    tagline: site?.tagline || undefined,
                    editorName: site?.editorName || undefined,
                    shopHours: site?.shopHours || undefined,
                    aboutText: site?.aboutText || undefined,
                    grievanceOfficer: site?.grievanceOfficer || undefined,
                    grievanceEmail: site?.grievanceEmail || undefined,
                    privacyPolicy: site?.privacyPolicy || undefined,
                    termsPolicy: site?.termsPolicy || undefined,
                    shippingPolicy: site?.shippingPolicy || undefined,
                    refundPolicy: site?.refundPolicy || undefined,
                    phone: site?.shopPhone,
                    address: site?.shopAddress,
                    ownerName: site?.ownerName || undefined,
                    ownerIsFounder: Boolean(site?.ownerName && site.ownerIsFounder),
                    ownerExperienceYears: site?.ownerExperienceYears ?? undefined,
                    managerName: site?.managerName || undefined,
                    managerPhotoUrl: site?.managerPhotoUrl || undefined,
                },
                metadata: createCatalogMetadata(title, description, canonicalUrl('/catalog')),
            },
        });
    } catch (error) {
        next(error);
    }
};
