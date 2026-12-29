import { fileURLToPath } from "node:url";
import { createRenderer } from "../renderer.mjs";
import { render, shopPages } from "../dist/server/entry-server.js";

// The build embeds only validated public origins and the matching HTML template.
// No workspace files or dynamic imports outside the function are needed at startup.
export default createRenderer({
    dist: fileURLToPath(new URL(".", import.meta.url)),
    // Leave room for SSR and the response within the 60-second function limit.
    timeoutMs: 45_000,
    render, shopPages,
    index: __WEB_TEMPLATE__,
    webOrigin: __WEB_ORIGIN__,
    internalApi: __API_ORIGIN__,
});
