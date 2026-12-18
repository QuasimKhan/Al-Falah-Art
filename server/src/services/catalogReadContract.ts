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
    key: string;
    id: string;
}

export function encodeProductCursor(cursor: ProductCursor): string {
    return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeProductCursor(value: string): ProductCursor | null {
    try {
        const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Record<string, unknown>;
        if (typeof parsed.key !== 'string' || typeof parsed.id !== 'string' || !/^[a-f\d]{24}$/i.test(parsed.id)) return null;
        if (parsed.key.length === 0 || parsed.key.length > 200) return null;
        return { key: parsed.key, id: parsed.id };
    } catch {
        return null;
    }
}

export function buildProductCursorFilter(sort: ProductSort, cursor: ProductCursor): Record<string, unknown> {
    const comparison = sort === 'name_asc' ? '$gt' : '$lt';
    const field = sort === 'newest' ? 'createdAt' : 'name';
    const key = sort === 'newest' ? new Date(cursor.key) : cursor.key;
    if (sort === 'newest' && key instanceof Date && Number.isNaN(key.getTime())) return { _id: null };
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
        const unitPricePaise = slab.unitPricePaise ?? (
            slab.pricePerUnit === undefined ? 0 : Math.round((slab.pricePerUnit + Number.EPSILON) * 100)
        );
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

