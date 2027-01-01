const shell = new Set(["/cart","/enquiry", "/account/orders", "/account/profile", "/admin", "/admin/login",
    "/admin/insights","/admin/reviews","/admin/promotions","/admin/catalog", "/admin/settings", "/admin/orders", "/admin/customers"]);

export function routeKind(pathname, shopPages) {
    const path = pathname.replace(/\/+$/, "") || "/";
    if (path === "/developer" || path === "/" || path === "/catalog" || shopPages.some(page => page.path === path)) return "public";
    if (/^\/(?:products|categories|gallery)\/[^/]+$/.test(path) || ["/offers", "/gallery"].includes(path)) return "public";
    if (shell.has(path) || /^\/(?:admin\/(?:customers|enquiry)|account\/orders|track)\/[^/]+$/.test(path)) return "private";
    return "missing";
}

export function updateIndexing(head, noindex, href) {
    for (const tag of head.querySelectorAll('meta[name="robots"],link[rel="canonical"]')) tag.remove();
    if (noindex) {
        const meta = head.ownerDocument.createElement("meta");
        meta.name = "robots";
        meta.content = "noindex";
        head.appendChild(meta);
    }
    if (href) {
        const link = head.ownerDocument.createElement("link");
        link.rel = "canonical";
        link.href = href;
        head.appendChild(link);
    }
}
