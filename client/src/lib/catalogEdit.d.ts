import type { AxiosInstance } from "axios";
export type Editable = { _id: string; __v: number };
export type Comparison = {
    original: Record<string, unknown>;
    latest: Record<string, unknown>;
    intent: Record<string, unknown>;
};
export type Decision = "keep" | "reload" | "reapply";
export declare function changedFields(base: object, draft: object): Record<string, unknown>;
export declare function saveCatalogEdit<T extends Editable>(
    api: AxiosInstance, path: string, base: T, draft: object,
    review: (comparison: Comparison) => Promise<Decision>,
): Promise<{ record: T; message: string }>;
