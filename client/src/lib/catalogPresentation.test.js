import assert from "node:assert/strict";
import test from "node:test";
import { startingPrint, hasStock, availabilityAction, collectionState, offerSummary, productOrderHref, sampleSelectionHref, SITE_VERSION } from "./catalogPresentation.js";

test("product and design selection keep the chosen reference through the order route", () => {
    assert.equal(productOrderHref("product-1"), "/enquiry?productId=product-1");
    assert.equal(sampleSelectionHref({ id: "sample-4", product: { id: "product-1" } }), "/enquiry?productId=product-1&designId=sample-4");
    assert.equal(sampleSelectionHref({ id: "sample-5", category: { slug: "wedding-cards" } }), "/catalog?category=wedding-cards&designId=sample-5");
});

test("availability action toggles visible and hidden catalog content", () => {
    assert.deepEqual(availabilityAction(true), { label: "Hide", nextValue: false });
    assert.deepEqual(availabilityAction(false), { label: "Show", nextValue: true });
});

test("empty, loading, error and populated catalog states are distinct", () => {
    assert.equal(collectionState(undefined, true, false), "loading");
    assert.equal(collectionState(undefined, false, true), "error");
    assert.equal(collectionState([], false, false), "empty");
    assert.equal(collectionState(["item"], false, false), "items");
});

test("offer coupon message and footer release badge use the storefront format", () => {
    assert.equal(offerSummary({ code: "EID15", discountType: "percentage", discountPercent: 15 }), "EID15 · 15% off");
    assert.equal(offerSummary({ code: "SAVE50", discountType: "fixed", discountPaise: 5000 }), "SAVE50 · ₹50.00 off");
    assert.equal(SITE_VERSION, "v1.0.0");
});

test("stock selection skips unavailable sizes and uses shared prices with the chosen stock", () => {
    const tier = {minQty: 10, maxQty: null, unitPricePaise: 150};
    const product = {
        printVariants: [
            { id: "a", stockKey: "matte", tiers: [tier] },
            { id: "b", stockKey: "gloss", sharedRatesFrom: "a", tiers: [] },
        ],
        variants: [{ key: "matte", available: 9 }, { key: "gloss", available: 12 }],
    };
    assert.deepEqual(startingPrint(product), {tier, stockKey: "gloss", variantId: "b"});
    assert.equal(hasStock(product, "gloss", 13), false);
    assert.equal(startingPrint({...product, variants: []}), undefined);
    assert.equal(startingPrint({...product, printVariants: [], pricingSlabs: [tier]}).stockKey, "gloss");
    assert.equal(startingPrint({pricingSlabs: [tier]}).stockKey, "default");
});
import { catalogLink, normalizeClientReturnTo } from "../../../shared/returnPath.mjs";
test("product, alias, checkout and back preserve only approved context", () => {
    const input = new URLSearchParams({ category: "cards", q: "A+B & more", sort: "newest", intent: "custom",
        quantity: "250", designId: "b".repeat(24), other: "//external" });
    const link = catalogLink(input, "card");
    assert.equal(normalizeClientReturnTo(link), link);
    const params = new URL(link, "https://example.test").searchParams;
    assert.equal(params.get("quantity"), "250");
    assert.equal(params.get("designId"), "b".repeat(24));
    assert.equal(params.has("other"), false);
    assert.equal(catalogLink(params), "/catalog?category=cards&q=A%2BB+%26+more&sort=newest&intent=custom");
    assert.equal(catalogLink(new URLSearchParams("category=//bad&q=yes&q=no&sort=bad")), "/catalog");
    assert.equal(catalogLink(new URLSearchParams("designId=wrong&quantity=-1"), "card"), "/products/card");
});
import { QueryClient, InfiniteQueryObserver } from "@tanstack/react-query";
import { distinctProducts } from "./catalogPresentation.js";
test("switching filters cancels a late page, refresh replays from the first cursor and deduplicates", async () => {
    for (const fail of [false, true]) {
        const cache = new QueryClient();
        let reject, resolve, signal, refreshed = false;
        const options = filter => ({
            queryKey: ["catalog-products", filter, "", "name_asc"], initialPageParam: null, retry: false,
            queryFn: async context => {
                if (!context.pageParam) return { items: [{ id: refreshed ? "renamed" : filter }], next: "next" };
                if (filter === "B") return { items: [{ id: "renamed" }, { id: "tail" }] };
                signal = context.signal;
                return new Promise((yes, no) => { resolve = yes; reject = no; });
            },
            getNextPageParam: page => page.next,
        });
        const observer = new InfiniteQueryObserver(cache, options("A"));
        const stop = observer.subscribe(() => {});
        await observer.refetch();
        const late = observer.fetchNextPage();
        observer.setOptions(options("B"));
        assert.equal(signal.aborted, true);
        if (fail) reject(Error("late")); else resolve({ items: [{ id: "A" }] });
        await late;
        await observer.refetch();
        assert.equal(observer.getCurrentResult().isError, false);
        await observer.fetchNextPage();
        refreshed = true;
        const result = await observer.refetch();
        assert.deepEqual(distinctProducts(result.data.pages).map(item => item.id), ["renamed", "tail"]);
        await cache.resetQueries({ queryKey: options("B").queryKey });
        assert.equal(observer.getCurrentResult().data.pages.length, 1);
        stop();
        cache.clear();
    }
});
