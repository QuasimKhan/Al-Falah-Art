import assert from "node:assert/strict";
import test from "node:test";
import { eligibleDraft, clearOrderDraft, readOrderDraft, saveOrderDraft } from "./orderDraft.js";

function memoryStorage() {
    const values = new Map();
    return {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key),
        values,
    };
}

const choices = {
    productId: "a".repeat(24), quantity: 500, deliveryMode: "Pickup", offerCode: "EID10",
    formVersion: 3, revision: "quote", variant: "paper", source: "customer_artwork", policy: "studio_or_customer_artwork",
    choice: { variantId: "wide", width: 12, height: 36, unit: "inch" },
    options: { dimensionLabel: "", paperGsm: "", finish: "", bleedMm: "", marginNotes: "" }
};
const product = { id: choices.productId, category: { designSourcePolicy: choices.policy, formSchemaVersion: 3 },
    printVariants: [{ id: "wide", stockKey: "paper" }], variants: [{ key: "paper", available: 500 }] };
const returned = resume => new URLSearchParams({ resume, productId: product.id, auth: "signed-in" });

test("only eligible choices survive a matching single-use return", () => {
    const storage = memoryStorage();
    const nonce = saveOrderDraft(storage, { ...choices, phone: "private", attachments: ["private"],
        options: { ...choices.options, marginNotes: "private" }, choice: { ...choices.choice, name: "private" } });
    const params = returned(nonce);
    assert.doesNotMatch([...storage.values.values()][0], /private/);
    const draft = readOrderDraft(storage, params);
    assert.deepEqual(eligibleDraft(draft, product), choices);
    assert.equal(eligibleDraft(draft, { ...product, variants: [{ key: "paper", available: 499 }] }), null);
    assert.equal(eligibleDraft(draft, { ...product, designSourcePolicy: "admin_template_only" }), null);
    assert.equal(eligibleDraft(draft, { ...product, category: { ...product.category, formSchemaVersion: 4 } }), null);
    for (const overrides of [{ resume: "" }, { productId: "different" }, { quantity: 5 }, { auth: "failed" }]) {
        assert.equal(readOrderDraft(storage, new URLSearchParams({ ...Object.fromEntries(params), ...overrides })), null);
    }
    clearOrderDraft(storage, nonce);
    assert.equal(readOrderDraft(storage, params), null);
});

test("expired returns and denied storage start cleanly", () => {
    const storage = memoryStorage();
    const params = returned(saveOrderDraft(storage, choices));
    for (const [key, data] of storage.values) storage.setItem(key, JSON.stringify({ ...JSON.parse(data), created: Date.now() - 600000 }));
    assert.equal(readOrderDraft(storage, params), null);
    const deny = () => { throw Error("denied"); };
    const blocked = { getItem: deny, setItem: deny, removeItem: deny };
    assert.equal(readOrderDraft(blocked, returned(saveOrderDraft(blocked, choices))), null);
});
