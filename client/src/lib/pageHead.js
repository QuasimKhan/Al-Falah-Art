import { catalogPath, productPath } from "../../../shared/returnPath.mjs";
import { startingPrint } from "./catalogPresentation.js";

const privateTitles = {
    "/cart": "Your cart", "/admin/insights": "Business insights", "/admin/reviews": "Customer reviews",
    "/admin/promotions": "Promotions",
    "/admin": "Studio dashboard", "/admin/login": "Staff sign-in", "/admin/orders": "Production orders",
    "/admin/customers": "Customers", "/admin/catalog": "Manage catalog", "/admin/settings": "Studio settings",
    "/account/profile": "Your profile", "/account/orders": "Your orders", "/enquiry": "Custom print order",
};

export function privateHead(path, title) {
    const route = path.replace(/\/+$/, "");
    const label = title || privateTitles[route] || (route.startsWith("/track/") ? "Order tracking" :
        route.startsWith("/admin/customers/") ? "Customer details" :
        route.startsWith("/admin/enquiry/") ? "Enquiry details" : "Order details");
    return { title: label + " | Al-Falah Art", description: label + " · Al-Falah Art", noindex: true };
}

function publicImage(value, origin) {
    if (!value) return;
    try {
        const url = new URL(value, origin);
        if (url.protocol !== "https:" && !(url.origin === origin && url.protocol === "http:")) return;
        if (url.username || url.password || url.search || url.hash ||
            /\/(account|admin|api|track|proofs?|private|enquiry)(\/|$)/i.test(url.pathname)) return;
        return url.href;
    } catch { return; }
}

// Quote-only, area, configurable and multi-tier products have no single
// unconditional offer. Do not turn an advance or a rate teaser into a price.
function offerFor(product, url) {
    if (product.isActive === false || product.printVariants?.length || product.customSizing ||
        product.pricingSlabs?.length !== 1 || product.variants?.length > 1) return;
    const tier = startingPrint(product)?.tier;
    if (!tier || !Number.isSafeInteger(tier.unitPricePaise) || tier.unitPricePaise <= 0 ||
        !Number.isSafeInteger(tier.minQty) || tier.minQty < 1 ||
        (tier.maxQty != null && (!Number.isSafeInteger(tier.maxQty) || tier.maxQty < tier.minQty))) return;
    if(product.fulfillmentType==='READY_TO_SHIP'&&!product.variants?.some(v=>v.available>=tier.minQty))return;
    const basis = { unitCode: "C62", unitText: product.fulfillmentType === "READY_TO_SHIP" ? "item" : "copy" };
    const price = (tier.unitPricePaise / 100).toFixed(2);
    return {
        "@type": "Offer", url, availability: "https://schema.org/InStock",
        eligibleQuantity: { "@type": "QuantitativeValue", minValue: tier.minQty,
            ...(tier.maxQty != null && { maxValue: tier.maxQty }), ...basis },
        priceSpecification: { "@type": "UnitPriceSpecification", price, priceCurrency: "INR",
            referenceQuantity: { "@type": "QuantitativeValue", value: 1, ...basis } },
    };
}

export function pageHead({ origin, path, storefront, category, product, page, locale = "en", catalogTitle = "Print catalog" }) {
    const shop = storefront?.shop;
    const hero = storefront?.hero;
    const brand = shop?.name || "Al-Falah Art";
    const item = product || category;
    const name = item?.localizedName?.[locale]?.trim() || item?.localizedName?.en || item?.name;
    const editorial = locale === "en" && item?.metadata;
    const heading = editorial?.title || name || page?.title ||
        (path === "/catalog" ? catalogTitle : hero?.title || "Wedding cards & custom printing");
    const title = heading.endsWith(" | " + brand) ? heading : heading + " | " + brand;
    const description = editorial?.description || item?.localizedDescription?.[locale] || item?.description ||
        page?.description || (path === "/" ? hero?.summary ||
            "Discover wedding invitations, business stationery and custom printing in English, Hindi and Urdu." :
            "Browse print sizes, quantity pricing and design options.");
    const route = product ? productPath(product.slug || product.id) : path === "/catalog" ? catalogPath(category?.slug) : path;
    const canonicalUrl = new URL(route, origin).href;
    const image = publicImage(item?.imageUrl || (path === "/" && hero?.imageUrl), origin);
    const social = {
        "og:title": title, "og:description": description, "og:type": product ? "product" : "website",
        "og:url": canonicalUrl, "og:locale": locale + "_IN", "og:site_name": brand,
        "twitter:title": title, "twitter:description": description, "twitter:card": image ? "summary_large_image" : "summary",
        ...(image && { "og:image": image, "og:image:alt": name || heading,
            "twitter:image": image, "twitter:image:alt": name || heading }),
    };
    const graph = [];
    if (shop?.name) graph.push({
        "@type": shop.address ? "LocalBusiness" : "Organization", "@id": origin + "/#studio", name: brand, url: origin + "/",
        telephone: shop.phone || undefined, address: shop.address || undefined, logo: publicImage(shop.logoUrl, origin),
    });
    if (product && name) graph.push({
        "@type": "Product", name, url: canonicalUrl, description: product.description || undefined, image,
        ...(product.ratingCount>0 && product.ratingAvg>0 && {
            aggregateRating:{"@type":"AggregateRating",ratingValue:product.ratingAvg,ratingCount:product.ratingCount},
            review:product.reviews?.map(r=>({"@type":"Review",reviewBody:r.body,datePublished:r.createdAt,
                author:{"@type":"Person",name:"Verified buyer"},reviewRating:{"@type":"Rating",ratingValue:r.rating}}))
        }),
        offers: offerFor(product, canonicalUrl),
    });
    if (path !== "/") {
        const crumbs = [[brand,origin + "/"]];
        if (item) crumbs.push([catalogTitle,origin + "/catalog"]);
        crumbs.push([name || heading, canonicalUrl]);
        graph.push({ "@type": "BreadcrumbList", itemListElement: crumbs.map(([name,item],i) =>
            ({ "@type": "ListItem", position:i+1, name, item })) });
    }
    return { title, description, canonicalUrl, social,
        schema: graph.length ? { "@context": "https://schema.org", "@graph": graph } : undefined };
}

export const developerHead = {
    title: "Quasim Khan — Full-Stack Engineer",
    description: "Full-Stack Software Engineer. Selected work includes Al-Falah Art, FocusGuard and Bunchly.",
    noindex: false,
};
