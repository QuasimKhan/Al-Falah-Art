const DRAFT_KEY = "al-falah:order-draft:v1";
const ORDER_TYPES = new Set(["Wedding Card", "Poster/Banner", "General"]);
const DELIVERY_MODES = new Set(["Pickup", "Delivery"]);

export function getOrderDraftStorage() {
    try {
        return typeof window === "undefined"
            ? undefined
            : window.sessionStorage;
    } catch {
        return undefined;
    }
}

function cleanText(value, maxLength = 120) {
    return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

export function createOrderDraft(values, resumeToDetails = false) {
    const quantity = Number(values.quantity);
    return {
        version: 1,
        type: ORDER_TYPES.has(values.type) ? values.type : "Wedding Card",
        productId: cleanText(values.productId, 100),
        designId: cleanText(values.designId, 100),
        quantity:
            Number.isSafeInteger(quantity) && quantity > 0 ? quantity : 100,
        deliveryMode: DELIVERY_MODES.has(values.deliveryMode)
            ? values.deliveryMode
            : "Pickup",
        offerCode: cleanText(values.offerCode, 32),
        resumeToDetails: Boolean(resumeToDetails),
    };
}

export function saveOrderDraft(storage, values, resumeToDetails = false) {
    if (!storage) return false;
    try {
        storage.setItem(
            DRAFT_KEY,
            JSON.stringify(createOrderDraft(values, resumeToDetails)),
        );
        return true;
    } catch {
        return false;
    }
}

export function readOrderDraft(storage) {
    if (!storage) return null;
    try {
        const raw = storage.getItem(DRAFT_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.version !== 1) return null;
        return createOrderDraft(parsed, parsed.resumeToDetails);
    } catch {
        return null;
    }
}

export function clearOrderDraft(storage) {
    try {
        storage?.removeItem(DRAFT_KEY);
    } catch {
        // Storage can be disabled by the browser; the current form remains usable.
    }
}
