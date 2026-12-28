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

test("converts legacy prices at the same decimal boundary as the quote", () => {
    const tier = (unitPriceRupees) => parsePricingSlabs([{ minQty: "1", maxQty: "", unitPriceRupees }]);
    assert.equal(tier("1.005")[0].unitPricePaise, 101);
    assert.equal(tier("0.29")[0].unitPricePaise, 29);
    assert.equal(tier("1e-6")[0].unitPricePaise, 0);
    assert.equal(tier("1e14"), null);
    assert.equal(tier("-1"), null);
});
test("tier limits and inclusive endpoints match the variant editor and API", () => {
    const tier = (start, end = "") => ({ minQty: String(start), maxQty: String(end), unitPriceRupees: "2" });
    const rows = count => Array.from({ length: count }, (_, i) => tier(i + 2, i + 2));
    for (const n of [11, 50]) assert.equal(parsePricingSlabs(rows(n)).length, n);
    assert.equal(parsePricingSlabs(rows(51)), null);
    assert.equal(parsePricingSlabs([tier(5, 9), tier(11)]), null);
    assert.equal(parsePricingSlabs([tier(5, 9), tier(10, 12)])[1].maxQty, 12);
});
