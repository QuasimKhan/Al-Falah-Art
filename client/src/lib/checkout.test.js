import assert from "node:assert/strict";
import test from "node:test";
import { loadCheckout, runCheckout } from "./checkout.js";

test("lazy checkout blocks attempts until ready, retries and serializes dismissal and verification", async () => {
    let script, modal, opens = 0, attempts = 0, removals = 0, checks = 0;
    const host = {};
    const page = { createElement: () => ({ remove: () => removals++ }), head: { appendChild(s) { script = s; } } };
    const options = {
        scope: "first",
        loader: () => loadCheckout(host, page, 30),
        prepare: async () => {
            attempts++;
            return { orderId: "one", keyId: "fixture", currency: "INR", amount: 5000 };
        },
        verify: async () => { checks++; return "Checking payment"; },
    };
    const blocked = runCheckout(options);
    script.onerror();
    await assert.rejects(blocked, /could not load/);
    await assert.rejects(runCheckout(options), /could not load/);
    assert.equal(removals, 2);
    assert.equal(attempts, 0);
    const first = runCheckout(options);
    assert.equal(runCheckout(options), first);
    await assert.rejects(runCheckout({ ...options, scope: "other" }), /open checkout/);
    host.Razorpay = class {
        constructor(params) { modal = params; }
        on() {}
        open() { opens++; }
    };
    script.onload();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(opens, 1);
    assert.equal(attempts, 1);
    modal.modal.ondismiss();
    assert.equal(await first, "Checkout closed.");
    const second = runCheckout(options);
    await new Promise(resolve => setImmediate(resolve));
    modal.handler({});
    modal.handler({});
    modal.modal.ondismiss();
    assert.equal(await second, "Checking payment");
    assert.equal(checks, 1);
    assert.equal(opens, 2);
    await assert.rejects(runCheckout({ ...options, prepare: async () => { throw Error("No longer due"); } }));
    assert.equal(opens, 2);
});

test("a silent checkout releases the lock, rechecks status and ignores late callbacks", async () => {
    let hooks, failure, closes = 0, refreshes = 0, verifications = 0;
    const options = {
        scope: "missing", timeout: 20,
        loader: async () => class {
            constructor(config) { hooks = config; }
            on(_, callback) { failure = callback; }
            open() { failure(); }
            close() { closes++; hooks.modal.ondismiss(); }
        },
        prepare: async () => ({ orderId: "one", keyId: "test", currency: "INR", amount: 100 }),
        verify: async () => { verifications++; },
        onInterrupted: async () => { refreshes++; },
    };
    assert.match(await runCheckout(options), /timed out/);
    assert.equal(closes, 1);
    assert.equal(refreshes, 1);
    const expired = hooks;
    const next = runCheckout({ ...options, scope: "next", timeout: 1000 });
    await new Promise(resolve => setImmediate(resolve));
    expired.handler({});
    expired.modal.ondismiss();
    hooks.modal.ondismiss();
    assert.match(await next, /failed/);
    assert.equal(verifications, 0);
});
