export const SITE_VERSION = "v1.0.0";

export function productOrderHref(productId, designId) {
    const params = new URLSearchParams({ productId });
    if (designId) params.set("designId", designId);
    return `/enquiry?${params.toString()}`;
}

export function sampleSelectionHref(sample) {
    if (sample.product) return productOrderHref(sample.product.id, sample.id);
    const params = new URLSearchParams();
    if (sample.category?.slug) params.set("category", sample.category.slug);
    params.set("designId", sample.id);
    return `/catalog?${params.toString()}`;
}

export function availabilityAction(isActive) {
    return { label: isActive ? "Hide" : "Show", nextValue: !isActive };
}

export function collectionState(items, isLoading, isError) {
    if (isLoading) return "loading";
    if (isError) return "error";
    return items?.length ? "items" : "empty";
}

export function offerSummary(offer) {
    const amount =
        offer.discountType === "percentage"
            ? `${offer.discountPercent ?? 0}% off`
            : `₹${((offer.discountPaise ?? 0) / 100).toFixed(2)} off`;
    return `${offer.code} · ${amount}`;
}

// Match reserveOrderStock: only the default stock can be sold without inventory records.
export function hasStock(product, key, quantity) {
    if (!product.variants?.length) return key === "default";
    return product.variants.some((item) => item.key === key && item.available >= quantity);
}

// Keep the catalog price, initial print size and quantity in agreement.
export function startingPrint(product) {
    const sizes = product.printVariants || [];
    const options = sizes.length ? sizes : [undefined];
    const candidates = [];
    for (const size of options) {
        const rates = size?.sharedRatesFrom ? sizes.find((row) => row.id === size.sharedRatesFrom) : size;
        const tiers = size ? (rates?.tiers ?? []) : product.pricingSlabs;
        for (const tier of tiers) {
            const stockKey =
                size?.stockKey ?? product.variants?.find((v) => v.available >= tier.minQty)?.key ?? "default";
            if (hasStock(product, stockKey, tier.minQty)) {
                candidates.push({ tier, stockKey, variantId: size?.id });
            }
        }
    }
    return candidates.sort(
        (a, b) => a.tier.minQty - b.tier.minQty || a.tier.unitPricePaise - b.tier.unitPricePaise,
    )[0];
}
export function distinctProducts(pages) {
    const seen = new Set();
    return pages.flatMap(page => page.items.filter(item => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
    }));
}
