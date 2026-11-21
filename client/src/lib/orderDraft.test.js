import assert from "node:assert/strict";
import test from "node:test";
import { clearOrderDraft, readOrderDraft, saveOrderDraft } from "./orderDraft.js";

function memoryStorage() {
    const values = new Map();
    return {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key),
        values,
    };
}

test("only non-sensitive product choices survive a Google sign-in round trip", () => {
    const storage = memoryStorage();
    const input = {
        type: "Wedding Card",
        productId: "product-1",
        quantity: 500,
        deliveryMode: "Pickup",
        offerCode: "EID10",
        groomName: "Private name",
        venue: "Private address",
        customerName: "Customer name",
        phone: "9876543210",
        attachments: [{ name: "reference.png" }],
    };

    assert.equal(saveOrderDraft(storage, input, true), true);
    const restored = readOrderDraft(storage);
    assert.deepEqual(restored, {
        version: 1,
        type: "Wedding Card",
        productId: "product-1",
        designId: "",
        quantity: 500,
        deliveryMode: "Pickup",
        offerCode: "EID10",
        resumeToDetails: true,
    });
    assert.doesNotMatch([...storage.values.values()][0], /Private name|Private address|Customer name|9876543210|reference\.png/);

    clearOrderDraft(storage);
    assert.equal(readOrderDraft(storage), null);
});
