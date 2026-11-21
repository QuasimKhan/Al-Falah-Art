import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

test("server rendering includes the preloaded catalog product before browser hydration", async () => {
    const vite = await createServer({
        configFile: false,
        root: process.cwd(),
        plugins: [react()],
        server: { middlewareMode: true },
        appType: "custom",
        logLevel: "silent",
    });
    try {
        const { render } = await vite.ssrLoadModule("/src/entry-server.tsx");
        const result = render("/products/wedding-card", {
            product: {
                slug: "wedding-card",
                value: {
                    id: "product-1",
                    name: "Wedding Card",
                    description: "Printed invitation made for your day.",
                    sizeLabel: "Classic folded card",
                    category: { name: "Wedding Cards" },
                    pricingSlabs: [{ minQty: 100, maxQty: null, unitPricePaise: 1250 }],
                },
            },
        });
        assert.match(result.html, /<h1[^>]*>Wedding Card<\/h1>/);
        assert.match(result.html, /Printed invitation made for your day\./);
        assert.match(result.html, /Classic folded card/);
        assert.match(result.html, /Wedding Cards/);
    } finally {
        await vite.close();
    }
});
