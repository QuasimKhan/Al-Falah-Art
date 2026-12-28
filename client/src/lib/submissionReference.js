// References are opaque and scoped to this browser tab. Never persist the
// payment amount, request payload, fingerprint, artwork or an access link.
const ttl = 24 * 60 * 60 * 1000;
const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const name = scope => "afa:attempt:v1:" + scope;

export function pendingReference(storage, scope, now = Date.now()) {
    try {
        const raw = storage?.getItem(name(scope));
        if (!raw) return null;
        const item = JSON.parse(raw);
        if (valid.test(item?.key) && Number.isSafeInteger(item.expires) &&
            item.expires > now && item.expires <= now + ttl) return item.key;
        storage.removeItem(name(scope));
    } catch {
        // reserveReference performs a mandatory write/read check before sending.
    }
    return null;
}

export function reserveReference(storage, scope, now = Date.now()) {
    const pending = pendingReference(storage, scope, now);
    if (pending) return pending;
    const key = crypto.randomUUID();
    try {
        storage?.setItem(name(scope), JSON.stringify({ key, expires: now + ttl }));
    } catch {
        // Do not post an attempt that cannot be recovered after reload.
    }
    if (pendingReference(storage, scope, now) !== key)
        throw Error("Enable session storage to protect against duplicate submissions. Nothing has been sent.");
    return key;
}

export function forgetReference(storage, scope, key) {
    if (pendingReference(storage, scope) === key) storage.removeItem(name(scope));
}

export async function recoverReference(api, path, key) {
    const response = await api.get(path, { headers: { "Idempotency-Key": key } });
    const data = response.data?.data;
    if (data === null || (data && typeof data.id === "string" && data.id)) return data;
    throw Error("Could not check the previous submission. Retry the check.");
}

export async function recordCounterPayment(api, storage, orderId, body) {
    const scope = "counter:" + orderId;
    const path = "/v1/admin/orders/" + orderId + "/payments/offline";
    const pending = pendingReference(storage, scope);
    const key = pending || reserveReference(storage, scope);
    if (pending) {
        const prior = await recoverReference(api, path, key);
        if (prior) {
            if (prior.amountPaise !== body.amountPaise || prior.method !== body.method)
                throw Error("This reference already has a different receipt. Check the previous payment.");
            return prior;
        }
    }
    const response = await api.post(path, body, { headers: { "Idempotency-Key": key } });
    return response.data.data;
}

export async function submitOrderOnce(api, storage, scope, form, onUploadProgress) {
    const pending = pendingReference(storage, scope);
    const key = pending || reserveReference(storage, scope);
    if (pending) {
        const prior = await recoverReference(api, "/v1/orders/submission", pending);
        if (prior) return { recovered: true, order: prior, key };
    }
    const response = await api.post("/v1/orders", form, {
        headers: { "Idempotency-Key": key }, onUploadProgress,
    });
    const order = response.data?.data;
    if (!order?.id) throw Error("Check the order status before submitting again.");
    forgetReference(storage, scope, key);
    return { recovered: false, order, key };
}
