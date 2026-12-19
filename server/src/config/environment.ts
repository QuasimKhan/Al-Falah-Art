import { z } from 'zod';

const optionalText = z.string().trim().min(1).optional();
const optionalMail=z.preprocess(x=>typeof x==='string'&&!x.trim()?undefined:x,optionalText);
const optionalPort = z.coerce.number().int().min(1).max(65535).optional();

const environmentSchema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    CLIENT_URL: z.string().url().default('http://localhost:5173').transform(url => url.replace(/\/+$/, '')),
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
                message: `contains an invalid email address: ${email}`,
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
        adminEmails: result.data.ADMIN_EMAIL_ALLOWLIST
            .split(',')
            .map((email) => email.trim().toLowerCase())
            .filter(Boolean),
        // Domain separation in the CSRF token implementation keeps this fallback distinct from JWT use.
        csrfSecret: result.data.CSRF_SECRET ?? result.data.JWT_SECRET,
    };
}

