function isLocal(url) {
    return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

export function publicOrigin(value, local = false) {
    const url = new URL(value);
    if ((url.protocol !== "https:" && !(url.protocol === "http:" && local && isLocal(url))) ||
        (!local && isLocal(url)) || (value !== url.origin && value !== url.origin + "/"))
        throw Error("Set a public HTTPS origin without a path.");
    return url.origin;
}

export function resolveApiBase(value, { development = false, split = false, local = development } = {}) {
    const base = (value || (development ? "http://localhost:5000/api" : "/api")).replace(/\/$/, "");
    if (base === "/api" && !split) return base;
    if (!base.endsWith("/api") || !URL.canParse(base))
        throw Error("Set VITE_API_URL to the public API origin followed by /api.");
    const origin = publicOrigin(base.slice(0, -4), local && !split);
    if (origin + "/api" !== base) throw Error("VITE_API_URL must end in exactly one /api.");
    return base;
}

export function checkApiResponse(response) {
    if (response.status === 413) {
        // An upstream proxy may send HTML. Keep the status for the form,
        // and never display the server's error page to a customer.
        if (typeof response.data?.message !== "string")
            response.data = { message: "Upload too large for this host. Reduce the file sizes or contact the studio." };
        return response;
    }
    if (/^text\/html\b/i.test(response.headers?.["content-type"] || "") ||
        (typeof response.data === "string" && /^\s*<(?:!doctype\s+html|html)\b/i.test(response.data))) {
        throw Object.assign(Error("The storefront returned a page instead of API data. Please contact the studio."), {
            code: "API_HTML",
        });
    }
    return response;
}

export function sessionWarning(error, signedInRedirect) {
    if (error?.code === "API_HTML") return error.message;
    if (signedInRedirect && error?.response?.status === 401)
        return "Sign-in returned without a usable session. Allow cookies for this site and its API, then try signing in again or contact the studio.";
    return "";
}
