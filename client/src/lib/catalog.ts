import type { CatalogPage } from "../../../shared/print";
import { apiClient } from "./axios";

export type { CatalogCategory, CatalogProduct, PricingSlab, CatalogFormField, CatalogMetadata } from "../../../shared/print";
import type { CatalogCategory, CatalogProduct, CatalogMetadata } from "../../../shared/print";

export interface DesignSample {
    id: string;
    slug: string;
    title: string;
    imageUrl: string;
    description?: string;
    tags: string[];
    product?: Pick<CatalogProduct, "id" | "slug" | "name">;
    category?: Pick<CatalogCategory, "id" | "slug" | "name">;
}

export interface StorefrontContent {
    hero?: { imageUrl?: string; title?: string; summary?: string };
    banner?: { text: string; startsAt?: string; endsAt?: string; couponCode?: string };
    offers: Array<{
        code: string;
        discountType: "percentage" | "fixed";
        discountPercent?: number;
        discountPaise?: number;
        maximumDiscountPaise?: number;
        minimumSubtotalPaise?: number;
        validUntil: string;
    }>;
    shop?: {
        name?: string;
        phone?: string;
        address?: string;
        ownerName?: string;
        ownerIsFounder?: boolean;
        ownerExperienceYears?: number;
        email?: string;
        tagline?: string;
        logoUrl?: string;
        editorName?: string;
        shopHours?: string;
        aboutText?: string;
        grievanceOfficer?: string;
        grievanceEmail?: string;
        privacyPolicy?: string;
        termsPolicy?: string;
        shippingPolicy?: string;
        refundPolicy?: string;
        managerName?: string;
        managerPhotoUrl?: string;
    };
    metadata?: CatalogMetadata;
}

interface ApiEnvelope<T> {
    data: T;
    pagination?: { nextCursor: string | null; hasMore: boolean; limit: number };
}

export type CatalogProductPage = CatalogPage<CatalogProduct>;

export async function getRecentProducts(ids: string[]) {
    const response = await apiClient.get<ApiEnvelope<CatalogProduct[]>>("/v1/catalog/recent", {
        params: { ids: ids.join(",") },
    });
    return response.data.data;
}

export async function getCategories() {
    const response = await apiClient.get<ApiEnvelope<CatalogCategory[]>>("/v1/catalog/categories");
    return response.data.data;
}

export async function getProducts(category?: string) {
    const response = await apiClient.get<ApiEnvelope<CatalogProduct[]>>("/v1/catalog/products", {
        params: category ? { category } : undefined,
    });
    return response.data.data;
}

export async function getProductPage(input: {
    category?: string;
    search?: string;
    sort?: "name_asc" | "name_desc" | "newest";
    cursor?: string;
    limit?: number;
}, signal?: AbortSignal): Promise<CatalogProductPage> {
    const response = await apiClient.get<ApiEnvelope<CatalogProduct[]>>("/v1/catalog/products", {
        signal,
        params: {
            ...input,
            ...(input.sort === "name_asc" ? { sort: undefined } : {}),
        },
    });
    return {
        items: response.data.data,
        nextCursor: response.data.pagination?.nextCursor ?? null,
        hasMore: response.data.pagination?.hasMore ?? false,
    };
}

export async function getProduct(slug: string) {
    const response = await apiClient.get<ApiEnvelope<CatalogProduct>>(
        `/v1/catalog/products/${encodeURIComponent(slug)}`,
    );
    return response.data.data;
}

export async function getSamples(category?: string, sample?: string) {
    const response = await apiClient.get<ApiEnvelope<DesignSample[]>>("/v1/catalog/samples", {
        params: { category, sample },
    });
    return response.data.data;
}

export async function getStorefrontContent() {
    const response = await apiClient.get<ApiEnvelope<StorefrontContent>>("/v1/catalog/offers");
    return response.data.data;
}

export function formatRupees(paise: number) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
    }).format(paise / 100);
}
