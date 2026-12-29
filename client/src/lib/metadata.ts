import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { getStorefrontContent } from "./catalog";
import { useLabels } from "./labels";
import { useLanguage } from "./studio";
import { pageHead, type Head, type PageDetails } from "./pageHead";
import { updateIndexing } from "./routePolicy";

export function setPageMetadata(head: Head) {
    document.title = head.title;
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = head.description;
    updateIndexing(document.head, Boolean(head.noindex), head.canonicalUrl);
    document.head.querySelectorAll("[data-public-preview]").forEach(node => node.remove());
    for (const [name, content] of Object.entries(head.social ?? {})) {
        const meta = document.createElement("meta");
        meta.dataset.publicPreview = "";
        meta.setAttribute(name.startsWith("og:") ? "property" : "name", name);
        meta.content = content;
        document.head.appendChild(meta);
    }
    if (head.schema) {
        const script = document.createElement("script");
        script.type = "application/ld+json";
        script.dataset.publicPreview = "";
        script.textContent = JSON.stringify(head.schema).replace(/</g, "\\u003c");
        document.head.appendChild(script);
    }
}

export function usePublicHead({ path, page, product, category }: PageDetails) {
    const { locale } = useLanguage();
    const tr = useLabels();
    const { data: storefront } = useQuery({
        queryKey: ["storefront-content"], queryFn: getStorefrontContent, staleTime: 60_000,
    });
    const title = page?.title, description = page?.description;
    useEffect(() => {
        if (!path || (path === "/catalog" && !/^\/catalog\/?$/.test(location.pathname))) return;
        const origin = document.documentElement.dataset.publicOrigin || location.origin;
        setPageMetadata(pageHead({ path, origin, locale, storefront, product, category,
            catalogTitle: tr("Print catalog"), page: title && description ? { title, description } : undefined }));
    }, [path, title, description, product, category, locale, tr, storefront]);
}
