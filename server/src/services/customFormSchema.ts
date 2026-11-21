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
    const errors: Record<string, string> = {};
    const allowedKeys = new Set(schema.data.map((field) => field.key));
    for (const key of Object.keys(source)) {
        if (!allowedKeys.has(key)) errors[key] = 'This field is not part of the current form.';
    }

    const clean: Record<string, unknown> = {};
    for (const field of schema.data) {
        const value = source[field.key];
        if (empty(value)) {
            if (field.required) errors[field.key] = 'This field is required.';
            continue;
        }

        switch (field.type) {
            case 'text':
            case 'textarea':
                if (typeof value !== 'string') errors[field.key] = 'Enter text for this field.';
                else if (field.minLength !== undefined && value.trim().length < field.minLength) errors[field.key] = `Enter at least ${field.minLength} characters.`;
                else if (field.maxLength !== undefined && value.length > field.maxLength) errors[field.key] = `Enter no more than ${field.maxLength} characters.`;
                else clean[field.key] = value;
                break;
            case 'number':
                if (typeof value !== 'number' || !Number.isFinite(value)) errors[field.key] = 'Enter a valid number.';
                else if (field.minimum !== undefined && value < field.minimum) errors[field.key] = `Enter a number of at least ${field.minimum}.`;
                else if (field.maximum !== undefined && value > field.maximum) errors[field.key] = `Enter a number no greater than ${field.maximum}.`;
                else clean[field.key] = value;
                break;
            case 'date':
                if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
                    errors[field.key] = 'Enter a valid date.';
                } else {
                    const [year, month, day] = value.split('-').map(Number);
                    const date = new Date(Date.UTC(year, month - 1, day));
                    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) errors[field.key] = 'Enter a valid date.';
                    else clean[field.key] = value;
                }
                break;
            case 'time':
                if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) errors[field.key] = 'Enter a valid time.';
                else clean[field.key] = value;
                break;
            case 'select':
                if (typeof value !== 'string' || !field.options?.some((option) => option.value === value)) errors[field.key] = 'Choose one of the listed options.';
                else clean[field.key] = value;
                break;
            case 'checkbox':
                if (typeof value !== 'boolean') errors[field.key] = 'Choose yes or no.';
                else clean[field.key] = value;
                break;
        }
    }

    return Object.keys(errors).length ? { valid: false, errors } : { valid: true, data: clean };
}
