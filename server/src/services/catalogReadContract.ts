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

