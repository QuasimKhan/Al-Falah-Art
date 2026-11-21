import assert from "node:assert/strict";
import test from "node:test";
import { getAdminRouteDecision, requiresCustomerAuthentication } from "./access.js";

test("admin route admits only the server-reported admin role", () => {
    assert.equal(getAdminRouteDecision({ role: "admin" }, true), "allow");
    assert.equal(getAdminRouteDecision({ role: "customer" }, true), "public-home");
    assert.equal(getAdminRouteDecision(null, false), "sign-in");
    assert.equal(getAdminRouteDecision({ role: "owner" }, true), "public-home");
});

test("public browsing stays open while customization and submission require sign-in", () => {
    assert.equal(requiresCustomerAuthentication("browse", false), false);
    assert.equal(requiresCustomerAuthentication("customize", false), true);
    assert.equal(requiresCustomerAuthentication("upload", false), true);
    assert.equal(requiresCustomerAuthentication("submit", false), true);
    assert.equal(requiresCustomerAuthentication("submit", true), false);
});
