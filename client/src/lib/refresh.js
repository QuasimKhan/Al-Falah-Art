const availability = ["catalog-product", "catalog-products", "catalog-product-templates",
    "quote", "storefront-content", "admin-inventory", "stock-history", "operations"];
const scopes = {
    catalog: [...availability, "catalog-categories", "admin-categories", "admin-products", "admin-templates"],
    settings: [...availability, "admin-site-settings", "admin-coupons", "catalog-categories"],
    orders: [...availability, "admin-orders", "admin-export", "admin-customers", "admin-customer", "admin-metrics",
        "admin-enquiries", "admin-enquiry", "admin-coupons", "notifications", "my-orders", "order",
        "order-proofs", "customer-profile", "track-order"],
};
// A short outage may hide staff edits while React Query still considers
// previously visited screens fresh. Exclude submission recovery and drafts.
scopes.reconnect = [...new Set([...Object.values(scopes).flat(), "mail-status", "counter-receipt", "catalog-sample"])];
const personal = new Set(["customer-profile", "my-orders", "order", "order-proofs", "notifications"]);

const orderDetails = new Set(["order", "order-proofs", "track-order", "admin-enquiry"]);

export function permanentFailure(error) {
    const status = error?.response?.status;
    return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

export function refreshViews(cache, area, owner) {
    const keys = scopes[area];
    // After a save, an in-flight snapshot can predate the write. Replace
    // the stale read even when the mutation has just populated this key.
    return cache.invalidateQueries({
        predicate: ({ queryKey: [key, id], state }) => keys.includes(key) &&
            // The stream fallback and reconnect handler must also respect stopped polling.
            !(orderDetails.has(key) && permanentFailure(state.error)) &&
            (!owner || !personal.has(key) || owner === id),
    }, { cancelRefetch: true });
}

// EventSource retries on its own. Use one bounded timer while disconnected,
// or when construction is unavailable. A healthy stream cancels the timer.
export function watchOrders(browser, url, refresh) {
    let source, poll, debounce;
    const request = () => {
        if (debounce !== undefined) return;
        debounce = browser.setTimeout(() => {
            debounce = undefined;
            refresh();
        }, 150);
    };
    const fallback = () => {
        if (poll !== undefined) return;
        poll = browser.setInterval(() => {
            if (!browser.document.hidden && browser.navigator.onLine !== false) request();
        }, 30000);
    };
    fallback();
    if (browser.EventSource) {
        try {
            source = new browser.EventSource(url, { withCredentials: true });
            source.onmessage = request;
            source.onopen = () => {
                browser.clearInterval(poll);
                poll = undefined;
                request();
            };
            source.onerror = fallback;
        } catch {
            // The fallback is already running.
        }
    }
    return () => {
        browser.clearTimeout(debounce);
        browser.clearInterval(poll);
        if (source) {
            source.onmessage = source.onerror = source.onopen = null;
            source.close();
        }
    };
}
