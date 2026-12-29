import test from "node:test";
import assert from "node:assert/strict";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { refreshViews, watchOrders } from "./refresh.js";

test("a price save, settings change and counter receipt refresh related views without a stream", async () => {
    const cache = new QueryClient({ defaultOptions: { queries: { staleTime: 60000 } } });
    const cases = { reconnect: ["admin-products", "admin-categories", "admin-templates", "admin-site-settings",
        "admin-inventory", "admin-coupons", "stock-history", "operations", "admin-metrics", "admin-orders",
        "admin-export", "admin-customers", "admin-customer", "admin-enquiries", "admin-enquiry", "mail-status",
        "counter-receipt", "notifications", "my-orders", "order", "order-proofs", "track-order", "customer-profile",
        "quote", "catalog-product", "catalog-products", "catalog-product-templates", "catalog-categories",
        "storefront-content", "catalog-sample"], catalog: ["quote", "catalog-product", "catalog-products", "admin-inventory"],
        settings: ["quote", "storefront-content", "admin-coupons"], orders: ["admin-metrics", "admin-customer",
            "admin-customers", "admin-orders", "notifications", "my-orders", "operations"] };
    for (const [area, names] of Object.entries(cases)) {
        for (const name of names) cache.setQueryData([name, "buyer"], 1);
        cache.setQueryData(["my-orders", "other"], 1);
        cache.setQueryData(["order-submission", "buyer"], "retained");
        await refreshViews(cache, area, "buyer");
        for (const name of names) {
            assert.equal(await cache.fetchQuery({ queryKey: [name, "buyer"], queryFn: () => 2 }), 2);
        }
        assert.equal(cache.getQueryState(["my-orders", "other"]).isInvalidated, false);
        assert.equal(cache.getQueryData(["order-submission", "buyer"]), "retained");
    }
    cache.clear();
});

test("disabled streams fall back to visible polling and recovery clears the single timer", () => {
    let poll, tick, refreshes = 0, source;
    const browser = { document: { hidden: false }, navigator: { onLine: true },
        setInterval(fn, ms) { assert.equal(ms, 30000); assert.equal(poll, undefined); poll = fn; return 1; },
        clearInterval() { poll = undefined; }, setTimeout(fn) { tick = fn; return 2; },
        clearTimeout() { tick = undefined; } };
    const start = () => watchOrders(browser, "/events", () => refreshes++);
    const stop = start();
    poll(); tick();
    assert.equal(refreshes, 1);
    stop();
    assert.equal(poll, undefined);
    browser.EventSource = class { constructor() { source = this; } close() {} };
    const close = start();
    source.onopen(); tick();
    assert.equal(poll, undefined);
    source.onerror(); source.onerror(); poll(); tick();
    assert.equal(refreshes, 3);
    close();
    assert.equal(poll, undefined);
});

test("a slow pre-save snapshot cannot overwrite a successful settings save", async () => {
    const cache = new QueryClient({defaultOptions:{queries:{staleTime:60000}}});
    const key = ["admin-site-settings"];
    const old = Promise.withResolvers();
    let reads = 0;
    cache.setQueryData(key, "old");
    const observer = new QueryObserver(cache, { queryKey: key, queryFn: () => ++reads === 1 ? old.promise : "saved" });
    const stop = observer.subscribe(() => {});
    try {
        const pending = observer.refetch();
        cache.setQueryData(key, "saved");
        const refresh = refreshViews(cache, "settings");
        old.resolve("old");
        await Promise.all([pending, refresh]);
        assert.equal(reads, 2);
        assert.equal(cache.getQueryData(key), "saved");
    } finally { stop(); cache.clear(); }
});

test("live updates and reconnect do not restart terminal detail polls", async () => {
    const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    for (const key of ["order", "order-proofs", "track-order", "admin-enquiry"]) {
        const queryKey = [key,"missing"];
        let calls = 0;
        const observer = new QueryObserver(cache, { queryKey, queryFn: async () => {
            calls++;
            throw Object.assign(Error("missing"), { response: { status: 404 } });
        } });
        const stop = observer.subscribe(() => {});
        await observer.refetch();
        await refreshViews(cache, "orders");
        await refreshViews(cache, "reconnect");
        assert.equal(calls, 1, key);
        stop();
    }
    cache.clear();
});
