import assert from "node:assert/strict";
import test from "node:test";
import { renderDocument } from "./ssrDocument.js";

test("renders crawlable metadata and product content before hydration", () => {
    const template = '<html><head><meta name="description" content="default"><title>Default</title></head><body><div id="root"></div></body></html>';
    const html = renderDocument(template, {
        title: "Wedding cards",
        description: "Made for your day",
        canonicalUrl: "https://example.test/products/wedding-card",
        initialData: { product: { name: "Wedding card" } },
        contentHtml: "<h1>Wedding card</h1>",
    });
    assert.match(html, /<title>Wedding cards<\/title>/);
    assert.match(html, /<meta name="description" content="Made for your day" \/>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/example\.test\/products\/wedding-card" \/>/);
    assert.match(html, /<div id="root"><h1>Wedding card<\/h1><\/div>/);
    assert.equal((html.match(/name="description"/g) ?? []).length, 1);
});

test("escapes server data before embedding it in the HTML document", () => {
    const html = renderDocument('<head><title>Default</title></head><div id="root"></div>', {
        title: "<script>alert(1)</script>",
        description: "\"quoted\" & safe",
        canonicalUrl: "https://example.test/",
        initialData: { value: "</script><script>alert(1)</script>" },
        contentHtml: "<h1>Safe</h1>",
    });
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(html, /\\u003c\/script>/);
    assert.equal((html.match(/<script>/g) ?? []).length, 1);
});

test("preserves dollar signs and punctuation in shop copy and hydration data", () => {
    const text = "Design $& print · $' · $$";
    const html = renderDocument('<head><title>Default</title></head><div id="root"></div>', {
        title: text,
        description: text,
        initialData: { text },
        contentHtml: "<p>" + text + "</p>",
    });
    assert.ok(html.includes(JSON.stringify({ text })));
    assert.ok(html.includes("<p>" + text + "</p>"));
    assert.ok(html.includes("Design $&amp; print · $&#39; · $$"));
});
