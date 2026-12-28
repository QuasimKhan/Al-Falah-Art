import type { CatalogFormField } from "../../lib/catalog";
type Language = "en" | "hi" | "ur";
export declare function labelText(field: CatalogFormField, language: Language): string;
export declare function editLabel(field: CatalogFormField, language: Language, value: string): CatalogFormField;
export declare function hasLabel(field: CatalogFormField): boolean;
export declare function changeInheritance(
    fields: CatalogFormField[] | undefined, inherit: boolean, confirmDiscard: () => boolean,
): CatalogFormField[] | undefined;
