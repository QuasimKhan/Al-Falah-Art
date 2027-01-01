import { measuredPass, serviceEvent, skipped } from './diagnostics';
export const retryLimit = 6;
export function retryAt(attempts: number, now = Date.now()) {
    const delay = Math.min(3600000, 30000 * 2 ** Math.min(attempts, 7));
    return new Date(now + Math.round(delay * (0.8 + Math.random() * 0.2)));
}

export const workerControl = { stopping: false };
export type WorkState = { queuedAt?: Date; attempts?: number; retryAt?: Date; claim?: string; lastError?: string };

export type WorkerPass = { name: string; everyMs: number; run: () => Promise<unknown> };

export function scheduleWorkers(passes: WorkerPass[], control = workerControl) {
    const active = new Map<string, { promise: Promise<void>; started: number; skips: number }>();
    function tick(pass: WorkerPass) {
        if (control.stopping) return;
        const current = active.get(pass.name);
        if (current) return skipped(pass.name, current.started, ++current.skips);
        const record = { started: Date.now(), skips: 0, promise: Promise.resolve() };
        record.promise = Promise.resolve().then(() => control.stopping ? undefined :
            measuredPass(pass.name, pass.everyMs, pass.run, () => record.skips))
            .finally(() => { active.delete(pass.name); });
        active.set(pass.name, record);
    }
    const intervals = passes.map(pass => setInterval(() => tick(pass), pass.everyMs).unref());
    let draining: Promise<void> | undefined;
    return {
        tick,
        stop() {
            control.stopping = true;
            intervals.forEach(clearInterval);
            return draining ??= Promise.all([...active.values()].map(record => record.promise)).then(() => undefined);
        },
    };
}

export function shutdownHandler(options: {
    stopWorkers: () => Promise<void>;
    closeHttp: () => Promise<void>;
    closeStreams: () => Promise<void>;
    disconnect: () => Promise<void>;
    force: () => void;
    graceMs: number;
}) {
    let draining: Promise<void> | undefined;
    async function drain() {
        const timeout = setTimeout(options.force, options.graceMs);
        try {
            const results = await Promise.allSettled([options.stopWorkers(), options.closeHttp(), options.closeStreams()]);
            await options.disconnect();
            if (results.some(item => item.status === 'rejected')) throw Error('Drain failed');
        } catch {
            serviceEvent('DRAIN_FAILED', 'error');
            options.force();
        } finally { clearTimeout(timeout); }
    }
    return () => draining ??= drain();
}

export interface JobRunner { start(passes:WorkerPass[]): {stop:()=>Promise<void>} }
export const runners:Record<'inline'|'disabled', JobRunner>={
    inline:{start:scheduleWorkers},
    disabled:{start:()=>({stop:async()=>{workerControl.stopping=true}})}
}
