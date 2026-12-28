import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { answerIssues } from "../../../../shared/fieldIssues.mjs";
import { compatibleAnswers, FormSchemaRenderer, focusIssue } from "./FormSchemaRenderer.js";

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
test("changed forms retain compatible text, number and explicit no answers", () => {
    const before = [{ key: "message", type: "text" }, { key: "paid", type: "checkbox" },
        { key: "copies", type: "number" }, { key: "delivery", type: "select" }, { key: "old", type: "text" }];
    const after = [{ ...before[0], required: true }, before[1], before[2],
        { ...before[3], options: [{ value: "pickup" }] }, { key: "old", type: "date" }];
    assert.deepEqual(compatibleAnswers(before, after, {
        message: "Hello", paid: false, copies: 0, delivery: "courier", old: "text", removed: true,
    }), { message: "Hello", paid: false, copies: 0 });
});
test("typed answers respect text bounds, leap days, removed options and an explicit no", () => {
    const fields = [
        { key: "title", type: "text", label: "Title", minLength: 3, maxLength: 8, required: true },
        { key: "paid", type: "checkbox", label: "Paid", required: true },
        { key: "copies", type: "number", label: "Copies", minimum: 0, required: true },
        { key: "date", type: "date", label: "Date" },
        { key: "delivery", type: "select", label: "Delivery", options: [{ value: "pickup", label: "Pickup" }] },
    ];
    const values = { title: "ABC", copies: 0, paid: false, date: "2028-02-29", delivery: "pickup" };
    assert.deepEqual(answerIssues(fields, values), {});
    const errors = answerIssues(fields, { ...values, title: "   ", paid: undefined, date: "2027-02-29", delivery: "removed" });
    assert.deepEqual(Object.keys(errors), ["custom-title", "custom-paid", "custom-date", "custom-delivery"]);
    const html = renderToStaticMarkup(React.createElement(FormSchemaRenderer, { fields, values }));
    assert.match(html, /minLength="3" maxLength="8"/i);
    assert.match(html, /<option value="false" selected="">No/);
    let active;
    const details = {};
    const elements = ["custom-copies", "custom-title", "custom-paid"].map(id => ({
        id, closest: () => details, focus: () => { active = id; },
    }));
    focusIssue({ elements }, errors);
    assert.equal(active, "custom-title");
    assert.equal(details.open, true);
    assert.equal(values.copies, 0);
});
