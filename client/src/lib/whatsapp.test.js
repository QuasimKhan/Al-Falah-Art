import assert from "node:assert/strict";
import test from "node:test";
import { createWhatsAppLink } from "./whatsapp.js";

test("creates a prefilled customer link with India country code and encoded message", () => {
    const link = createWhatsAppLink("98765 43210", "AFA/2026 #1", "PROOF SHARED", "customer");
    const url = new URL(link);
    assert.equal(url.hostname, "wa.me");
    assert.equal(url.pathname, "/919876543210");
    assert.match(url.searchParams.get("text"), /AFA\/2026 #1/);
    assert.equal(url.searchParams.get("text").includes("Review your proof"), true);
});

test("uses customer contact selection, normalizes trunk prefix, and returns null without a phone", () => {
    assert.equal(createWhatsAppLink("09876543210", "A-1", "PRINTING", "admin").startsWith("https://wa.me/919876543210?"), true);
    assert.equal(createWhatsAppLink("+91 (98765) 43210", "A-1", "READY", "customer").startsWith("https://wa.me/919876543210?"), true);
    assert.equal(createWhatsAppLink("---", "A-1", "READY", "admin"), null);
});
import { callLink, chatLink } from "./whatsapp.js";
test("studio, staff and customer links agree, including Unicode, separators and an encoded tracking link", () => {
    const text = "السلام علیکم\nA & B + C\nhttps://studio.test/track/a%2Fb?x=1&y=two";
    for (const phone of ["09876543210", "98765 43210", "91-98765-43210", "+91 (98765) 43210", "+44 20 7946 0958"]) {
        const digits = phone.startsWith("+44") ? "442079460958" : "919876543210";
        const wa = new URL(chatLink(phone, text));
        assert.equal(wa.pathname, "/" + digits);
        assert.equal(callLink(phone), "tel:+" + digits);
        assert.deepEqual([...wa.searchParams], [["text", text]]);
    }
    for (const phone of ["", "123", "999abc9999999", "+91 789012345", "0000000000", "+000000000000", "9876543210;ext=5"]) {
        assert.equal(chatLink(phone), undefined);
        assert.equal(callLink(phone), undefined);
    }
});

import { orderMessage, stateLabel } from "./orderMessages.js";
test("localized messages isolate references, dates and balances with optional intact links", () => {
    const orderNumber = "AFA/2026 #1";
    for (const [locale, status] of [["en","Advance due"], ["hi","अग्रिम भुगतान बाकी"], ["ur","پیشگی ادائیگی باقی"]]) {
        for (const link of [undefined,"https://studio.test/track/a%2Fb?x=1&y=two"]) {
            const admin = orderMessage({ role: "admin", orderNumber, status: "PENDING_ADVANCE", locale,
                date: "2026-12-28", outstandingPaise: 12345, link });
            assert.ok(admin.includes(new Intl.NumberFormat(locale + "-IN", {style: "currency", currency: "INR"}).format(123.45)));
            assert.ok(admin.includes(new Intl.DateTimeFormat(locale + "-IN", {year: "numeric"}).format(new Date("2026-12-28"))));
            for (const url of [chatLink("9876543210", admin),
                createWhatsAppLink("9876543210", orderNumber, "PENDING_ADVANCE", "customer", link, locale)]) {
                const text = new URL(url).searchParams.get("text");
                assert.ok(text.includes("\u2068" + orderNumber + "\u2069"));
                assert.ok(text.includes(status));
                assert.equal(text.includes("https://"), Boolean(link));
                if (link) assert.ok(text.endsWith(link));
            }
        }
        assert.ok(!stateLabel("UNRECOGNIZED", locale).includes("UNRECOGNIZED"));
    }
});
