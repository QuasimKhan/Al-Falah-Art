import test from "node:test";
import assert from "node:assert/strict";
import { contactRecipient, orderContact, confirmedTrackingLink } from "./orderContact.js";

const origin = "https://studio.example";
const customerId = { name: "B", phone: "9876543210" };
const a = { customerId, recordSnapshot: { customer: { name: "A", phone: "09876543211" } }, trackingToken: "job/a" };
const b = { customerId, recordSnapshot: { customer: { ...customerId } }, trackingToken: "job-b" };

test("a profile change cannot redirect an old job's contact actions", () => {
    assert.equal(orderContact(a).name, "A");
    assert.deepEqual(contactRecipient(a), { phone: "919876543211", conflict: true });
    assert.deepEqual(contactRecipient(b), { phone: "919876543210", conflict: false });
    assert.equal(confirmedTrackingLink(a, false, origin), "");
    assert.equal(confirmedTrackingLink(a, true, origin), origin + "/track/job%2Fa");
    assert.equal(confirmedTrackingLink(b, true, origin), origin + "/track/job-b");
});

test("a missing or invalid snapshot never authorizes sending to the current profile", () => {
    for (const recordSnapshot of [undefined, { customer: {} }, { customer: { phone: "abc9876543210" } }]) {
        const job = { ...a, recordSnapshot };
        assert.equal(contactRecipient(job).phone, "");
        assert.equal(confirmedTrackingLink(job, true, origin), "");
    }
});
import { answerRows } from "./legacyAnswers.js";
test("snapshot answers preserve false, zero, lines and direction without rendering object strings", () => {
    const rows = answerRows({ categoryFields: { show: false, count: 0, line: "الف\nب" }, textDirections: { line: "rtl" } },
        { fields: [{ key: "count", label: "Number" }, { key: "show", label: { hi: "दिखाएँ" } }] });
    assert.deepEqual(rows.map(r => r.text), ["false", "0", "الف\nب"]);
    assert.deepEqual(rows.map(r => r.title).slice(0, 2), ["दिखाएँ", "Number"]);
    assert.equal(rows[2].dir, "rtl");
});
