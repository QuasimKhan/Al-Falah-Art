import { rupeesToPaise } from "./paise.js";
function canonical(key, value) {
    if (key === "pricingSlabs" && Array.isArray(value)) {
        return value.map(({ minQty, maxQty, unitPricePaise, pricePerUnit }) => ({
            minQty, maxQty: maxQty ?? null,
            unitPricePaise: unitPricePaise ?? rupeesToPaise(pricePerUnit),
        }));
    }
    if (value == null || value === "") return null;
    return value;
}

function serialized(value) {
    return JSON.stringify(value, (_, item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return item;
        return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]));
    });
}

export function changedFields(base, draft) {
    return Object.fromEntries(Object.entries(draft).filter(([key, value]) =>
        value !== undefined && serialized(canonical(key, value)) !== serialized(canonical(key, base[key])),
    ));
}

// Never re-diff a stale whole form against the latest record. Only the original
// intentional changes may be reapplied after the operator reviews a conflict.
export async function saveCatalogEdit(api, path, base, draft, review) {
    const settings = path === "/v1/admin/site-settings";
    if (!base || (!settings && !path.endsWith("/" + base._id))) throw Error("Reopen the record to edit it.");
    const intent = changedFields(base, draft);
    if (settings && intent.offerBanner) {
        intent.offerBanner = changedFields(base.offerBanner ?? {}, intent.offerBanner);
        if (!Object.keys(intent.offerBanner).length) delete intent.offerBanner;
    }
    const coupon = path.startsWith("/v1/admin/coupons/");
    function includeDiscountPair(patch, values) {
        if (!coupon || (!patch.discountType && !("discountPercent" in patch) && !("discountPaise" in patch))) return;
        patch.discountType = values.discountType;
        const key = patch.discountType === "percentage" ? "discountPercent" : "discountPaise";
        patch[key] = values[key];
    }
    includeDiscountPair(intent, draft);
    let current = base;
    for (;;) {
        if (!Number.isSafeInteger(current.__v) || current.__v < 0) throw Error("Reload the record before editing.");
        const patch = changedFields(current, intent);
        includeDiscountPair(patch, intent);
        if (!Object.keys(patch).length) return { record: current, message: "No changes to save." };
        try {
            const response = await api.put(path, { ...patch, expectedVersion: current.__v });
            return { record: response.data.data, message: "Changes saved." };
        } catch (error) {
            if (error.response?.status !== 409 || error.response.data?.code !== "EDIT_CONFLICT") throw error;
        }
        const latest = (await api.get(path)).data.data;
        if (latest?._id !== base._id) throw Error("The original record is no longer available.");
        const choice = await review({ original: base, latest, intent });
        if (choice === "reload") return { record: latest, message: "Loaded the latest version. Draft discarded." };
        if (choice !== "reapply") throw Error("No changes saved. Review your draft before trying again.");
        current = latest;
    }
}
