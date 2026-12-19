import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { apiClient } from "./axios";
export async function verifyCheckout(
    cache: QueryClient,
    key: QueryKey,
    response: Record<string, string>,
    trackingToken?: string,
) {
    try {
        const {
            data: { data },
        } = await apiClient.post("/v1/payments/verify", { ...response, trackingToken }, { timeout: 15000 });
        if (data.pending) return "Payment received for verification. Check the status before retrying.";
        await cache.cancelQueries({ queryKey: key });
        cache.setQueryData(key, (old?: object) => (old ? { ...old, ...data } : old));
        return data.balanceDue === 0 ? "Payment confirmed" : "Payment recorded";
    } catch {
        return "We could not confirm payment yet. Check the status before retrying or contact the studio.";
    } finally {
        void cache.invalidateQueries();
    }
}
