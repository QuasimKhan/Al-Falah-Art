import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

test("directional fields render an RTL control while preserving Unicode text", async () => {
    const vite = await createServer({
        configFile: false,
        root: process.cwd(),
        plugins: [react()],
        server: { middlewareMode: true },
        appType: "custom",
        logLevel: "silent",
    });
    try {
        const { DirectionalTextarea } = await vite.ssrLoadModule("/src/components/forms/DirectionalInput.tsx");
        const html = renderToStaticMarkup(createElement(DirectionalTextarea, {
            label: "Venue",
            direction: "rtl",
            registration: { name: "venue", onChange: () => undefined, onBlur: () => undefined, ref: () => undefined },
            defaultValue: "گاؤں کا گھر / हिंदी",
        }));
        assert.match(html, /aria-label="Venue text direction"/);
        assert.match(html, /<textarea[^>]*dir="rtl"/);
        assert.match(html, /گاؤں کا گھر \/ हिंदी/);
    } finally {
        await vite.close();
    }
});
