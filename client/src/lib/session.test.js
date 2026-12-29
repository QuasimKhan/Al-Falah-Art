import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import { QueryClient } from "@tanstack/react-query";

async function withStore(run) {
    const vite = await createServer({ configFile: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
    try {
        const store = await vite.ssrLoadModule("/src/store/useAuthStore.ts");
        const cache = new QueryClient();
        const close = store.bindSessionCache(cache);
        try { await run(store.useAuthStore, cache, vite); }
        finally { close(); cache.clear(); }
    } finally { await vite.close(); }
}

test("valid and repeated logout clear the cache, cleanup retries cannot remove a new identity", () =>
    withStore(async (store, cache) => {
        const key = ["private"];
        cache.setQueryData(key, "private");
        store.setState({ user: { id: "a" }, isLoading: false, isAuthenticated: true });
        await store.getState().logout({ post: async () => { throw { isAxiosError: true, response: { status: 403 } }; } });
        assert.equal(store.getState().user.id, "a");
        assert.equal(cache.getQueryData(key), "private");
        const api = { post: async (_, body) => {
            if (!body) throw { isAxiosError: true, response: { status: 503, data: { code: "CLEANUP_PENDING", cleanup: "proof" } } };
            assert.deepEqual(body, { cleanup: "proof" });
        } };
        await store.getState().logout(api);
        assert.equal(store.getState().user, null);
        assert.equal(cache.getQueryData(key), undefined);
        store.setState({ user: { id: "b" }, isAuthenticated: true });
        await store.getState().retryCleanup();
        assert.equal(store.getState().user.id, "b");
        for (let i = 0; i < 2; i++) {
            cache.setQueryData(key, "personal");
            await store.getState().logout({ post: async () => ({}) });
            assert.equal(store.getState().user, null);
            assert.equal(cache.getQueryData(key), undefined);
        }
    }));

test("offline checks retain identity, CSRF rotation refreshes once, and expiry clears only private data", () =>
    withStore(async (store, cache, vite) => {
        const { apiClient } = await vite.ssrLoadModule("/src/lib/axios.ts");
        globalThis.window = { location: { href: "https://shop.test/enquiry" } };
        globalThis.document = { cookie: "" };
        try {
            const fail = (config, status, code) => { throw { isAxiosError: true, config, response: { status, data: { code } } }; };
            const check = () => store.getState().checkAuth(apiClient);
            apiClient.defaults.adapter = config => fail(config, 401, "AUTH_REQUIRED");
            await check();
            assert.equal(store.getState().session, "guest");
            assert.equal(store.getState().notice, "");
            let reads = 0, writes = 0;
            let token = "first", failure = "CSRF_MISMATCH";
            const transport = async config => {
                if (config.url === "/v1/auth/me") {
                    reads++;
                    return { config, data: { data: { id: "owner", role: "customer", csrfToken: token } } };
                }
                writes++;
                if (failure) fail(config, failure === "AUTH_REQUIRED" ? 401 : 403, failure);
                assert.equal(config.headers.get("X-CSRF-Token"), token);
                return { config, data: {} };
            };
            apiClient.defaults.adapter = transport;
            await check();
            const key = ["catalog-product", "one"];
            cache.setQueryData(key, "mounted");
            cache.setQueryData(["private"], "secret");
            apiClient.defaults.adapter = async () => { throw Error("timeout"); };
            await check();
            assert.equal(store.getState().user.id, "owner");
            assert.equal(store.getState().session, "offline");
            apiClient.defaults.adapter = transport;
            token = "second";
            const draft = new FormData();
            draft.set("text", "my unfinished design");
            const submit = () => apiClient.post("/v1/orders", draft);
            await assert.rejects(submit());
            assert.equal(reads, 2);
            assert.equal(writes, 1);
            assert.equal(store.getState().accountGeneration, 0);
            assert.equal(draft.get("text"), "my unfinished design");
            failure = "";
            await submit();
            assert.equal(writes, 2);
            failure = "FORBIDDEN";
            await assert.rejects(submit());
            assert.equal(store.getState().session, "active");
            assert.equal(reads, 2);
            failure = "AUTH_REQUIRED";
            await assert.rejects(submit());
            assert.equal(store.getState().session, "expired");
            assert.equal(store.getState().user, null);
            assert.equal(cache.getQueryData(["private"]), undefined);
            assert.equal(cache.getQueryData(key), "mounted");
            assert.equal(writes, 4);
        } finally {
            delete globalThis.document;
            delete globalThis.window;
        }
    }));

test("offline Admin submits settle without replay, and permanent errors stop polling", () =>
    withStore(async (_, __, vite) => {
        const { MutationObserver, onlineManager } = await import("@tanstack/react-query");
        const { createAppQueryClient } = await vite.ssrLoadModule("/src/lib/queryClient.ts");
        const { apiClient } = await vite.ssrLoadModule("/src/lib/axios.ts");
        const { pollEvery, retryRead } = await vite.ssrLoadModule("/src/lib/requestPolicy.ts");
        const client = createAppQueryClient();
        client.mount();
        const previous = Object.getOwnPropertyDescriptor(navigator, "onLine");
        let sends = 0;
        const observer = new MutationObserver(client, {
            mutationFn: () => apiClient.post("/fixture", {}, {
                adapter: async config => { sends++; return { status: 200, data: {}, headers: {}, config }; },
            }),
        });
        try {
            Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
            onlineManager.setOnline(false);
            const pending = assert.rejects(observer.mutate(), /offline/);
            await new Promise(resolve => setImmediate(resolve));
            assert.equal(observer.getCurrentResult().isPaused, false);
            await pending;
            assert.equal(observer.getCurrentResult().isPending, false);
            Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
            onlineManager.setOnline(true);
            await client.resumePausedMutations();
            assert.equal(sends, 0);
            await observer.mutate();
            assert.equal(sends, 1);
            const interval = pollEvery(4500);
            for (const status of [400, 401, 403, 404, 410, 422]) {
                const error = { isAxiosError: true, response: { status } };
                assert.equal(interval({ state: { error } }), false);
                assert.equal(retryRead(0, error), false);
            }
            const limited = { isAxiosError: true, response: { status: 429 } };
            assert.equal(interval({state:{error:limited}}), 60000);
            assert.equal(retryRead(0, {isAxiosError:true,code:"ECONNABORTED"}), false);
            assert.equal(interval({state:{error:null}}), 4500);
        } finally {
            if (previous) Object.defineProperty(navigator, "onLine", previous);
            else delete navigator.onLine;
            onlineManager.setOnline(true);
            client.unmount();
            client.clear();
        }
    }));
