import type { AxiosInstance } from "axios";
type Filters = Record<string, string | undefined>;
export type AdminPage<T> = { items: T[]; next?: string };
export function listKey(key: string, params: Filters): readonly [string, string, Filters];
export function requestAdminPage<T>(api: AxiosInstance, path: string, params: Filters, cursor?: string,
    signal?: AbortSignal): Promise<AdminPage<T>>;
export function adminOptions<T>(api: AxiosInstance, path: string, params?: Filters, signal?: AbortSignal): Promise<T[]>;
export function pageRows<T>(pages: AdminPage<T>[]): T[];
