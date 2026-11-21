import assert from "node:assert/strict";
import test from "node:test";
import { createWhatsAppLink } from "./whatsapp.js";

test("creates a prefilled customer link with India country code and encoded message", () => {
    const link = createWhatsAppLink("98765 43210", "AFA/2026 #1", "PROOF SHARED", "customer");
    const url = new URL(link);
    assert.equal(url.hostname, "wa.me");
    assert.equal(url.pathname, "/919876543210");
    assert.match(url.searchParams.get("text"), /AFA\/2026 #1/);
    assert.equal(url.searchParams.get("text").includes("PROOF SHARED"), true);
});

test("uses customer contact selection, normalizes trunk prefix, and returns null without a phone", () => {
    assert.equal(createWhatsAppLink("09876543210", "A-1", "PRINTING", "admin").startsWith("https://wa.me/919876543210?"), true);
    assert.equal(createWhatsAppLink("+91 (98765) 43210", "A-1", "READY", "customer").startsWith("https://wa.me/919876543210?"), true);
    assert.equal(createWhatsAppLink("---", "A-1", "READY", "admin"), null);
});
