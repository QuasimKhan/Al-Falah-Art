import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FormSchemaRenderer } from "../forms/FormSchemaRenderer.js";
import { changeInheritance, editLabel, hasLabel, labelText } from "./questionLabels.js";

const question = {
    key: "venue", type: "select", required: true, direction: "auto",
    label: { hi: "स्थान", ur: "جگہ" },
    options: [{ value: "home", label: { hi: "घर", en: "Home", ur: "گھر" } }],
};

test("changing one language keeps the other languages and the complete question", () => {
    assert.equal(labelText(question, "en"), "");
    assert(hasLabel(question));
    const edited = editLabel(question, "en", "Venue");
    assert.deepEqual(edited, { ...question, label: { ...question.label, en: "Venue" } });
    assert.deepEqual(editLabel(edited, "en", ""), question);
    for (const locale of ["en", "hi", "ur"]) {
        const html = renderToStaticMarkup(React.createElement(FormSchemaRenderer, { fields: [edited], locale }));
        assert(html.includes(edited.label[locale]));
        assert(html.includes(question.options[0].label[locale]));
    }
    const plain = { ...question, label: "Location" };
    assert.equal(editLabel(plain, "en", "Venue").label, "Venue");
    assert.deepEqual(editLabel(plain, "hi", "स्थान").label, { en: "Location", hi: "स्थान" });
    assert.equal(hasLabel({ label: { en: "  " } }), false);
});

test("an empty override is distinct from inheritance and cancelling preserves the draft", () => {
    const fields = [question];
    assert.equal(changeInheritance(fields, true, () => false), fields);
    assert.equal(changeInheritance(fields, true, () => true), undefined);
    assert.deepEqual(changeInheritance(undefined, false), []);
    assert.deepEqual(changeInheritance([], true, () => false), []);
});
