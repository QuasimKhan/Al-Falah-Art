export declare const SITE_VERSION: "v1.0.0";

export interface SelectableSample {
    id: string;
    product?: { id: string };
    category?: { slug: string };
}

export declare function productOrderHref(productId: string, designId?: string): string;
export declare function sampleSelectionHref(sample: SelectableSample): string;
export declare function availabilityAction(isActive: boolean): { label: "Hide" | "Show"; nextValue: boolean };
export declare function collectionState<T>(items: T[] | undefined, isLoading: boolean, isError: boolean): "loading" | "error" | "items" | "empty";
export declare function offerSummary(offer: { code: string; discountType: "percentage" | "fixed"; discountPercent?: number; discountPaise?: number }): string;

import type { CatalogProduct, PricingSlab } from "./catalog";
export declare function hasStock(product: CatalogProduct, key: string, quantity: number): boolean;
export declare function startingPrint(product: CatalogProduct): {
    tier: PricingSlab;
    stockKey: string;
    variantId?: string;
} | undefined;
export function distinctProducts(pages: { items: CatalogProduct[] }[]): CatalogProduct[];
