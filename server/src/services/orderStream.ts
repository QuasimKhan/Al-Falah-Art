import type { RequestHandler, Response } from 'express';
import Order from '../models/Order';

// A single replica-set change stream per API process. No customer data leaves this service.
const listeners = new Map<Response, string>();
let active = false;
async function monitor() {
    if (active) return;
    active = true;
    const watch = () =>
        Order.db
            .getClient()
            .db(Order.db.name)
            .collection(Order.collection.name)
            .watch([{ $match: { operationType: { $in: ['insert', 'update', 'replace'] } } }], {
                fullDocument: 'updateLookup',
            });
    let cursor: ReturnType<typeof watch> | undefined;
    try {
        cursor = watch();
        for await (const event of cursor) {
            if (!('fullDocument' in event) || !event.fullDocument) continue;
            if (event.operationType === 'update') {
                const changed = Object.keys(event.updateDescription?.updatedFields ?? {});
                if (
                    !changed.some(
                        (key) =>
                            !['settlementRevision', 'queuedUpdates', 'pendingMilestones'].includes(key.split('.')[0]),
                    )
                )
                    continue;
            }
            const owner = String(event.fullDocument.userId);
            for (const [res, key] of listeners) {
                if (key !== 'admin' && key !== owner) continue;
                if (!res.write('data: updated\n\n')) res.end();
            }
            if (!listeners.size) break;
        }
    } catch {
        if (listeners.size) console.warn('[ORDER_STREAM] reconnecting via browser fallback');
    } finally {
        await cursor?.close().catch(() => {});
        active = false;
        for (const res of listeners.keys()) res.end();
    }
}
export const orderStream: RequestHandler = (req, res) => {
    const recipient = req.user!.role === 'admin' ? 'admin' : String(req.user!._id);
    res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no', 'Cache-Control': 'private, no-store' });
    res.write('retry: 4000\n\n');
    listeners.set(res, recipient);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 20000);
    const renew = setTimeout(() => res.end(), 300000);
    res.once('close', () => {
        listeners.delete(res);
        clearInterval(heartbeat);
        clearTimeout(renew);
    });
    void monitor().catch(() => res.end());
};
