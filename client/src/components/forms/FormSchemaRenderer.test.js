import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FormSchemaRenderer } from "./FormSchemaRenderer.js";

test("renderer outputs only configured controls with labels and direction", () => {
    const html = renderToStaticMarkup(React.createElement(FormSchemaRenderer, {
        locale: "ur",
        fields: [
            { key: "message", label: { en: "Message", ur: "پیغام" }, type: "textarea", direction: "rtl", required: true },
            { key: "event", label: "Event", type: "select", options: [{ value: "nikah", label: "Nikah" }] },
            { key: "gift", label: "Gift", type: "checkbox" },
        ],
        values: { message: "دعوت" },
    }));
    assert.match(html, /پیغام/);
    assert.match(html, /dir="rtl"/);
    assert.match(html, /textarea/);
    assert.match(html, /<select/);
    assert.match(html, /type="checkbox"/);
    assert.match(html, /required=""/);
});

test("renderer exposes field errors to assistive technology", () => {
    const html = renderToStaticMarkup(React.createElement(FormSchemaRenderer, {
        fields: [{ key: "venue", label: "Venue", type: "text" }],
        errors: { venue: "This field is required." },
    }));
    assert.match(html, /aria-invalid="true"/);
    assert.match(html, /role="alert"/);
    assert.match(html, /This field is required\./);
});
