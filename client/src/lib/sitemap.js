import { catalogPath, productPath } from "../../../shared/returnPath.mjs";

const escapeXml = value => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");

export async function buildSitemap(origin, pages, requestData) {
    const paths = new Set(["/", "/catalog", ...pages.map(page => page.path)]);
    for (const group of ["categories","products"]) {
        const seen = new Set();
        let cursor;
        do {
            const params = new URLSearchParams();
            if (group === "products") params.set("limit", "50");
            if (cursor) params.set("cursor", cursor);
            const {data, pagination} = await requestData("/catalog/" + group + (params.size ? "?" + params : ""));
            if (!Array.isArray(data) || (group === "products" && typeof pagination?.hasMore !== "boolean"))
                throw Error("Incomplete catalog page");
            for (const entry of data) {
                if (entry.isActive === false || entry.category?.isActive === false) continue;
                const key = entry.slug || (group === "products" && entry.id);
                if (!key || key === "." || key === "..") throw Error("Missing public key");
                paths.add(group === "products" ? productPath(key) : catalogPath(key));
            }
            cursor = pagination?.hasMore ? pagination.nextCursor : null;
            if (pagination?.hasMore && (!cursor || seen.has(cursor))) throw Error("Incomplete catalog cursor");
            seen.add(cursor);
            if (paths.size > 50000) throw Error("Sitemap index required");
        } while (cursor);
    }
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        Array.from(paths, path => "  <url><loc>" + escapeXml(new URL(path, origin).href) + "</loc></url>").join("\n") +
        "\n</urlset>\n";
}
