// Smoke-test the exact artifact without access to project files or node_modules.
import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "node:http";
import { once } from "node:events";

const output = ".vercel/output";
const files = await readdir(output + "/static");
assert.ok(files.includes("assets") && !files.includes("index.html") && !files.includes("server"));
const config = JSON.parse(await readFile(output + "/config.json", "utf8"));
assert.equal(config.routes.at(-1).dest, "/render");
const root = await mkdtemp(join(tmpdir(), "studio-function-"));
const request = globalThis.fetch;
const api = new URL(process.env.VITE_API_URL).origin;
const web = new URL(process.env.PUBLIC_URL || "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL).origin;
const category = { id: "a".repeat(24), name: "Cards", slug: "cards", formSchema: [] };
const product = { id: "b".repeat(24), name: "Invitation", slug: "invitation", category,
    description: "Printed invitation", pricingSlabs: [{ minQty: 1, unitPricePaise: 100 }], variants: [], gallery: [] };
const catalog = new Map([["categories", [category]], ["products", [product]], ["products/invitation", product],
    ["offers", { shop: { name: "Studio", phone: "9876543210" }, offers: [] }]]);
let down = false, server;
try {
    await cp(output + "/functions/render.func", root, { recursive: true });
    const { handler } = JSON.parse(await readFile(join(root, ".vc-config.json"), "utf8"));
    globalThis.fetch = async url => {
        if (down) throw Error("API unavailable");
        const parsed = new URL(url);
        assert.equal(parsed.origin, api);
        const path = parsed.pathname.replace(/^\/api\/v1\/catalog\//, "");
        return catalog.has(path) ? Response.json({ data: catalog.get(path), pagination: { hasMore: false } })
            : new Response(null, { status: 404 });
    };
    const { default: respond } = await import(pathToFileURL(join(root, handler)).href);
    server = createServer(respond).listen(0, "127.0.0.1");
    await once(server, "listening");
    async function check(path, status, contains) {
        const res = await request("http://127.0.0.1:" + server.address().port + path, { redirect: "manual" });
        assert.equal(res.status, status, path);
        assert.ok((await res.text()).includes(contains), path + " missing " + contains);
    }
    for (const path of ["/", "/catalog", "/about", "/products/invitation"]) await check(path, 200, "<h1");
    await check("/products/missing", 404, "noindex");
    await check("/sitemap.xml", 200, web + "/products/invitation");
    down = true;
    await check("/catalog", 503, 'id="root"');
    await check("/robots.txt", 200, web + "/sitemap.xml");
    for (const path of ["/admin/login", "/account/orders", "/enquiry", "/track/test"]) await check(path, 200, "noindex");
    console.log("Isolated Vercel artifact passed");
} finally {
    globalThis.fetch = request;
    server?.close();
    await rm(root, { recursive: true, force: true });
}
