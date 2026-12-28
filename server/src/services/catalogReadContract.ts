import { AppError } from '../utils/AppError';
import { slabPrice } from './money';
import mongoose from 'mongoose';

export interface CatalogPricingSlabInput {
    minQty: number;
    maxQty?: number | null;
    unitPricePaise?: number;
    pricePerUnit?: number;
}

export interface PublicPricingSlab {
    minQty: number;
    maxQty: number | null;
    unitPricePaise: number;
}

export type ProductSort = 'name_asc' | 'name_desc' | 'newest';
export interface ProductCursor {
    sort?: ProductSort;
    key: string;
    id: string;
}

export function encodeProductCursor(cursor: ProductCursor): string {
    return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

function validKey(sort: ProductSort, key: string) {
    if (sort !== 'newest') return key.length > 0 && key.length <= 200;
    const date = new Date(key);
    return Number.isFinite(date.getTime()) && date.toISOString() === key;
}

export function decodeProductCursor(value: string, expected?: ProductSort): ProductCursor | null {
    try {
        const buffer = Buffer.from(value, 'base64url');
        if (value.length > 2048 || buffer.toString('base64url') !== value) return null;
        const parsed = JSON.parse(buffer.toString('utf8')) as Record<string, unknown>;
        if (Object.keys(parsed).some(key => !['sort', 'key', 'id'].includes(key))) return null;
        const sort = parsed.sort;
        if (sort !== undefined && sort !== 'newest' && sort !== 'name_asc' && sort !== 'name_desc') return null;
        if (typeof parsed.key !== 'string' || typeof parsed.id !== 'string' || !/^[a-f\d]{24}$/i.test(parsed.id)) return null;
        if (expected && (sort ?? 'name_asc') !== expected) return null;
        if (!validKey(sort ?? 'name_asc', parsed.key)) return null;
        return { key: parsed.key, id: parsed.id, ...(sort && { sort }) };
    } catch {
        return null;
    }
}

export function buildProductCursorFilter(sort: ProductSort, cursor: ProductCursor): Record<string, unknown> {
    const comparison = sort === 'name_asc' ? '$gt' : '$lt';
    const field = sort === 'newest' ? 'createdAt' : 'name';
    const key = sort === 'newest' ? new Date(cursor.key) : cursor.key;
    if ((cursor.sort ?? 'name_asc') !== sort || !validKey(sort, cursor.key))
        throw new AppError('Catalog cursor is invalid. Refresh results.', 400);
    return {
        $or: [
            { [field]: { [comparison]: key } },
            { [field]: key, _id: { [comparison]: cursor.id } },
        ],
    };
}

export function productSortOrder(sort: ProductSort): Record<string, 1 | -1> {
    if (sort === 'name_desc') return { name: -1, _id: -1 };
    if (sort === 'newest') return { createdAt: -1, _id: -1 };
    return { name: 1, _id: 1 };
}

export function buildPublicProductFilter(
    activeCategoryIds: readonly mongoose.Types.ObjectId[],
    requestedCategoryId?: mongoose.Types.ObjectId,
): { isActive: true; categoryId: { $in: mongoose.Types.ObjectId[] } | mongoose.Types.ObjectId } {
    const categoryFilter = requestedCategoryId === undefined
        ? { $in: [...activeCategoryIds] }
        : requestedCategoryId;
    return { isActive: true, categoryId: categoryFilter };
}

export function toPublicPricingSlabs(slabs: readonly CatalogPricingSlabInput[]): PublicPricingSlab[] {
    return slabs.map((slab) => {
        const unitPricePaise = slabPrice(slab);
        return {
            minQty: slab.minQty,
            maxQty: slab.maxQty ?? null,
            unitPricePaise,
        };
    });
}

export function createCatalogMetadata(
    title: string,
    description: string,
    canonicalUrl: string,
) {
    return { title, description, canonicalUrl };
}

