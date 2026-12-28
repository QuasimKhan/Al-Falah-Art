import test from "node:test";
import assert from "node:assert/strict";
import { checkApiResponse, sessionWarning, publicOrigin, resolveApiBase } from "./origins.js";

test("local, proxied and split deployments have exactly one API prefix and public web origin", () => {
    assert.equal(resolveApiBase(undefined, { development: true }), "http://localhost:5000/api");
    assert.equal(resolveApiBase(undefined), "/api");
    assert.equal(publicOrigin("https://shop.example.org/"), "https://shop.example.org");
    assert.throws(() => publicOrigin("https://shop.example.org/catalog"));
    assert.throws(() => publicOrigin("https://localhost:5000"));
    assert.equal(resolveApiBase("https://api.example.net/api/", { split: true }), "https://api.example.net/api");
    for (const value of [undefined, "/api", "http://localhost:5000/api", "https://api.test/api/api", "https://api.test/x/api"])
        assert.throws(() => resolveApiBase(value, { split: true }));
    for (const reply of [{ headers: { "content-type": "text/html; charset=utf8" } }, { data: "<!doctype html>" }])
        assert.throws(() => checkApiResponse(reply), { code: "API_HTML" });
    const guest = { response: { status: 401 } };
    assert.equal(sessionWarning(guest, false), "");
    assert.match(sessionWarning(guest, true), /cookies/);
    const json = { data: { success: true } };
    assert.equal(checkApiResponse(json), json);
});

test("a proxy upload error preserves the status without showing its response page", () => {
    const response = checkApiResponse({status:413,headers:{"content-type":"text/html"},data:"<html>private</html>"});
    assert.equal(response.status,413);
    assert.match(response.data.message,/Reduce the file sizes/);
    assert.ok(!response.data.message.includes("private"));
});
