import type { CatalogFormField } from "./print";
export function answerIssue(field: CatalogFormField, value: unknown): string | null;
export function answerIssues(fields: CatalogFormField[], answers: Record<string, unknown>): Record<string, string>;
