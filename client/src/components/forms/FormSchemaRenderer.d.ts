import type { ReactElement } from "react";

export interface FormFieldOption {
    value: string;
    label: string | { en?: string; hi?: string; ur?: string };
}

export interface FormFieldDefinition {
    key: string;
    label: string | { en?: string; hi?: string; ur?: string };
    type: "text" | "textarea" | "number" | "date" | "time" | "select" | "checkbox";
    required?: boolean;
    direction?: "auto" | "ltr" | "rtl";
    options?: FormFieldOption[];
    minLength?: number;
    maxLength?: number;
    minimum?: number;
    maximum?: number;
}

export declare function FormSchemaRenderer(props: {
    fields?: FormFieldDefinition[];
    values?: Record<string, unknown>;
    onChange?: (key: string, value: unknown) => void;
    errors?: Record<string, string>;
    locale?: "en" | "hi" | "ur";
    version?: number;
    directionOverrides?: Record<string, "auto" | "ltr" | "rtl">;
    onDirectionChange?: (key: string, direction: "auto" | "ltr" | "rtl") => void;
}): ReactElement;
export declare function compatibleAnswers(previous: FormFieldDefinition[], current: FormFieldDefinition[],
    answers: Record<string, unknown>): Record<string, unknown>;
export function focusIssue(form: HTMLFormElement | null, issues: Record<string, string>): void;
