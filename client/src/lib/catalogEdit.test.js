import assert from "node:assert/strict";
import test from "node:test";
import { changedFields, saveCatalogEdit } from "./catalogEdit.js";

const base = { _id: "job", __v: 1, name: "A", pricingSlabs: [{ minQty: 1, pricePerUnit: 10 }] };
const draft = { name: "B", description: "", pricingSlabs: [{ minQty: 1, maxQty: null, unitPricePaise: 1000 }] };
const latest = { ...base, __v: 2, name: "C", pricingSlabs: [{ minQty: 1, unitPricePaise: 3000 }] };
const path = "/v1/admin/catalog/products/job";

for (const decision of ["keep", "reload", "reapply"]) {
    test("a stale title edit can " + decision + " without resubmitting old rates", async () => {
        const calls = [];
        const api = {
            get: async () => ({ data: { data: latest } }),
            put: async (url, body) => {
                calls.push(body);
                assert.equal(url, path);
                if (body.expectedVersion !== 2)
                    throw Object.assign(Error("stale"), { response: { status: 409, data: { code: "EDIT_CONFLICT" } } });
                return { data: { data: { ...latest, __v: 3, name: body.name } } };
            },
        };
        const save = saveCatalogEdit(api, path, base, draft, ({ original, latest: current, intent }) => {
            assert.equal(original.name, "A");
            assert.equal(current.name, "C");
            assert.deepEqual(intent, { name: "B" });
            return decision;
        });
        if (decision === "keep") await assert.rejects(save, /No changes saved/);
        else {
            const { record } = await save;
            assert.equal(record.name, decision === "reload" ? "C" : "B");
            assert.deepEqual(record.pricingSlabs, latest.pricingSlabs);
        }
        assert.equal(draft.name, "B");
        assert.deepEqual(calls, decision === "reapply" ?
            [{ name: "B", expectedVersion: 1 }, { name: "B", expectedVersion: 2 }] :
            [{ name: "B", expectedVersion: 1 }]);
    });
}

test("false, zero, removals and an empty override survive a partial edit", () => {
    const changes = { isActive: false, estimatedDays: 0, gallery: [], formSchema: [], shippingWeightGrams: null };
    assert.deepEqual(changedFields({ isActive: true, estimatedDays: 2, gallery: ["old"], shippingWeightGrams: 2 }, changes), changes);
    assert.deepEqual(changedFields(base, base), {});
});
test("settings reapply clears the ceiling without resetting another editor's banner or minimum", async () => {
    const original = { ...base, minimumDeliveryChargePaise: 0, maximumDeliveryChargePaise: 500,
        offerBanner: { text: "Spring", isEnabled: true } };
    const current = { ...original, __v: 2, minimumDeliveryChargePaise: 25, offerBanner: { text: "Summer", isEnabled: true } };
    const api = { get: async () => ({ data: { data: current } }), put: async (_, patch) => {
        if (patch.expectedVersion === 1)
            throw { response: { status: 409, data: { code: "EDIT_CONFLICT" } } };
        assert.deepEqual(patch, { maximumDeliveryChargePaise: null, expectedVersion: 2, offerBanner: { isEnabled: false } });
        return { data: { data: { ...current, maximumDeliveryChargePaise: undefined, __v: 3 } } };
    } };
    const result = await saveCatalogEdit(api, "/v1/admin/site-settings", original, {
        minimumDeliveryChargePaise: 0, maximumDeliveryChargePaise: null,
        offerBanner: { text: "Spring", isEnabled: false },
    }, () => "reapply");
    assert.equal(result.record.minimumDeliveryChargePaise, 25);
    assert.equal(result.record.maximumDeliveryChargePaise, undefined);
    assert.deepEqual(changedFields(original, { maximumDeliveryChargePaise: 0 }), { maximumDeliveryChargePaise: 0 });
});
test("a changed coupon amount always travels with its unit", async () => {
    const coupon = { _id: "one", __v: 4, discountType: "percentage", discountPercent: 25 };
    const api = { put: async (_, patch) => {
        assert.deepEqual(patch, { expectedVersion: 4, discountType: "percentage", discountPercent: 15 });
        return { data: { data: patch } };
    } };
    await saveCatalogEdit(api, "/v1/admin/coupons/one", coupon, { discountType: "percentage", discountPercent: 15 });
});
