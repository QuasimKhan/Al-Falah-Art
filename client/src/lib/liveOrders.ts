import { refreshViews, watchOrders } from "./refresh";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "./axios";

export function useLiveOrders(enabled = true) {
    const cache = useQueryClient();
    useEffect(() => {
        if (enabled) return watchOrders(window, apiClient.defaults.baseURL + "/v1/orders/events",
            () => void refreshViews(cache, "orders"));
    }, [enabled, cache]);
}
