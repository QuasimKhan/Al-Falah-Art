import type { QueryClient } from "@tanstack/react-query";
export function refreshViews(cache: QueryClient, area: "orders" | "settings" | "catalog" | "reconnect", owner?: string): Promise<void>;
export function watchOrders(browser: Window, url: string, refresh: () => void): () => void;
