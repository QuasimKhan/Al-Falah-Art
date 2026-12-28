import assert from "node:assert/strict";
import test from "node:test";
import { forgetReference, pendingReference, reserveReference, recordCounterPayment, submitOrderOnce } from "./submissionReference.js";

function store() {
    const entries = new Map();
    return {
        entries, getItem: k => entries.get(k) ?? null, setItem: (k, v) => entries.set(k, v),
        removeItem: k => entries.delete(k),
    };
}

test("a lost counter receipt response survives remount until a separate payment is confirmed", async () => {
    const browser = store();
    const saved = new Map();
    const api = {
        get: async (_, config) => ({ data: { data: saved.get(config.headers["Idempotency-Key"]) ?? null } }),
        post: async (_, body, config) => {
            const key = config.headers["Idempotency-Key"];
            const data = { ...body, id: "payment-" + saved.size };
            saved.set(key, data);
            if (saved.size === 1) throw Error("lost response");
            return { data: { data } };
        },
    };
    const body = { amountPaise: 20000, method: "cash" };
    const pay = () => recordCounterPayment(api, { ...browser }, "order-a", body);
    await assert.rejects(pay(), /lost response/);
    const key = pendingReference(browser, "counter:order-a");
    assert.ok(key);
    assert.equal(pendingReference(browser, "counter:order-b"), null);
    assert.equal((await pay()).id, "payment-0");
    await assert.rejects(recordCounterPayment(api, browser, "order-a", { ...body, amountPaise: 30000 }), /different/);
    const due = () => 100000 - Array.from(saved.values()).reduce((sum, p) => sum + p.amountPaise, 0);
    assert.equal(due(), 80000);
    forgetReference(browser, "counter:order-a", key);
    assert.equal((await pay()).id, "payment-1");
    assert.equal(due(), 60000);
    assert.notEqual(pendingReference(browser, "counter:order-a"), key);
    assert.deepEqual(Object.keys(JSON.parse([...browser.entries.values()][0])), ["key", "expires"]);
});

test("lost lookup, unsupported storage and expired references cannot silently reuse stale state", async () => {
    const browser = store();
    const key = reserveReference(browser, "counter:order-a");
    const api = { get: async () => { throw Error("offline"); }, post: () => assert.fail() };
    await assert.rejects(recordCounterPayment(api, browser, "order-a", {}), /offline/);
    assert.equal(pendingReference(browser, "counter:order-a"), key);
    assert.equal(pendingReference(browser, "counter:order-a", Date.now() + 86400001), null);
    assert.throws(() => reserveReference(undefined, "any"), /storage/);
});

test("a lost upload response restores an order without sending files twice or persisting its contents", async () => {
    const browser = store(), saved = new Map();
    const form = new FormData();
    form.append("contactName", "Private Person");
    form.append("attachments", new Blob(["secret artwork"]), "private-name.pdf");
    const api = {
        post: async (_, data, config) => {
            const key = config.headers["Idempotency-Key"];
            saved.set(key, { id: "order-" + saved.size, orderNumber: "1", state: "PENDING_ADVANCE" });
            throw Error("response lost");
        },
        get: async (_, config) => ({ data: { data: saved.get(config.headers["Idempotency-Key"]) ?? null } }),
    };
    await assert.rejects(submitOrderOnce(api, browser, "order:product", form), /lost/);
    const serialized = JSON.stringify([...browser.entries]);
    assert.doesNotMatch(serialized, /Person|artwork|private-name|contactName|attachments|PENDING_ADVANCE/);
    const retry = new FormData();
    retry.append("attachments", new Blob(["secret artwork"]), "new-name.pdf");
    const result = await submitOrderOnce(api, { ...browser }, "order:product", retry);
    assert.equal(result.recovered, true);
    assert.equal(result.order.id, "order-0");
    assert.equal(saved.size, 1);
    forgetReference(browser, "order:product", result.key);
    await assert.rejects(submitOrderOnce(api, browser, "order:product", retry), /lost/);
    assert.equal(saved.size, 2);
});
