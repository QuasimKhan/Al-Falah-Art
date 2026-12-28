import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleWorkers, shutdownHandler, retryAt } from './workerControl';
import { runPaymentCheck, pollLease } from './paymentWorker';
import Payment from '../models/Payment';

test('stale payment checks cannot supersede a new lease, retry backoff stays bounded', async t => {
    const past = pollLease(new Date(0));
    const current = pollLease(new Date(past.pollUntil.getTime() + 1));
    const row = new Payment({ orderId: 'b'.repeat(24), pollFailures: 5, ...past });
    let writes = 0;
    t.mock.method(Payment, 'updateOne', async (guard: any, update: any) => {
        if (guard.pollClaim !== current.pollClaim) return { modifiedCount: 0 };
        assert.equal(update.$set.pollFailures, 6);
        assert.equal(update.$set.pollError, 'capture');
        assert.ok(update.$set.checkAfter > new Date());
        writes++;
        return { modifiedCount: 1 };
    });
    const failed = async () => { throw Error('provider unavailable'); };
    await runPaymentCheck(row, 'capture', failed);
    assert.equal(writes, 0);
    row.pollClaim = current.pollClaim;
    await runPaymentCheck(row, 'capture', failed);
    assert.equal(writes, 1);
    assert.ok(retryAt(100, 0).getTime() <= 3600000);
});

test('termination drains every active pass once and a fresh instance resumes scheduling', async () => {
    const control = { stopping: false };
    let finish!: () => void;
    const blocked = new Promise<void>(resolve => { finish = resolve; });
    const active: string[] = [];
    const passes = ['milestones', 'outbox', 'campaigns', 'payments', 'refunds', 'reservations', 'assets'].map(name => ({
        name, everyMs: 60000, run: async () => { active.push(name); await blocked; },
    }));
    const workers = scheduleWorkers(passes, control);
    passes.forEach(workers.tick);
    passes.forEach(workers.tick);
    await Promise.resolve();
    assert.equal(active.length, passes.length);
    const steps: string[] = [];
    const stop = shutdownHandler({
        graceMs: 2000, force: () => assert.fail('unexpected forced exit'), stopWorkers: workers.stop,
        closeHttp: async () => { steps.push('http'); }, closeStreams: async () => { steps.push('streams'); },
        disconnect: async () => { steps.push('db'); },
    });
    const first = stop();
    assert.equal(stop(), first);
    assert.equal(control.stopping, true);
    passes.forEach(workers.tick);
    assert.deepEqual(steps, ['http', 'streams']);
    finish();
    await first;
    assert.deepEqual(steps, ['http', 'streams', 'db']);
    assert.equal(active.length, passes.length);
    const restarted = scheduleWorkers(passes, { stopping: false });
    passes.forEach(restarted.tick);
    await Promise.resolve();
    await restarted.stop();
    assert.equal(active.length, passes.length * 2);
});

test('a hung connection triggers the shutdown deadline exactly once', async () => {
    let release!: () => void;
    let forced = 0;
    const stop = shutdownHandler({
        graceMs: 10, force: () => { forced++; release(); },
        stopWorkers: async () => {}, closeHttp: () => new Promise(resolve => { release = resolve; }),
        closeStreams: async () => {}, disconnect: async () => {},
    });
    await stop();
    assert.equal(forced, 1);
});

import { observeItem, retryEvent, formatDiagnostic } from './diagnostics';
test('production diagnostics isolate concurrent counts and never interpolate provider errors', async t => {
    const lines: string[] = [];
    const old = process.env.NODE_ENV;
    try {
        process.env.NODE_ENV = 'production';
        for (const method of ['log','warn','error'] as const)
            t.mock.method(console, method, (s: string) => { lines.push(s); });
        const control = { stopping:false };
        const workers = scheduleWorkers([], control);
        const slow = { name:'fixture', everyMs:2, run:async () => {
            observeItem(new Date(Date.now()-500));
            await new Promise(resolve => setTimeout(resolve, 10));
            retryEvent('MAIL_FAILED');
        } };
        workers.tick(slow);
        workers.tick(slow);
        workers.tick(slow);
        workers.tick({ name:'payments', everyMs:1000, run:async () => {} });
        workers.tick({ name:'campaigns', everyMs:1000, run:async () => { throw Error('private@example.test'); } });
        await Promise.resolve();
        await workers.stop();
        const events = lines.map(line => JSON.parse(line));
        assert.equal(events.filter(e => e.code === 'SKIPPED').length,1);
        const result = events.find(e => e.code === 'RETRY');
        assert.ok(result.slow && result.ms >= 2 && result.oldestMs >= 500);
        assert.deepEqual([result.count,result.skipped,result.retries],[1,2,1]);
        assert.ok(events.some(e => e.code === 'EMPTY' && e.count === 0));
        assert.ok(events.some(e => e.code === 'FAILED'));
        assert.ok(!lines.join('').includes('private'));
        assert.match(formatDiagnostic(result,false), /^event=worker worker=fixture code=RETRY ms=\d+ .+$/);
    } finally { process.env.NODE_ENV = old; }
});
