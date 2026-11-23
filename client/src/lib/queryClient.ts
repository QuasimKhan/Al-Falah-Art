import { QueryClient } from "@tanstack/react-query";

export interface AppInitialData {
    product?: { slug: string; value: unknown };
    categories?: unknown;
    products?: { key?: string; value: unknown };
    storefront?: unknown;
}

export function createAppQueryClient(initial?: AppInitialData) {
    const client = new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 60_000,
                gcTime: 5 * 60_000,
                refetchOnWindowFocus: false,
                retry: (failureCount, error) => {
                    const status = (
                        error as { response?: { status?: number } }
                    )?.response?.status;
                    if (status && [401, 403, 404].includes(status)) {
                        return false;
                    }
                    return failureCount < 2;
                },
            },
        },
    });

    if (initial?.product) {
        client.setQueryData(
            ["catalog-product", initial.product.slug],
            initial.product.value,
        );
    }
    if (initial?.categories) {
        client.setQueryData(["catalog-categories"], initial.categories);
    }
    if (initial?.products) {
        client.setQueryData(
            ["catalog-products", initial.products.key ?? ""],
            initial.products.value,
        );
        if (!initial.products.key) {
            client.setQueryData(["catalog-products"], initial.products.value);
        }
    }
    if (initial?.storefront) {
        client.setQueryData(["storefront-content"], initial.storefront);
    }

    return client;
}