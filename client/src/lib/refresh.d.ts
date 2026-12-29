import type { QueryClient } from "@tanstack/react-query";
export function permanentFailure(error: unknown): boolean;
export function refreshViews(cache: QueryClient, area: "orders" | "settings" | "catalog" | "reconnect", owner?: string): Promise<void>;
export function watchOrders(browser: Window, url: string, refresh: () => void): () => void;
