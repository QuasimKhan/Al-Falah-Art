import assert from "node:assert/strict";
import test from "node:test";
import { parsePricingSlabs } from "./pricingSlabs.js";

test("converts ordered rupee tiers to integer paise and supports an open-ended final tier", () => {
    assert.deepEqual(parsePricingSlabs([
        { minQty: "100", maxQty: "199", unitPriceRupees: "12.50" },
        { minQty: "200", maxQty: "", unitPriceRupees: "10.25" },
    ]), [
        { minQty: 100, maxQty: 199, unitPricePaise: 1250 },
        { minQty: 200, maxQty: null, unitPricePaise: 1025 },
    ]);
});

test("rejects overlapping, unordered, malformed, and non-final open-ended tiers", () => {
    assert.equal(parsePricingSlabs([{ minQty: "1", maxQty: "100", unitPriceRupees: "1" }, { minQty: "100", maxQty: "", unitPriceRupees: "1" }]), null);
    assert.equal(parsePricingSlabs([{ minQty: "200", maxQty: "", unitPriceRupees: "1" }, { minQty: "300", maxQty: "", unitPriceRupees: "1" }]), null);
    assert.equal(parsePricingSlabs([{ minQty: "bad", maxQty: "", unitPriceRupees: "1" }]), null);
});

test("an empty unit price does not silently make printing free", () => {
    assert.equal(parsePricingSlabs([{ minQty: "1", maxQty: "", unitPriceRupees: "" }]), null);
});
