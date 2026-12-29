import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { build } from "vite";
import { join } from "node:path";
import { publicOrigin, resolveApiBase } from "../src/lib/origins.js";

const web = publicOrigin(process.env.PUBLIC_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL : ""));
const api = new URL(resolveApiBase(process.env.VITE_API_URL, { split: true })).origin;
const output = ".vercel/output";
const fn = output + "/functions/render.func";
await rm(output, { recursive: true, force: true });
await mkdir(fn, { recursive: true });
// Keep index.html and SSR files out of the static tree. In particular, / must
// reach the same renderer as /catalog even on the first CDN request.
await cp("dist", output + "/static", {
    recursive: true, filter: path => ![join("dist", "server"), join("dist", "index.html")].includes(path),
});
await build({
    configFile: false,
    envFile: false,
    publicDir: false,
    ssr: { noExternal: true },
    define: {
        __WEB_TEMPLATE__: JSON.stringify(await readFile("dist/index.html", "utf8")),
        __WEB_ORIGIN__: JSON.stringify(web),
        __API_ORIGIN__: JSON.stringify(api),
        "process.env.NODE_ENV": '"production"',
    },
    build: {
        ssr: "scripts/vercel-handler.mjs",
        target: "node22",
        outDir: fn,
        rolldownOptions: {
            // React Server Component directives are irrelevant to renderToString.
            onwarn(warning, warn) {
                if (warning.code !== "MODULE_LEVEL_DIRECTIVE" || !warning.message.includes("use client")) warn(warning);
            },
            output: { entryFileNames: "handler.mjs", chunkFileNames: "chunks/[name]-[hash].mjs" },
        },
    },
});
await writeFile(fn + "/.vc-config.json", JSON.stringify({
    runtime: "nodejs22.x", handler: "handler.mjs", launcherType: "Nodejs", maxDuration: 60,
}));
await writeFile(output + "/config.json", JSON.stringify({
    version: 3,
    routes: [{ handle: "filesystem" }, { src: "/(.*)", dest: "/render" }],
}));
