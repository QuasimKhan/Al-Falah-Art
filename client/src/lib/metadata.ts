import type { CatalogMetadata } from "./catalog";

export function setPageMetadata(metadata: Partial<CatalogMetadata> & { title?: string }) {
    if (typeof document === "undefined") return;
    const shopName = document.querySelector<HTMLElement>("[data-shop-name]")?.dataset.shopName;
    if (metadata.title) document.title = `${metadata.title} | ${shopName || "Al-Falah Art"}`;
    if (metadata.description) {
        let description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
        if (!description) { description = document.createElement("meta"); description.name = "description"; document.head.appendChild(description); }
        description.content = metadata.description;
    }
    if (metadata.canonicalUrl) {
        let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
        if (!canonical) { canonical = document.createElement("link"); canonical.rel = "canonical"; document.head.appendChild(canonical); }
        canonical.href = metadata.canonicalUrl;
    }
}
