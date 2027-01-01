import { z } from 'zod';

const optionalText = z.string().trim().min(1).optional();
const optionalMail=z.preprocess(x=>typeof x==='string'&&!x.trim()?undefined:x,optionalText);
const optionalPort = z.coerce.number().int().min(1).max(65535).optional();

const origin = z.string().url().refine(raw => {
    try {
        const parsed = new URL(raw);
        return ['http:', 'https:'].includes(parsed.protocol) &&
            (raw === parsed.origin || raw === parsed.origin + '/');
    } catch { return false; }
}, 'use a canonical HTTP or HTTPS origin without a path').transform(raw => new URL(raw).origin);

export const requestLimits = z.object({
    analytics: z.number().int().positive().default(30),
    reviews: z.number().int().positive().default(20),
    catalog: z.number().int().positive().default(360),
    estimate: z.number().int().positive().default(90),
    signIn: z.number().int().positive().default(12),
    callback: z.number().int().positive().default(60),
    tracking: z.number().int().positive().default(120),
    checkout: z.number().int().positive().default(20),
    verify: z.number().int().positive().default(60),
    receipt: z.number().int().positive().default(60),
    export: z.number().int().positive().default(10),
    upload: z.number().int().positive().default(20),
    stream: z.number().int().positive().default(30),
    read: z.number().int().positive().default(300),
    write: z.number().int().positive().default(90),
}).strict();

const environmentSchema = z.object({
    MONGO_POOL_SIZE: z.coerce.number().int().min(5).max(10).default(6),
    CACHE_STORE: z.enum(['memory','disabled']).default('memory'),
    RATE_STORE: z.enum(['memory','mongo']).default('memory'),
    JOB_RUNNER: z.enum(['inline','disabled']).default('inline'),
    SERVER_PDF: z.enum(['on','off']).default(process.env.RENDER ? 'off' : 'on'),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    REQUESTS_PER_MINUTE: z.preprocess(raw => {
        if (typeof raw !== 'string') return raw;
        try { return JSON.parse(raw); } catch { return null; }
    }, requestLimits.prefault({})),
    BASE_QUOTE_COMPAT_UNTIL: z.iso.datetime().optional(),
    SHUTDOWN_GRACE_MS: z.coerce.number().int().min(1000).max(120000).default(25000),
    UPLOAD_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(1),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    CLIENT_URL: origin.default('http://localhost:5173'),
    PUBLIC_API_ORIGIN: origin.optional(),
    MONGO_URI: z.string().trim().regex(/^mongodb(?:\+srv)?:\/\//, 'must be a MongoDB connection URI'),
    JWT_SECRET: z.string().min(32, 'must contain at least 32 characters'),
    CSRF_SECRET: z.string().min(32, 'must contain at least 32 characters').optional(),
    ADMIN_EMAIL_ALLOWLIST: z.string().default(''),

    GOOGLE_CLIENT_ID: optionalText,
    GOOGLE_CLIENT_SECRET: optionalText,
    GOOGLE_CALLBACK_URL: z.string().url().optional(),
    OAUTH_SESSION_SECRET: z.string().min(32).optional(),

    CLOUDINARY_CLOUD_NAME: optionalText,
    CLOUDINARY_API_KEY: optionalText,
    CLOUDINARY_API_SECRET: optionalText,

    RAZORPAY_KEY_ID: optionalText,
    RAZORPAY_KEY_SECRET: optionalText,
    RAZORPAY_WEBHOOK_SECRET: optionalText,

    BREVO_API_KEY:optionalMail,BREVO_SENDER_EMAIL:optionalMail,BREVO_SENDER_NAME:optionalMail,
    BREVO_FOLDER_ID: optionalMail,
    EMAIL_TRANSPORT: optionalMail,
    SMTP_HOST: optionalMail,
    SMTP_PORT: z.preprocess(value => value === '' ? undefined : value, optionalPort),
    SMTP_USER: optionalMail,
    SMTP_PASSWORD: optionalMail,
    SMTP_FROM: optionalMail,
}).superRefine((value, context) => {
    const production = value.NODE_ENV === 'production';
    const api = value.PUBLIC_API_ORIGIN ?? (production ? value.CLIENT_URL : 'http://localhost:' + value.PORT);
    for (const [field, raw] of Object.entries({ CLIENT_URL: value.CLIENT_URL, PUBLIC_API_ORIGIN: api })) {
        if (!URL.canParse(raw)) continue;
        const url = new URL(raw);
        if (production && (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
            context.addIssue({ code: 'custom', path: [field], message: 'a public HTTPS origin is required' });
    }
    if (value.GOOGLE_CALLBACK_URL && value.GOOGLE_CALLBACK_URL !== api + '/api/v1/auth/google/callback')
        context.addIssue({ code: 'custom', path: ['GOOGLE_CALLBACK_URL'], message: 'must match the external API origin and /api/v1/auth/google/callback exactly' });
    const credentialGroups: Array<[string, Array<keyof typeof value>]> = [
        ['Google OAuth', ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL', 'OAUTH_SESSION_SECRET']],
        ['Cloudinary', ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']],
        ['Razorpay', ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']],

    ];

    for (const [label, keys] of credentialGroups) {
        const presentCount = keys.filter((key) => value[key] !== undefined && value[key] !== '').length;
        if (presentCount > 0 && presentCount < keys.length) {
            context.addIssue({
                code: 'custom',
                path: [keys.find((key) => value[key] === undefined) ?? keys[0]],
                message: `${label} settings must be provided together`,
            });
        }
        if (value.NODE_ENV === 'production' && presentCount !== keys.length) {
            context.addIssue({
                code: 'custom',
                path: [keys.find((key) => value[key] === undefined) ?? keys[0]],
                message: `${label} settings are required in production`,
            });
        }
    }

    const adminEmails = value.ADMIN_EMAIL_ALLOWLIST.split(',').map((email) => email.trim()).filter(Boolean);
    const validEmail = z.string().email();
    for (const email of adminEmails) {
        if (!validEmail.safeParse(email).success) {
            context.addIssue({
                code: 'custom',
                path: ['ADMIN_EMAIL_ALLOWLIST'],
                message: 'contains an invalid email address',
            });
        }
    }
    if (value.NODE_ENV === 'production' && adminEmails.length === 0) {
        context.addIssue({
            code: 'custom',
            path: ['ADMIN_EMAIL_ALLOWLIST'],
            message: 'at least one administrator email is required in production',
        });
    }
});

export type ServerEnvironment = z.infer<typeof environmentSchema> & {
    apiOrigin: string;
    adminEmails: string[];
    csrfSecret: string;
};

export function parseServerEnvironment(source: NodeJS.ProcessEnv | Record<string, string | undefined>): ServerEnvironment {
    const result = environmentSchema.safeParse(source);
    if (!result.success) {
        const details = result.error.issues
            .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
            .join('; ');
        throw new Error(`Invalid server environment: ${details}`);
    }

    return {
        ...result.data,
        apiOrigin: result.data.PUBLIC_API_ORIGIN ?? (result.data.NODE_ENV === 'production'
            ? result.data.CLIENT_URL : 'http://localhost:' + result.data.PORT),
        adminEmails: result.data.ADMIN_EMAIL_ALLOWLIST
            .split(',')
            .map((email) => email.trim().toLowerCase())
            .filter(Boolean),
        // Domain separation in the CSRF token implementation keeps this fallback distinct from JWT use.
        csrfSecret: result.data.CSRF_SECRET ?? result.data.JWT_SECRET,
    };
}

