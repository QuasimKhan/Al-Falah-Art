import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { renderDocument } from "./ssrDocument.js";

test("renders crawlable metadata and product content before hydration", () => {
    const template = '<html><head><meta name="description" content="default"><title>Default</title></head><body><div id="root"></div></body></html>';
    const html = renderDocument(template, {
        title: "Wedding cards",
        description: "Made for your day",
        canonicalUrl: "https://example.test/products/wedding-card",
        initialData: { product: { name: "Wedding card" } },
        contentHtml: "<h1>Wedding card</h1>",
    });
    assert.match(html, /<title>Wedding cards<\/title>/);
    assert.match(html, /<meta name="description" content="Made for your day" \/>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/example\.test\/products\/wedding-card" \/>/);
    assert.match(html, /<div id="root"><h1>Wedding card<\/h1><\/div>/);
    assert.equal((html.match(/name="description"/g) ?? []).length, 1);
});

test("escapes server data before embedding it in the HTML document", () => {
    const html = renderDocument('<head><title>Default</title></head><div id="root"></div>', {
        title: "<script>alert(1)</script>",
        description: "\"quoted\" & safe",
        canonicalUrl: "https://example.test/",
        initialData: { value: "</script><script>alert(1)</script>" },
        contentHtml: "<h1>Safe</h1>",
    });
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(html, /\\u003c\/script>/);
    assert.equal((html.match(/<script>/g) ?? []).length, 1);
});

test("preserves dollar signs and punctuation in shop copy and hydration data", () => {
    const text = "Design $& print · $' · $$";
    const html = renderDocument('<head><title>Default</title></head><div id="root"></div>', {
        title: text,
        description: text,
        initialData: { text },
        contentHtml: "<p>" + text + "</p>",
    });
    assert.ok(html.includes(JSON.stringify({ text })));
    assert.ok(html.includes("<p>" + text + "</p>"));
    assert.ok(html.includes("Design $&amp; print · $&#39; · $$"));
});
test("category translations, form metadata and open variant tiers survive SSR hydration", () => {
    const { category, variant } = JSON.parse(readFileSync(new URL("../../../shared/catalog.fixture.json", import.meta.url), "utf8"));
    const initialData = { categories: [category], product: { slug: "blue", value: { printVariants: [variant] } } };
    const html = renderDocument("<head></head>", { initialData, contentHtml: "" });
    const parsed = JSON.parse(html.match(/window\.__INITIAL_DATA__=(.*?)<\/script>/)[1]);
    assert.deepEqual(parsed, initialData);
    const tiers = parsed.product.value.printVariants[0].tiers;
    for (const qty of [10, 1000000])
        assert.equal(tiers.find(t => qty >= t.minQty && (t.maxQty == null || qty <= t.maxQty)).unitPricePaise, 125);
});
import { catalogPath, historicalLink, productPath, normalizeClientReturnTo } from "../../../shared/returnPath.mjs";
test("Unicode category and sample aliases resolve to routable canonicals with bounded navigation filters", () => {
    const filters = new URLSearchParams("q=gold&sort=newest&intent=custom&next=bad");
    const slug = "शादी-کارڈ";
    const category = new URL(historicalLink(filters, slug), "https://web.invalid");
    assert.equal(category.searchParams.has("next"), false);
    assert.equal(category.searchParams.get("sort"), "newest");
    assert.equal(catalogPath(category.searchParams.get("category")), "/catalog?category=" + encodeURIComponent(slug));
    const sample = { id: "a".repeat(24), category: { slug } };
    assert.match(historicalLink(filters, undefined, sample), /^\/catalog\?/);
    const link = historicalLink(filters, undefined, { ...sample, product: { slug } });
    assert.equal(link.split("?")[0], productPath(slug));
    assert.equal(normalizeClientReturnTo(link), link);
});
import { createRenderer } from "../../renderer.mjs";
import { updateIndexing } from "./routePolicy.js";

async function page(url, requestApi = async () => new Response(null, { status: 404 }), timeoutMs) {
    const result = {};
    const respond = createRenderer({
        dist: "dist/", requestApi, timeoutMs, shopPages: [], internalApi: "https://api.invalid", webOrigin: "https://web.invalid",
        index: '<head><title>Shop</title></head><div id="root"></div>',
        render: path => ({ html: "<main>" + path + "</main>" }),
    });
    await respond({ url }, {
        writeHead(status, headers) { Object.assign(result, { status, headers }); },
        end(body) { result.body = body; },
    });
    return result;
}

test("renderer distinguishes missing pages, valid staff paths and temporary outages", async () => {
    for (const path of ["/bad/link", "/products/retired", "/admin/no-such-page"]) {
        const response = await page(path);
        assert.equal(response.status, 404);
        assert.match(response.body, /name="robots" content="noindex"/);
    }
    for (const path of ["/admin/customers/123", "/admin/catalog?tab=stock", "/account/orders/1"]) {
        assert.equal((await page(path)).status, 200);
    }
    const offline = await page("/products/card", async () => { throw Error("offline"); });
    assert.equal(offline.status, 503);
    assert.equal(offline.headers["retry-after"], "60");
    assert.doesNotMatch(offline.body, /noindex/);
});

test("category canonical survives a legacy path and catalog hydration", async () => {
    const slug = "शादी";
    const legacy = await page("/categories/" + encodeURIComponent(slug) + "/?q=blue");
    assert.equal(legacy.status, 308);
    const result = await page(legacy.headers.location, async path =>
        Response.json({ data: path.endsWith("categories") ? [{ slug }] : [] }));
    assert.equal(result.status, 200);
    assert.ok(result.body.includes('href="https://web.invalid' + catalogPath(slug) + '"'));
    const gallery = await page("/gallery/old/", async () =>
        Response.json({ data: [{ id: "a".repeat(24), product: { slug } }] }));
    assert.equal(gallery.headers.location.split("?")[0], productPath(slug));
});

test("client navigation clears a missing product robots tag and replaces its canonical", () => {
    const tags = new Set();
    const head = { ownerDocument: { createElement: () => {
        const tag = { remove: () => tags.delete(tag) };
        return tag;
    } }, appendChild: tag => tags.add(tag), querySelectorAll: () => Array.from(tags) };
    updateIndexing(head, true, "/products/missing");
    assert.equal(tags.size, 2);
    updateIndexing(head, false, "/catalog");
    updateIndexing(head, false, "/catalog?category=cards");
    assert.equal(tags.size, 1);
    assert.equal([...tags][0].href, "/catalog?category=cards");
});

import { pageHead } from "./pageHead.js";
import { afterLogin } from "../../../shared/returnPath.mjs";

test("ratings require published data and sign-in returns to the review section", () => {
    const product = { id:"a".repeat(24), name:"Test", slug:"card" };
    const graph = (extra) => pageHead({origin:"https://example.test", path:"/products/card", product:{...product,...extra}})
        .schema["@graph"].find(node=>node["@type"]==="Product");
    assert.equal(graph({ratingCount:0}).aggregateRating,undefined);
    assert.equal(graph({ratingCount:0}).review,undefined);
    const live = graph({ratingCount:1,ratingAvg:4,reviews:[{rating:4,body:"<test>"}]});
    assert.equal(live.aggregateRating.ratingCount,1);
    assert.equal(live.review[0].reviewRating.ratingValue,4);
    const path="/products/card?reviews=1";
    assert.equal(afterLogin(path,"customer"),path);
    assert.equal(normalizeClientReturnTo(path+"&redirect=https://example.org"),undefined);
});
import { buildSitemap } from "./sitemap.js";

test("private shell never publishes a route token, canonical or social graph", async () => {
    const result = await page("/track/do-not-share?secret=never");
    assert.match(result.body,/Order tracking/);
    assert.match(result.body,/noindex/);
    assert.doesNotMatch(result.body,/do-not-share|never|canonical|twitter:|og:|ld\+json/);
});

test("structured print data is script-safe and describes only an eligible unit price", () => {
    const product = {
        name: "A & B </script><script>alert(1)</script>", slug: "cards", description: "Invitation",
        imageUrl:"https://shop.test/photos/wedding.jpg", pricingSlabs:[{minQty:10,maxQty:25,unitPricePaise:125}],
    };
    const info = {origin:"https://shop.test",path:"/products/cards",storefront:{shop:{name:"Studio",address:"Bilariaganj"}}};
    const head = pageHead({...info,product});
    const html = renderDocument("<head><title></title></head>",head);
    assert.doesNotMatch(html,/alert\(1\)<\/script>|aggregateRating|reviewCount/);
    const graph = JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1])["@graph"];
    const [studio, item, trail] = graph;
    assert.equal(studio["@type"],"LocalBusiness");
    assert.equal(item.name,product.name);
    assert.equal(item.offers.priceSpecification.priceCurrency,"INR");
    assert.equal(item.offers.priceSpecification.price,"1.25");
    assert.equal(item.offers.eligibleQuantity.minValue,10);
    assert.equal(item.offers.eligibleQuantity.maxValue,25);
    assert.deepEqual(trail.itemListElement.map(entry=>entry.position),[1,2,3]);
    for (const extra of [{pricingSlabs:[]},{pricingSlabs:[{minQty:1}]},{customSizing:{method:"area"}},
        {variants:[{key:"default",available:3}]},{printVariants:[{}]},{pricingSlabs:[{minQty:1,unitPricePaise:0}]}]) {
        const meta = pageHead({...info,product:{...product,...extra,imageUrl:"/track/secret"}});
        assert.equal(meta.schema["@graph"][1].offers,undefined);
        assert.equal(meta.social["og:image"],undefined);
    }
});

test("discovery uses complete cursor pages and cannot publish a partial list", async () => {
    const requests=[];
    const api = async input => {
        const url=new URL(input);
        requests.push(url);
        if (url.pathname.endsWith("categories")) return Response.json({data:[{slug:"wedding"},{slug:"retired",isActive:false}]});
        const next=url.searchParams.get("cursor");
        return Response.json({data:next?[{slug:"cards"},{slug:"शादी"}]:[{slug:"cards"}],
            pagination:{hasMore:!next,nextCursor:next?null:"a&b"}});
    };
    const robots=await page("/robots.txt");
    assert.match(robots.headers["content-type"],/^text\/plain/);
    assert.match(robots.body,/Allow: \/\nSitemap: https:\/\/web.invalid\/sitemap.xml/);
    const result=await page("/sitemap.xml",api);
    assert.equal(result.status,200);
    assert.match(result.headers["content-type"],/application\/xml/);
    assert.equal(requests.at(-1).searchParams.get("cursor"),"a&b");
    assert.equal(result.body.match(/products\/cards/g).length,1);
    assert.ok(result.body.includes(productPath("शादी")));
    assert.doesNotMatch(result.body,/retired|admin|enquiry|track|account|gallery|categories\//);
    const malformed = async () => ({data:[],pagination:{hasMore:true,nextCursor:"repeat"}});
    await assert.rejects(buildSitemap("https://web.invalid",[],malformed),/cursor/);
    const failure=await page("/sitemap.xml",async () => Response.json({data:[]}));
    assert.equal(failure.status,503);
    assert.doesNotMatch(failure.body,/urlset/);
});


test("a slow Render response times out without caching an empty public shell", async () => {
    const slow = (_, {signal}) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(Response.json({data:[]})), 500);
        signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, {once:true});
    });
    const response = await page("/catalog", slow, 10);
    assert.equal(response.status, 503);
    assert.equal(response.headers["cache-control"], "no-store");
    assert.equal(response.headers["retry-after"], "60");
    assert.equal((await page("/admin/login", slow, 10)).status, 200);
    assert.equal((await page("/robots.txt", slow, 10)).status, 200);
});
