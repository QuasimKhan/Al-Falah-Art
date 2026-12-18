import crypto from 'node:crypto';

function canonicalize(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(canonicalize);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([key, entry]) => [key, canonicalize(entry)]),
    );
}

export function createRequestFingerprint(body: Record<string, unknown>, fileBuffers: readonly Buffer[] = []) {
    const files = fileBuffers.map((buffer) => ({
        size: buffer.length,
        sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    }));
    return crypto.createHash('sha256')
        .update(JSON.stringify({ body: canonicalize(body), files }))
        .digest('hex');
}

export function readIdempotencyKey(value: unknown) {
    if (typeof value !== 'string') return null;
    const key = value.trim();
    return key.length >= 8 && key.length <= 128 && /^[a-zA-Z0-9._:-]+$/.test(key) ? key : null;
}

export function isDuplicateKeyError(error: unknown) {
    return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 11000);
}
