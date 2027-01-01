import crypto from 'node:crypto';

function canonicalize(value: unknown, legacy = false): unknown {
    if (Array.isArray(value)) return value.map(item => canonicalize(item, legacy));
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
            .sort(([left], [right]) => legacy ? left.localeCompare(right) : left < right ? -1 : left > right ? 1 : 0)
            .map(([key, entry]) => [key, canonicalize(entry, legacy)]),
    );
}

function identities(buffers: readonly (Buffer | {size:number;sha256:string})[]) {
    return buffers.map(buffer => !Buffer.isBuffer(buffer) ? buffer : ({
        size: buffer.length,
        sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    }));
}

function fingerprint(body: Record<string, unknown>, files: ReturnType<typeof identities>, legacy = false) {
    return crypto.createHash('sha256')
        .update(JSON.stringify({ body: canonicalize(body, legacy), files }))
        .digest('hex');
}

export function createRequestFingerprint(body: Record<string, unknown>, fileBuffers: readonly Buffer[] = []) {
    return fingerprint(body, identities(fileBuffers));
}

// Multipart encodes nested objects as JSON strings. Normalize their key order,
// keep array and file order, and accept the exact older format on replay only.
export function submissionFingerprints(body: Record<string, unknown>, buffers: readonly (Buffer | {size:number;sha256:string})[]) {
    const normalized = { ...body };
    for (const field of ['choice', 'designSelection', 'printSpecifications', 'customizationData', 'shippingAddress', 'formData']) {
        const value = body[field];
        if (typeof value !== 'string') continue;
        try {
            const decoded = JSON.parse(value);
            if (decoded && typeof decoded === 'object' && !Array.isArray(decoded)) normalized[field] = decoded;
        } catch {
            // The order validator supplies the field-specific message.
        }
    }
    const files = identities(buffers);
    const current = fingerprint(normalized, files);
    const previous = fingerprint(body, files, true);
    return { current, matches: (value?: string) => value === current || value === previous };
}

export function readIdempotencyKey(value: unknown) {
    if (typeof value !== 'string') return null;
    const key = value.trim();
    return key.length >= 8 && key.length <= 128 && /^[a-zA-Z0-9._:-]+$/.test(key) ? key : null;
}

export function isDuplicateKeyError(error: unknown) {
    return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 11000);
}
