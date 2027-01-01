import {track} from './activity'
import { refreshViews } from "./refresh";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { apiClient } from "./axios";
export async function verifyCheckout(
    cache: QueryClient,
    key: QueryKey,
    response: Record<string, string>,
    trackingToken?: string,
) {
    const waiting = () => {
        cache.setQueryData(key, (old?: object) => old ? { ...old, verificationPending: true } : old);
        return "Checking payment. Please wait for the order status to update before retrying.";
    };
    try {
        const {
            data: { data },
        } = await apiClient.post("/v1/payments/verify", { ...response, trackingToken }, { timeout: 15000 });
        if (data.pending) return waiting();
        track('payment_succeeded')
        await cache.cancelQueries({ queryKey: key });
        cache.setQueryData(key, (old?: object) => (old ? { ...old, ...data } : old));
        return data.balanceDue === 0 ? "Payment confirmed" : "Payment recorded";
    } catch {
        return waiting();
    } finally {
        void refreshViews(cache, "orders", key[0] === "order" ? String(key[1]) : undefined);
    }
}
