import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { probe } from "./probe.mjs";

test("scheduled probes fail closed and raise the workflow error on readiness failure", async () => {
    const urls = [];
    const request = async url => {
        urls.push(url);
        return url.endsWith("/v1/health") ? Response.json({status:"not_ready"}, {status:503}) : Response.json({status:"ok"});
    };
    const origin = "https://active.test";
    await assert.rejects(probe("", "ready", request));
    await assert.rejects(probe(origin + "/stale", "live", request));
    await probe(origin, "live", request);
    await assert.rejects(probe(origin, "ready", request));
    await assert.rejects(probe(origin, "ready", async () => Response.json({status:"ok"})));
    assert.deepEqual(urls, [origin + "/api/health", origin + "/api/v1/health"]);
    const workflow = readFileSync(new URL("../.github/workflows/keep-alive.yml", import.meta.url),"utf8");
    assert.match(workflow, /probe\.mjs ready[\s\S]+if: failure\(\)[\s\S]+::error/);
    assert.doesNotMatch(workflow, /https:\/\//);
});
