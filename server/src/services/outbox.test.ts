import test from 'node:test';
import assert from 'node:assert/strict';
import { publishMilestones } from './communications';
import { outboxIncidents, retryOutbox } from './outbox';
import { type WorkState, retryLimit, scheduleWorkers, workerControl } from './workerControl';
import { AsyncLocalStorage } from 'node:async_hooks';
import { deliverPendingEmails } from './communications';
import { Campaign, dispatchCampaign } from '../routes/mail';
import { releaseExpiredStockReservations } from './stockReservations';
import { ManagedAsset, reapAssets } from './assetLifecycle';
import { reconcileRefunds } from './refunds';
import { reconcilePending } from '../controllers/orderPaymentController';
import Payment from '../models/Payment';
import StockReservation from '../models/StockReservation';
import Order from '../models/Order';
import Enquiry from '../models/Enquiry';
import Notification from '../models/Notification';
import EmailJob from '../models/EmailJob';
import User from '../models/User';

type Event = WorkState & { key?: string; sequence?: number; state?: string; title?: string; paid?: number; due?: number };
type Field = 'queuedUpdates' | 'pendingMilestones';
test('two publishers isolate a failing first recipient and still publish the next fifty and all notifications', async t => {
    const rows = Array.from({ length: 51 }, (_, i) => ({
        _id: String(i), userId: 'owner', orderNumber: 'A' + i, state: 'PRINTING', stateHistory: [{}],
        recordSnapshot: { customer: { email: 'test@example.org' } },
        pendingMilestones: [{ sequence: 1, state: 'PRINTING' }] as Event[],
        queuedUpdates: [{ key: 'event' + i, title: 'Order received', paid: 0, due: 100 }] as Event[],
    }));
    const query = (items: unknown[]) => ({
        select() { return this; }, sort() { return this; }, limit() { return this; }, lean() { return items; },
        distinct() { return []; }, then(resolve: (value: unknown[]) => void) { resolve(items); },
    });
    // Hold each worker inside its first storage operation while both schedulers drain.
    // Async context models the independent stop signals of two processes.
    const scope = new AsyncLocalStorage<{ stopping: boolean }>();
    const original = Object.getOwnPropertyDescriptor(workerControl, 'stopping')!;
    Object.defineProperty(workerControl, 'stopping', { get: () => scope.getStore()?.stopping ?? false });
    t.after(() => { Object.defineProperty(workerControl, 'stopping', original); });
    let resume!: () => void;
    const barrier = new Promise<void>(resolve => { resume = resolve; });
    const reads: string[] = [];
    async function wait(name: string) {
        reads.push(name);
        await barrier;
        return null;
    }
    t.mock.method(EmailJob, 'updateMany', () => wait('outbox'));
    t.mock.method(EmailJob, 'find', () => query([]));
    t.mock.method(Campaign, 'updateMany', () => wait('campaigns'));
    t.mock.method(Campaign, 'findOneAndUpdate', () => ({ select: () => null }));
    t.mock.method(ManagedAsset, 'findOneAndUpdate', () => wait('assets'));
    t.mock.method(Payment, 'findOneAndUpdate', (filter: object) =>
        wait('razorpayPaymentId' in filter ? 'refunds' : 'payments'));
    t.mock.method(StockReservation, 'find', () => query([]));
    t.mock.method(Order, 'find', (filter: Record<string,unknown>) => {
        if (filter.state) return { ...query([]), select() { return this; },
            lean: async () => { await wait('reservations'); return []; } };
        if (!filter.pendingMilestones && !filter.queuedUpdates) return query(rows);
        return { ...query(rows), then: async (resolve: (items: unknown[]) => void) => {
            if (filter.pendingMilestones) await wait('milestones');
            else await barrier;
            resolve(rows);
        } };
    });
    t.mock.method(Enquiry, 'find', () => query([]));
    t.mock.method(User, 'find', () => query([]));
    t.mock.method(User, 'findById', () => ({ select: () => ({ _id: 'owner' }) }));
    t.mock.method(Order, 'updateOne', async (where: Record<string, any>, update: Record<string, any>) => {
        const field: Field = where.queuedUpdates ? 'queuedUpdates' : 'pendingMilestones';
        const row = rows[Number(where._id)];
        const event = row[field][0];
        const match = where[field].$elemMatch;
        if (!event || (match.claim && typeof match.claim === 'string' && event.claim !== match.claim) ||
            (match.$and && event.retryAt && event.retryAt > new Date()) ||
            (match.attempts && (event.attempts ?? 0) < retryLimit)) return { modifiedCount: 0 };
        if (update.$pull) row[field] = [];
        for (const [name, value] of Object.entries(update.$set ?? {})) Object.assign(event, { [name.split('.').at(-1)!]: value });
        for (const name in update.$unset) Reflect.deleteProperty(event, name.split('.').at(-1)!);
        return { modifiedCount: 1 };
    });
    const mail = new Set<string>(), notices = new Set<string>();
    let failure = true;
    t.mock.method(EmailJob, 'updateOne', async ({ eventKey }: {eventKey: string}) => {
        if (failure && eventKey.startsWith('event0:')) throw Error('rejected');
        mail.add(eventKey);
    });
    t.mock.method(Notification, 'updateOne', async ({ eventKey }: {eventKey: string}) => {
        assert.ok(!notices.has(eventKey));
        notices.add(eventKey);
    });
    const warnings = t.mock.method(console, 'warn', () => {});
    const event = rows[0].queuedUpdates[0];
    const passes = Object.entries({
        milestones: publishMilestones, outbox: deliverPendingEmails, reservations: releaseExpiredStockReservations,
        assets: reapAssets, campaigns: dispatchCampaign, payments: reconcilePending, refunds: reconcileRefunds,
    }).map(([name,run]) => ({name,run,everyMs:60_000}));
    function start() {
        const control = { stopping:false };
        const workers = scheduleWorkers(passes, control);
        scope.run(control, () => passes.forEach(workers.tick));
        return workers;
    }
    const errors = t.mock.method(console, 'error', () => {});
    const pair = [start(), start()];
    await new Promise<void>(resolve => setImmediate(resolve));
    const draining = pair.map(worker => worker.stop());
    resume();
    await Promise.all(draining);
    // Refunds query signalled receipts first and fall back to a general sweep.
    for (const {name} of passes)
        assert.equal(reads.filter(item => item === name).length, name === 'refunds' ? 4 : 2, name);
    assert.equal(notices.size + mail.size, 0);
    const restarted = [start(), start()];
    await new Promise<void>(resolve => setImmediate(resolve));
    await Promise.all(restarted.map(worker => worker.stop()));
    assert.equal(errors.mock.callCount(), 0);
    for (let i = 1; i <= retryLimit; i++) {
        if (i > 1) await Promise.all([publishMilestones(), publishMilestones()]);
        assert.equal(event.attempts, i);
        assert.ok(event.retryAt! > new Date());
        event.retryAt = new Date(0);
    }
    await publishMilestones();
    assert.equal(warnings.mock.callCount(), 1, 'repeated notices are suppressed without skipping retries');
    assert.equal(mail.size, 50);
    assert.equal(notices.size, 51);
    assert.deepEqual(await outboxIncidents(), [{ id: '0', stream: 'orders', event: 'event0', attempts: retryLimit }]);
    await retryOutbox('0', 'orders', 'event0');
    await assert.rejects(retryOutbox('0', 'orders', 'event0'), { statusCode: 409 });
    failure = false;
    await publishMilestones();
    assert.equal(mail.size, 51);
    assert.deepEqual(await outboxIncidents(), []);
});
test('all 101 recipient alerts can be reached, including tied dates, and repeated reads preserve the timestamp', async t => {
    const { listNotifications, markNotificationRead } = await import('../controllers/notificationController');
    const { Types } = await import('mongoose');
    const createdAt = new Date();
    const notices = Array.from({ length: 101 }, (_, index) => ({
        _id: (101 - index).toString(16).padStart(24, '0'), recipientUserId: 'owner',
        orderId: String(new Types.ObjectId()), createdAt, readAt: undefined as Date | undefined,
    }));
    type Filter = { recipientUserId: string; _id: string };
    t.mock.method(Notification, 'countDocuments', (filter: Filter) =>
        notices.filter(row => row.recipientUserId === filter.recipientUserId && !row.readAt).length);
    t.mock.method(Notification, 'find', (filter: Filter & { $and?: [Filter, { $or: { _id?: { $lt: string } }[] }] }) => {
        const owner = filter.$and?.[0] ?? filter;
        const after = filter.$and?.[1].$or.at(-1)?._id?.$lt;
        return { select() { return this; }, sort() { return this; }, limit(size: number) {
            return { lean: () => notices.filter(row => row.recipientUserId === owner.recipientUserId &&
                (!after || row._id < String(after))).slice(0, size) };
        } };
    });
    const find = (filter: Filter) => notices.find(row => row._id === filter._id && row.recipientUserId === filter.recipientUserId);
    t.mock.method(Notification, 'findOne', find);
    t.mock.method(Notification, 'findOneAndUpdate', (where: Filter, update: { $set: { readAt: Date } }) => {
        const row = find(where);
        if (!row || row.readAt) return null;
        row.readAt = update.$set.readAt;
        return row;
    });
    async function call(id = '', user = 'owner', cursor?: string, role = 'customer') {
        let body;
        await (id ? markNotificationRead : listNotifications)({
            user: { _id: user, role }, params: { id }, query: cursor ? { cursor } : {},
        } as never, { json(result: unknown) { body = result; } } as never, err => { throw err; });
        return body as unknown as { unreadCount: number; data: { targetPath: string }[]; pagination: { nextCursor: string } };
    }
    assert.deepEqual((await call('', 'another')).data, []);
    const first = await call();
    assert.equal(first.unreadCount, 101);
    assert.equal(first.data[8].targetPath, '/account/orders/' + notices[8].orderId);
    assert.equal((await call('', 'owner', undefined, 'admin')).data[0].targetPath, '/admin/orders?q=' + notices[0].orderId);
    await assert.rejects(call('', 'another', first.pagination.nextCursor), /List changed/);
    const seen = [...first.data];
    let cursor = first.pagination.nextCursor;
    while (cursor) {
        const page = await call('', 'owner', cursor);
        seen.push(...page.data);
        cursor = page.pagination.nextCursor;
    }
    assert.equal(seen.length, 101);
    assert.equal(seen.at(-1)?.targetPath, '/account/orders/' + notices[100].orderId);
    const id = notices[100]._id;
    await assert.rejects(call(id, 'another'), /not found/);
    await Promise.all([call(id), call(id)]);
    const original = notices[100].readAt;
    await call(id);
    assert.equal(notices[100].readAt, original);
    assert.equal((await call()).unreadCount, 100);
    for (const item of notices.slice(0, 91)) await call(item._id);
    assert.equal((await call()).unreadCount, 9);
});
