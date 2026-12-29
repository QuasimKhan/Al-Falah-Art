import { permanentFailure } from "./refresh";
import { retryRead } from "./requestPolicy";
import type { CatalogCategory, CatalogProduct, CatalogPage } from "../../../shared/print";
import { QueryClient } from "@tanstack/react-query";

export interface AppInitialData {
    product?: { slug: string; value: CatalogProduct | null };
    categories?: CatalogCategory[];
    featured?: CatalogProduct[];
    products?: { key?: string; search?: string; sort?: string; value: CatalogPage<CatalogProduct> };
    storefront?: unknown;
}

export function createAppQueryClient(initial?: AppInitialData) {
    const client = new QueryClient({
        defaultOptions: {
            // Let the request guard reject disconnected writes right away. A paused
            // mutation would otherwise retain the dialog and replay on reconnect.
            mutations: { networkMode: "always", retry: false },
            queries: {
                networkMode: "always",
                refetchOnReconnect: query => !permanentFailure(query.state.error),
                staleTime: 60_000,
                gcTime: typeof window === "undefined" ? Infinity : 5 * 60_000,
                refetchOnWindowFocus: false,
                retry: retryRead,
            },
        },
    });

    if (initial?.product) {
        client.setQueryData(["catalog-product", initial.product.slug], initial.product.value);
    }
    if (initial?.categories) {
        client.setQueryData(["catalog-categories"], initial.categories);
    }
    if (initial?.products) {
        client.setQueryData(
            [
                "catalog-products",
                initial.products.key ?? "",
                initial.products.search ?? "",
                initial.products.sort ?? "name_asc",
            ],
            { pages: [initial.products.value], pageParams: [null] },
        );
    }
    if (initial?.featured) {
        client.setQueryData(["catalog-products"], initial.featured);
    }
    if (initial?.storefront) {
        client.setQueryData(["storefront-content"], initial.storefront);
    }

    return client;
}
