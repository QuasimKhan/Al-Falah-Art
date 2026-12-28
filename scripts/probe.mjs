import { pathToFileURL } from "node:url";

export async function probe(origin, mode, request = fetch) {
    const live = mode === "live";
    if ((!live && mode !== "ready") || !origin || new URL(origin).protocol !== "https:" ||
        new URL(origin).origin !== origin) throw Error("Invalid probe configuration");
    const response = await request(origin + (live ? "/api/health" : "/api/v1/health"),
        { redirect:"error", signal:AbortSignal.timeout(20000), cache:"no-store" });
    const data = await response.json();
    if (response.status !== 200 || data.status !== "ok" || (!live && data.database !== "connected"))
        throw Error("Health check failed");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try { await probe(process.env.ACTIVE_API_ORIGIN, process.argv[2]); }
    catch {
        console.error("Health check failed. Check ACTIVE_API_ORIGIN and the selected service.");
        process.exitCode = 1;
    }
}
