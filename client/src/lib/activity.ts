import { apiClient, apiBase } from './axios';
type Action =
    | 'page_view'
    | 'product_view'
    | 'search_query'
    | 'add_to_cart'
    | 'remove_from_cart'
    | 'promo_impression'
    | 'promo_click'
    | 'promo_dismiss'
    | 'checkout_started'
    | 'payment_initiated'
    | 'payment_succeeded'
    | 'payment_failed'
    | 'review_submitted'
    | 'whatsapp_click';
type EventRow = { name: Action; productId?: string; promoId?: string; term?: string; resultCount?: number };
export interface BatchBuffer {
    push: (row: EventRow) => void;
    take: () => EventRow[];
}
const events: EventRow[] = [];
const buffer: BatchBuffer = {
    push: (row) => {
        if (events.length < 20) events.push(row);
    },
    take: () => events.splice(0, 20),
};
let sessionId = '',
    timer: number | undefined;
export function flush(leaving = false) {
    clearTimeout(timer);
    timer = undefined;
    const rows = buffer.take();
    if (!rows.length) return;
    const batch = { sessionId, events: rows };
    if (leaving && navigator.sendBeacon && apiBase.startsWith('/')) {
        try {
            if (
                navigator.sendBeacon(
                    apiBase + '/v1/events/batch',
                    new Blob([JSON.stringify(batch)], { type: 'application/json' }),
                )
            )
                return;
        } catch {
            /* best effort */
        }
    }
    void apiClient.post('/v1/events/batch', batch, { timeout: 5000 }).catch(() => {});
}
export function track(name: Action, fields: Omit<EventRow, 'name'> = {}) {
    if (typeof window === 'undefined' || !crypto.randomUUID || navigator.doNotTrack === '1') return;
    sessionId ||= crypto.randomUUID();
    buffer.push({ name, ...fields });
    timer ??= window.setTimeout(() => flush(), 4000);
    if (events.length === 20) flush();
}
