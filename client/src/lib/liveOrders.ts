import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "./axios";

export function useLiveOrders(enabled = true) {
    const cache = useQueryClient();
    useEffect(() => {
        if (!enabled || !window.EventSource) return;
        const source = new EventSource(apiClient.defaults.baseURL + "/v1/orders/events", {
            withCredentials: true,
        });
        let timer: number | undefined;
        const refresh = () => {
            if (timer) return;
            timer = window.setTimeout(() => {
                timer = undefined;
                void cache.invalidateQueries({
                    predicate: (q) =>
                        /order|operation|customer|metric|proof|dues/.test(String(q.queryKey[0])),
                });
            }, 150);
        };
        source.onmessage = refresh;
        source.onopen = refresh;
        return () => {
            clearTimeout(timer);
            source.close();
        };
    }, [enabled, cache]);
}
