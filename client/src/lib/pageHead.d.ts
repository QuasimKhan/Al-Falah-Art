import type { StorefrontContent, CatalogCategory, CatalogProduct } from "./catalog";
import type { Locale } from "./studio";

export interface PageDetails {
    path: string;
    page?: { title: string; description: string };
    product?: CatalogProduct;
    category?: CatalogCategory;
}
export interface Head {
    title: string;
    description: string;
    noindex?: boolean;
    canonicalUrl?: string;
    social?: Record<string, string>;
    schema?: object;
}
export function pageHead(details: PageDetails & {
    origin: string; locale: Locale; storefront?: StorefrontContent; catalogTitle: string;
}): Head;
export const developerHead: Head;
export function privateHead(path: string, title?: string): Head;
