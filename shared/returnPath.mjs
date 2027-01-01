// Shared by browser links and the server. Rebuild destinations from exact
// paths and typed query parameters before redirecting or storing a return.
const states = new Set([
    "CONFIRMED","PENDING_ADVANCE", "ARTWORK_REVIEW", "DESIGNING", "PROOF_SHARED", "REVISION_REQUESTED",
    "APPROVED_FOR_PRINT", "PRINTING", "QUALITY_CHECK", "READY_FOR_PICKUP", "READY_FOR_DISPATCH",
    "DISPATCHED", "COMPLETED", "CANCELLED", "ARTWORK_CHANGES_REQUIRED", "CANCELLATION_REQUESTED",
    "REFUND_PENDING", "REFUNDED",
]);
export const enquiryStates = ["Submitted", "Under Review", "Revision Requested", "Revised by Customer",
    "Content/Design Approved", "Awaiting Payment", "Payment Confirmed", "In Production",
    "Ready for Pickup", "Out for Delivery", "Completed", "Cancelled"];
const id = value => /^[a-f\d]{24}$/i.test(value);
const slug = value => value.length <= 200 && /^[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*$/u.test(value);
const search = value => value.length <= 100 && !/[\p{Cc}\p{Cf}\uFFFD]/u.test(value);
const filters = {
    category: slug, q: value => value.length <= 120 && !/[\p{Cc}\p{Cf}\uFFFD]/u.test(value),
    sort: value => ["name_asc", "name_desc", "newest"].includes(value),
    intent: value => value === "custom",
};
const checkout = {
    ...filters, reviews:value=>value==="1", designId: id, designSampleId: id,
    quantity: value => /^[1-9]\d{0,6}$/.test(value),
};
const routes = new Map([
    ["/cart", {}], ["/", {}], ["/account/orders", {}], ["/account/profile", {}],
    ["/admin/insights", {}],["/admin/reviews", {}],["/admin/promotions", {}],["/admin", {}], ["/admin/login", {}], ["/admin/settings", {}], ["/admin/customers", {}],
    ["/admin/orders", {
        queue: value => value === "legacy",
        status: value => enquiryStates.includes(value),
        state: value => value.split(",").length <= states.size && value.split(",").every(item => states.has(item)),
        payment: value => ["Unpaid", "Advance Paid", "Partially Paid", "Fully Paid"].includes(value),
        page: value => /^[1-9]\d{0,5}$/.test(value) && Number(value) <= 100000,
        q: search,
    }],
    ["/admin/catalog", {
        tab: value => ["products", "categories", "print", "templates", "stock"].includes(value),
        add: value => value === "1", product: id,
    }],
    ["/enquiry", { ...checkout, productId: id, resume: value => /^[a-f0-9]{32}$/.test(value) }],
    ["/catalog", { ...filters, designId: id, designSampleId: id }],
]);

export function normalizeClientReturnTo(value) {
    if (typeof value !== "string" || value.length > 2048 || /[\\#\p{Cc}]/u.test(value)) return;
    const [path, query, ...extra] = value.split("?");
    if (extra.length) return;
    let allowed = routes.get(path);
    if (/^\/(?:account\/orders|admin\/(?:enquiry|customers))\/[0-9a-fA-F]{24}$/.test(path)) allowed = {};
    if (allowed && path.startsWith("/admin/enquiry/")) allowed = routes.get("/admin/orders");
    if (path.startsWith("/products/")) {
        try { if (slug(decodeURIComponent(path.slice(10)))) allowed = checkout; }
        catch { return; }
    }
    if (!allowed) return;
    const params = new URLSearchParams();
    for (const [key, item] of new URLSearchParams(query)) {
        if (!Object.hasOwn(allowed, key) || params.has(key)) return;
        if (!item && allowed === routes.get("/admin/orders") && ["q", "payment", "state", "status"].includes(key)) continue;
        if (!allowed[key](item)) return;
        params.set(key, item);
    }
    return path + (params.size ? "?" + params.toString() : "");
}

export function staffReturn(value) {
    const path = normalizeClientReturnTo(value);
    return path && (path === "/admin" || path.startsWith("/admin/")) && path !== "/admin/login" ? path : "/admin";
}

export function loginPath(value, failed = false) {
    const params = new URLSearchParams({ returnTo: staffReturn(value) });
    if (failed) params.set("auth", "failed");
    return "/admin/login?" + params.toString();
}

export function afterLogin(value, role) {
    const path = normalizeClientReturnTo(value);
    const staff = path === "/admin" || path?.startsWith("/admin/");
    if (!role) {
        if (staff) return loginPath(path, true);
        const url = new URL(path || "/", "https://return.invalid");
        url.searchParams.set("auth", "failed");
        return url.pathname + url.search;
    }
    if (staff) return role === "admin" ? staffReturn(path) : "/admin/login?auth=unauthorized";
    return path ?? (role === "admin" ? "/admin" : "/");
}
export function catalogPath(category) {
    return category ? "/catalog?" + new URLSearchParams({ category }) : "/catalog";
}

export function productPath(key) {
    return "/products/" + encodeURIComponent(key);
}

// Build fresh internal paths, never forward an arbitrary return URL.
export function catalogParams(input, product = false) {
    const approved = new URLSearchParams();
    for (const [name, test] of Object.entries(product ? checkout : filters)) {
        const value = input.get(name);
        if (value && input.getAll(name).length === 1 && test(value)) approved.set(name, value);
    }
    return approved;
}

export function catalogLink(input, productSlug) {
    const base = productSlug ? productPath(productSlug) : "/catalog";
    const params = catalogParams(input, Boolean(productSlug));
    return base + (params.size ? "?" + params : "");
}

export function historicalLink(input, category, sample) {
    const product = sample?.product;
    const params = catalogParams(input, Boolean(product));
    const selected = category || sample?.category?.slug;
    if (selected && slug(selected)) params.set("category", selected);
    if (sample && id(sample.id)) params.set("designSampleId", sample.id);
    const base = product ? productPath(product.slug || product.id) : "/catalog";
    return base + (params.size ? "?" + params : "");
}
