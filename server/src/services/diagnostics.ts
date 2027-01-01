import { AsyncLocalStorage } from 'node:async_hooks';

type Code = 'AUDIT_FAILED'|'LISTENING' | 'START_FAILED' | 'DB_CONNECTED' | 'DB_UNAVAILABLE' | 'DRAIN_FAILED' |
    'DRAIN_TIMEOUT' | 'OUTBOX_STORAGE' | 'PUBLISH_FAILED' | 'ASSET_PENDING' | 'CLEANUP_FAILED' |
    'MAIL_UNCERTAIN' | 'MAIL_FAILED' | 'MAIL_PROVIDER_ERROR' | 'CAPTURE_DEFERRED' | 'REFUND_DEFERRED' |
    'EXPIRY_FAILED' | 'EXPIRY_STORAGE' | 'CAMPAIGN_UNCERTAIN' | 'CAMPAIGN_FAILED' | 'STREAM_RECONNECT' |
    'EXPORT_FAILED' | 'UPLOAD_RELEASE' | 'EMPTY' | 'OK' | 'FAILED' | 'SKIPPED' | 'RETRY';
type Level = 'log' | 'warn' | 'error';
type Counts = { count: number; retries: number; oldestMs: number; skipped: number };
type Entry = Partial<Counts> & { event: 'service' | 'worker'; code: Code; ms: number;
    worker?: string; slow?: boolean; status?: number };
const last = new Map<string, number>();
const running = new AsyncLocalStorage<Counts>();

export function formatDiagnostic(entry: Entry, production = process.env.NODE_ENV === 'production') {
    return production ? JSON.stringify(entry) :
        Object.entries(entry).map(([key, value]) => key + '=' + value).join(' ');
}

function emit(entry: Entry, level: Level, throttle: boolean) {
    const key = [entry.worker, entry.code].join('/');
    const now = Date.now();
    if (throttle && now - (last.get(key) ?? -Infinity) < 60000) return;
    if (throttle) last.set(key, now);
    console[level](formatDiagnostic(entry));
}

// Only a fixed code and numeric measurements can reach the logger. Provider
// objects, exception messages and payloads stay out of the diagnostic record.
export function serviceEvent(code: Code, level: Level = 'warn', ms = 0, status?: number) {
    emit({ event:'service', code, ms, ...(status !== undefined && { status }) }, level, level !== 'log');
}

export function observeItem(queued?: Date) {
    const metrics = running.getStore();
    if (!metrics) return;
    metrics.count++;
    if (queued instanceof Date && Number.isFinite(queued.getTime()))
        metrics.oldestMs = Math.max(metrics.oldestMs, Date.now() - queued.getTime());
}

export function retryEvent(code: Code) {
    const metrics = running.getStore();
    if (metrics) metrics.retries++;
    serviceEvent(code);
}

export function skipped(name: string, started: number, total: number) {
    emit({ event:'worker', code:'SKIPPED', worker:name, ms:Date.now()-started, skipped:total }, 'warn', true);
}

export async function measuredPass(name: string, interval: number, run: () => Promise<unknown>, skips: () => number) {
    const started = Date.now();
    const counts = { count:0, retries:0, oldestMs:0, skipped:0 };
    let code: Code;
    try {
        await running.run(counts, run);
        code = counts.retries ? 'RETRY' : counts.count ? 'OK' : 'EMPTY';
    } catch {
        code = 'FAILED';
    }
    const ms = Date.now() - started;
    counts.skipped = skips();
    emit({ event:'worker', worker:name, code, ms, ...counts, slow:ms >= interval },
        code === 'FAILED' ? 'error' : 'log', false);
}
