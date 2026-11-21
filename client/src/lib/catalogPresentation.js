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
    const amount = offer.discountType === "percentage"
        ? `${offer.discountPercent ?? 0}% off`
        : `₹${((offer.discountPaise ?? 0) / 100).toFixed(2)} off`;
    return `${offer.code} · ${amount}`;
}
