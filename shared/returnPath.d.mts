export const enquiryStates: readonly string[];
export function normalizeClientReturnTo(value: unknown): string | undefined;
export function staffReturn(value: unknown): string;
export function loginPath(value: unknown, failed?: boolean): string;
export function afterLogin(value: unknown, role?: "admin" | "customer"): string;
export function catalogPath(category?: string): string;
export function productPath(key: string): string;
export function catalogParams(input: URLSearchParams, product?: boolean): URLSearchParams;
export function catalogLink(input: URLSearchParams, productSlug?: string): string;
export function historicalLink(input: URLSearchParams, category?: string, sample?: {
    id: string; product?: { id: string; slug?: string }; category?: { slug: string }
}): string;
