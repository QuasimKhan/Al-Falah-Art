import { hasStock } from "./catalogPresentation.js";

const prefix = "al-falah:resume:";
const ttl = 10 * 60 * 1000;

export function getOrderDraftStorage() {
    try {
        return typeof window === "undefined"
            ? undefined
            : window.sessionStorage;
    } catch {
        return undefined;
    }
}

function clean(value) {
    const { productId, variant, source, deliveryMode, offerCode, quantity, formVersion, policy, revision,
        choice, options: { dimensionLabel, paperGsm, finish, bleedMm } } = value;
    if (![productId, variant, source, offerCode, policy, revision, dimensionLabel, paperGsm, finish, bleedMm]
        .every(item => typeof item === "string" && item.length <= 256)
        || !Number.isSafeInteger(quantity) || quantity <= 0 || !Number.isSafeInteger(formVersion)
        || !["Delivery", "Pickup"].includes(deliveryMode)) throw Error("Invalid print choices");
    let size;
    if (choice) {
        const { variantId, width, height, unit } = choice;
        if (typeof variantId !== "string" || (width != null || height != null || unit != null)
            && !(Number.isFinite(width) && Number.isFinite(height) && ["ft", "inch"].includes(unit))) {
            throw Error("Invalid size");
        }
        size = { variantId, width, height, unit };
    }
    return { productId, variant, source, deliveryMode, offerCode, quantity, formVersion, policy, revision,
        choice: size, options: { dimensionLabel, paperGsm, finish, bleedMm, marginNotes: "" } };
}

export function saveOrderDraft(storage, values) {
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, "0")).join("");
    try {
        storage?.setItem(prefix + nonce, JSON.stringify({ created: Date.now(), draft: clean(values) }));
    } catch { /* The return can still open the product and explain the missing draft. */ }
    return nonce;
}

// Reading must be pure for React strict mode. Delete in the mounting effect.
export function readOrderDraft(storage, params) {
    const nonce = params.get("resume");
    if (!/^[a-f0-9]{32}$/.test(nonce) || params.get("auth") !== "signed-in" || params.has("quantity")) return null;
    try {
        const { created, draft } = JSON.parse(storage?.getItem(prefix + nonce));
        const age = Date.now() - created;
        if (!Number.isSafeInteger(created) || age < 0 || age >= ttl || draft.productId !== params.get("productId")) return null;
        return clean(draft);
    } catch { return null; }
}

export function clearOrderDraft(storage, nonce) {
    try {
        if (/^[a-f0-9]{32}$/.test(nonce)) storage?.removeItem(prefix + nonce);
    } catch { /* Optional browser storage. */ }
}

export function eligibleDraft(draft, product) {
    const policy = product.designSourcePolicy || product.category.designSourcePolicy;
    const sources = {
        studio_or_customer_artwork: ["studio_request", "customer_artwork"],
        template_or_customer_artwork: ["admin_template", "customer_artwork"],
        admin_template_only: ["admin_template"],
    };
    if (!draft || draft.productId !== product.id || draft.formVersion !== product.category.formSchemaVersion
        || policy !== draft.policy || !sources[policy]?.includes(draft.source)) return null;
    const size = product.printVariants?.find(v => v.id === draft.choice?.variantId);
    if ((product.printVariants?.length || draft.choice) && !size) return null;
    if (!hasStock(product, size?.stockKey ?? draft.variant, draft.quantity)) return null;
    if (!size) {
        const spec = product.printSpecificationOptions ?? {};
        const options = { dimensionLabel: spec.dimensions?.map(d => d.label), paperGsm: spec.paperGsmOptions,
            finish: spec.finishes, bleedMm: spec.bleedOptionsMm };
        for (const [key, values] of Object.entries(options)) {
            if (values?.length ? !values.map(String).includes(draft.options[key]) : draft.options[key]) return null;
        }
    }
    return draft;
}
