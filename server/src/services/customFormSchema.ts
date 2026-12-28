import { answerIssue } from '../../../shared/fieldIssues.mjs';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';

const localizedLabel = z.object({
    en: z.string().trim().max(1000).optional(),
    hi: z.string().trim().max(1000).optional(),
    ur: z.string().trim().max(1000).optional(),
}).strict().refine((value) => Boolean(value.en || value.hi || value.ur), 'Provide a label in at least one language');
const label = z.union([z.string().trim().min(1).max(160), localizedLabel]);

export const customFieldSchema = z.object({
    key: z.string().regex(/^[a-z][a-zA-Z0-9_]{0,63}$/),
    label,
    type: z.enum(['text', 'textarea', 'number', 'date', 'time', 'select', 'checkbox']),
    required: z.boolean().optional(),
    direction: z.enum(['auto', 'ltr', 'rtl']).optional(),
    options: z.array(z.object({ value: z.string().trim().min(1).max(100), label }).strict()).max(100).optional(),
    minLength: z.number().int().min(0).optional(),
    maxLength: z.number().int().min(1).max(10000).optional(),
    minimum: z.number().finite().optional(),
    maximum: z.number().finite().optional(),
}).strict().superRefine((field, context) => {
    if (field.type === 'select' && (!field.options || field.options.length < 1)) {
        context.addIssue({ code: 'custom', path: ['options'], message: 'Select fields need at least one option' });
    }
    if (field.minLength !== undefined && field.maxLength !== undefined && field.minLength > field.maxLength) {
        context.addIssue({ code: 'custom', path: ['maxLength'], message: 'maxLength must be at least minLength' });
    }
    if (field.minimum !== undefined && field.maximum !== undefined && field.minimum > field.maximum) {
        context.addIssue({ code: 'custom', path: ['maximum'], message: 'maximum must be at least minimum' });
    }
});

export const customFormSchema = z.array(customFieldSchema).max(100).superRefine((fields, context) => {
    const keys = new Set<string>();
    fields.forEach((field, index) => {
        if (keys.has(field.key)) context.addIssue({ code: 'custom', path: [index, 'key'], message: 'Field keys must be unique' });
        keys.add(field.key);
    });
});

export type CustomFieldDefinition = z.infer<typeof customFieldSchema>;
export interface FormSnapshot { version: number; fields: CustomFieldDefinition[] }
export type FormDataValidation =
    | { valid: true; data: Record<string, unknown> }
    | { valid: false; errors: Record<string, string> };

export function createFormSnapshot(version: number, fields: unknown[]): FormSnapshot {
    if (!Number.isSafeInteger(version) || version < 1) throw new Error('Form schema version must be a positive integer');
    const parsed = customFormSchema.parse(fields);
    return structuredClone({ version, fields: parsed });
}

function empty(value: unknown) {
    return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

export function validateCustomFormData(fields: unknown[], input: unknown): FormDataValidation {
    const schema = customFormSchema.safeParse(fields);
    if (!schema.success) return { valid: false, errors: { _schema: 'The configured form is invalid. Contact the print studio.' } };
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return { valid: false, errors: { _form: 'Form answers must be an object.' } };
    }

    const source = input as Record<string, unknown>;
    const errors: Record<string, string> = Object.create(null);
    const allowedKeys = new Set(schema.data.map((field) => field.key));
    for (const key of Object.keys(source)) {
        if (!allowedKeys.has(key)) errors[key] = 'This field is not part of the current form.';
    }

    const clean: Record<string, unknown> = {};
    for (const field of schema.data) {
        const value = Object.hasOwn(source, field.key) ? source[field.key] : undefined;
        const issue = answerIssue(field, value);
        if (issue) errors[field.key] = issue;
        else if (!empty(value)) clean[field.key] = typeof value === 'string' &&
            (field.type === 'text' || field.type === 'textarea') ? value.trim() : value;
    }

    return Object.keys(errors).length ? { valid: false, errors } : { valid: true, data: clean };
}

type CategoryForm = { formSchemaVersion?: number; formSchema?: unknown[] };
type ProductForm = { formRevision?: number; inheritedAt?: number; formSchema?: unknown[] | null };

export function effectiveVersion(product: ProductForm, category: CategoryForm) {
    // An override is independent. When inheritance resumes, only subsequent category
    // edits advance the product from the revision customers last saw.
    if (product.formSchema != null) return product.formRevision ?? 1;
    const version = category.formSchemaVersion ?? 1;
    return product.inheritedAt == null ? version : (product.formRevision ?? 1) + version - product.inheritedAt;
}

export function sameQuestions(left: unknown[], right: unknown[]) {
    const canonical = (fields: unknown[]) => customFormSchema.parse(fields)
        .map(field => ({ ...field, required: field.required ?? false, direction: field.direction ?? 'auto' }));
    return isDeepStrictEqual(canonical(left), canonical(right));
}

export function productFormRevision(existing: ProductForm, before: CategoryForm, after: CategoryForm,
    override: unknown[] | null | undefined) {
    const changed = !sameQuestions(existing.formSchema ?? before.formSchema ?? [], override ?? after.formSchema ?? []);
    return {
        formRevision: effectiveVersion(existing, before) + Number(changed),
        inheritedAt: override == null ? after.formSchemaVersion ?? 1 : undefined,
    };
}
