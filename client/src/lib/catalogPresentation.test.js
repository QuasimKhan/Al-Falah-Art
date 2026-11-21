import assert from "node:assert/strict";
import test from "node:test";
import { availabilityAction, collectionState, offerSummary, productOrderHref, sampleSelectionHref, SITE_VERSION } from "./catalogPresentation.js";

test("product and design selection keep the chosen reference through the order route", () => {
    assert.equal(productOrderHref("product-1"), "/enquiry?productId=product-1");
    assert.equal(sampleSelectionHref({ id: "sample-4", product: { id: "product-1" } }), "/enquiry?productId=product-1&designId=sample-4");
    assert.equal(sampleSelectionHref({ id: "sample-5", category: { slug: "wedding-cards" } }), "/catalog?category=wedding-cards&designId=sample-5");
});

test("availability action toggles visible and hidden catalog content", () => {
    assert.deepEqual(availabilityAction(true), { label: "Hide", nextValue: false });
    assert.deepEqual(availabilityAction(false), { label: "Show", nextValue: true });
});

test("empty, loading, error and populated catalog states are distinct", () => {
    assert.equal(collectionState(undefined, true, false), "loading");
    assert.equal(collectionState(undefined, false, true), "error");
    assert.equal(collectionState([], false, false), "empty");
    assert.equal(collectionState(["item"], false, false), "items");
});

test("offer coupon message and footer release badge use the storefront format", () => {
    assert.equal(offerSummary({ code: "EID15", discountType: "percentage", discountPercent: 15 }), "EID15 · 15% off");
    assert.equal(offerSummary({ code: "SAVE50", discountType: "fixed", discountPaise: 5000 }), "SAVE50 · ₹50.00 off");
    assert.equal(SITE_VERSION, "v1.0.0");
});
