import assert from "node:assert/strict";
import test from "node:test";
import { adminOptions, listKey, requestAdminPage } from "./adminPages.js";

test("dependent choices reach the last product and searches have separate cache histories", async () => {
    const rows = Array.from({ length: 237 }, (_, index) => ({ _id: String(index) }));
    const api = { get: async (_, { params }) => {
        const start = Number(params.cursor ?? 0);
        const end = start + params.limit;
        return { data: { data: rows.slice(start, end), pagination: {
            nextCursor: String(end), hasMore: end < rows.length,
        } } };
    } };
    const options = await adminOptions(api, "/products");
    assert.deepEqual(options, rows);
    assert.equal(options.at(-1)._id, "236");
    const key = (q, visibility) => listKey("admin-products", { q, visibility });
    assert.notDeepEqual(key("a", "hidden"), key("b", "hidden"));
    assert.notDeepEqual(key("a", "visible"), key("a", "hidden"));
});

test("selectors reject partial options and stop on repeated cursors", async () => {
    const broken = { get: async () => ({ data: { data: [], pagination: { hasMore: true, nextCursor: "same" } } }) };
    await assert.rejects(adminOptions(broken, "/inventory"), /continued/);
    await assert.rejects(requestAdminPage({ get: async () => { throw Error("retry"); } }, "/inventory", {}), /retry/);
    assert.deepEqual(await adminOptions({ get: async () => ({ data: { data: [] } }) }, "/items"), []);
});
