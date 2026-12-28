import { z } from 'zod';

export const POSTER_SIZES = [
    'Small Handbill (Notebook Size / A5)',
    'Standard Wall Poster (A3)',
    'Large Shop Poster (A2)',
    'Door/Event Banner',
] as const;

const textDirectionSchema = z.enum(['auto', 'ltr', 'rtl']);
const textDirectionsSchema = z.record(z.string().min(1).max(120), textDirectionSchema);

export function validateTextDirections(input: unknown) {
    const result = textDirectionsSchema.safeParse(input);
    if (!result.success) return { valid: false as const };
    return { valid: true as const, data: result.data };
}

const weddingSchema = z
    .object({
        eventType: z.enum(['Nikah', 'Walima', 'Both']),
        groomName: z.string().trim().min(1).max(240),
        groomFather: z.string().trim().min(1).max(240),
        printBrideName: z.boolean(),
        brideName: z.string().trim().min(1).max(240).optional(),
        brideFather: z.string().trim().min(1).max(240),
        eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        eventTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        venue: z.string().trim().min(1).max(2000),
        rsvpWording: z.enum(['Muntazir', 'Azeezan']),
        programBaratTime: z
            .string()
            .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
            .optional()
            .or(z.literal('')),
        programNikahTime: z
            .string()
            .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
            .optional()
            .or(z.literal('')),
        programRukhsatiTime: z
            .string()
            .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
            .optional()
            .or(z.literal('')),
        programWalimaTime: z
            .string()
            .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
            .optional()
            .or(z.literal('')),
        relativesNames: z.string().max(8000).optional(),
        additionalContent: z.string().max(8000).optional(),
        textDirections: z.record(z.string(), textDirectionSchema).optional(),
    })
    .strict()
    .superRefine((value, context) => {
        const [year, month, day] = value.eventDate.split('-').map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));
        if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
            context.addIssue({ code: 'custom', path: ['eventDate'], message: 'Enter a valid event date.' });
        }
        if (value.printBrideName && !value.brideName?.trim()) {
            context.addIssue({
                code: 'custom',
                path: ['brideName'],
                message: 'Bride’s name is required when name printing is enabled.',
            });
        }
        if (!value.printBrideName && value.brideName) {
            context.addIssue({
                code: 'custom',
                path: ['brideName'],
                message: 'Bride’s name must be omitted when name printing is disabled.',
            });
        }
    });

export type WeddingFormData = z.infer<typeof weddingSchema>;

function fieldErrors(error: z.ZodError) {
    const pairs = error.issues.map(issue => [
        String(issue.path[0] ?? '_form'), issue.code === 'unrecognized_keys' ? 'Remove unsupported fields' : issue.message,
    ]);
    return { valid: false as const, errors: pairs.map(pair => pair[1]), fields: Object.fromEntries(pairs) as Record<string, string> };
}

export function validateWeddingForm(input: unknown) {
    const normalized =
        input && typeof input === 'object' && !Array.isArray(input) ? { ...(input as Record<string, unknown>) } : input;
    if (
        normalized &&
        typeof normalized === 'object' &&
        (normalized as Record<string, unknown>).printBrideName === false &&
        (normalized as Record<string, unknown>).brideName === ''
    ) {
        delete (normalized as Record<string, unknown>).brideName;
    }
    const result = weddingSchema.safeParse(normalized);
    if (!result.success) return fieldErrors(result.error);
    const data = structuredClone(result.data);
    if (!data.printBrideName) delete data.brideName;
    return { valid: true as const, data };
}

const posterSchema = z
    .object({
        posterSize: z.enum(POSTER_SIZES),
        textContent: z.string().trim().min(1).max(20000),
        mainHeading: z.string().trim().max(500).optional(),
        textDirections: z.record(z.string(), textDirectionSchema).optional(),
    })
    .strict();

export function validatePosterForm(input: unknown, selectedSize?: string) {
    if (selectedSize) {
        const fields = posterSchema.omit({ posterSize: true }).safeParse(input);
        if (!fields.success)
            return fieldErrors(fields.error);
        return { valid: true as const, data: { ...fields.data, posterSize: selectedSize } };
    }
    const result = posterSchema.safeParse(input);
    if (!result.success) return fieldErrors(result.error);
    return { valid: true as const, data: structuredClone(result.data) };
}
