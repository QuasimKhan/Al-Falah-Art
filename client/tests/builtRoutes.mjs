// Run from a built client workspace. The renderer and browser share a local fixture API.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createRenderer } from "../renderer.mjs";

const dist = resolve("dist");
const {render,shopPages} = await import("../dist/server/entry-server.js");
const index = await readFile(resolve(dist,"index.html"),"utf8");
const id = "a".repeat(24);
const category = {id,name:"Cards", slug:"शादी-کارڈ", formSchema:[], formSchemaVersion:1, designSourcePolicy:"studio_or_customer_artwork"};
const product = {id,slug:"دعوت",name:"Invitation",description:"Sample",category,
    pricingSlabs:[{minQty:10,maxQty:null,unitPricePaise:100}],variants:[],gallery:[]};
const encoded = encodeURIComponent(product.slug);
const sample = {id,category,product};
const data = new Map([
    ["/health",{}],["/promotions",[]],["/events/batch",{}],["/reviews/product/"+id,[]],
    ["/catalog/categories",[category]], ["/catalog/products",[product]], ["/catalog/samples",[sample]],
    ["/catalog/products/"+encoded,product], ["/catalog/products/"+id,product], ["/catalog/products/old",product],
    ["/catalog/offers",{shop:{name:"Sample",phone:"9876543210"},offers:[]}],
    ["/orders/estimate",{revision:"current",totalPaise:1000,advancePaise:500,unitPricePaise:100,subtotalPaise:1000}],
]);
function api(input) {
    const path = new URL(input).pathname.slice("/api/v1".length);
    if (!data.has(path)) return Response.json({message:"Unavailable"},{status:path === "/auth/me" ? 401 : 404});
    return Response.json({data:data.get(path),pagination:{hasMore:false}});
}
let respond;
const server = createServer(async (req,res) => {
    if (!req.url.startsWith("/api/")) return respond(req,res);
    const reply = api(origin + req.url);
    res.writeHead(reply.status, {"content-type":"application/json","cache-control":"no-store"});
    res.end(await reply.text());
});
server.listen(0,"127.0.0.1");
await once(server,"listening");
const origin = "http://127.0.0.1:"+server.address().port;
respond = createRenderer({dist,render,shopPages,index,webOrigin:origin,internalApi:origin,requestApi:api});
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
    const page = await browser.newPage({viewport:{width:375,height:730},reducedMotion:"reduce"});
    const errors = [];
    page.on("pageerror", e => errors.push(page.url()+" "+e.message.slice(0,180)));
    page.on("console", msg => { if (msg.type()==="error" && /hydrat/i.test(msg.text())) errors.push(msg.text().slice(0,150)); });
    await page.route("**/*", route => new URL(route.request().url()).origin===origin ? route.continue() : route.abort());
    const robots = await fetch(origin+"/robots.txt");
    assert.match(robots.headers.get("content-type"),/text\/plain/);
    assert.ok((await robots.text()).includes(origin+"/sitemap.xml"));
    const sitemap = await fetch(origin+"/sitemap.xml");
    assert.equal(sitemap.status,200);
    const entries = await page.evaluate(xml=>{
        const doc=new DOMParser().parseFromString(xml,"application/xml");
        if(doc.querySelector("parsererror")) throw Error("Invalid sitemap");
        return [...doc.querySelectorAll("loc")].map(node=>node.textContent);
    },await sitemap.text());
    assert.ok(entries.includes(origin+"/products/"+encoded));
    assert.equal(new Set(entries).size,entries.length);
    for (const entry of entries) {
        const response=await fetch(entry,{redirect:"manual"});
        assert.equal(response.status,200,entry);
        assert.ok((await response.text()).includes('rel="canonical" href="'+entry+'"'),entry);
    }
    const aliases = ["/offers","/gallery","/gallery/sample","/categories/"+encodeURIComponent(category.slug)];
    const shop = ["/","/catalog","/products/"+encoded,...shopPages.map(item=>item.path)];
    const privateRoutes = ["/enquiry","/account/profile","/account/orders","/account/orders/"+id,"/track/fixture",
        "/admin/login","/admin","/admin/catalog","/admin/settings","/admin/orders","/admin/customers",
        "/admin/customers/"+id,"/admin/enquiry/"+id];
    const paths = [...shop,...privateRoutes,...aliases,"/products/missing","/products/old","/unknown","/admin/missing"];
    for (const path of paths) {
        const missing = path.includes("missing") || path === "/unknown";
        const response = await page.goto(origin+path,{waitUntil:"networkidle"});
        assert.equal(response.status(),missing?404:200,path);
        assert.match(response.headers()["content-type"],/text\/html/,path);
        if (privateRoutes.includes(path)) assert.equal(response.headers()["x-robots-tag"],"noindex",path);
        if (missing) assert.match(await response.text(),/noindex/,path);
        const markup = await response.text();
        if (missing || privateRoutes.includes(path)) {
            assert.doesNotMatch(markup,/data-public-preview|rel="canonical"|application\/ld\+json/);
            assert.equal(await page.locator("head [data-public-preview],link[rel=canonical]").count(),0,path);
        }
        if (shop.includes(path)) {
            const initial = await page.evaluate(markup=>{
                const doc=new DOMParser().parseFromString(markup,"text/html");
                return {title:doc.title,desc:doc.querySelector('meta[name=description]').content,
                    canonical:doc.querySelector('link[rel=canonical]').href,
                    graph:JSON.parse(doc.querySelector("script[data-public-preview]").textContent)};
            },markup);
            assert.equal(await page.title(),initial.title,path);
            assert.equal(await page.locator("main").count(),1,path);
            assert.equal(await page.locator("h1").count(),1,path);
            assert.equal(await page.locator("meta[name=description]").getAttribute("content"),initial.desc,path);
            assert.equal(await page.locator('meta[property="og:url"]').getAttribute("content"),initial.canonical);
            assert.equal(await page.locator('meta[name="twitter:title"]').getAttribute("content"),initial.title);
            assert.deepEqual(JSON.parse(await page.locator("script[data-public-preview]").textContent()),initial.graph,path);
            assert.equal(await page.locator('link[rel="canonical"]').count(),1,path);
            assert.equal(await page.locator('meta[name="robots"][content*="noindex"]').count(),0,path);
        }
        if (aliases.includes(path)) assert.ok(/^\/(catalog|products)/.test(new URL(page.url()).pathname),path);
        assert.ok((await page.locator("body").innerText()).trim().length>0,path);
        assert.deepEqual(errors,[],path+" "+JSON.stringify(errors));
    }
    for (const [_,asset] of index.matchAll(/(?:href|src)="(\/assets\/[^"]+\.(?:js|css))"/g)) {
        const res = await fetch(origin+asset);
        assert.equal(res.status,200);
        assert.match(res.headers.get("content-type"),asset.endsWith("js")?/javascript/:/text\/css/);
        assert.ok((await res.arrayBuffer()).byteLength>0);
    }
    console.log("Built delivery passed",shop.length+privateRoutes.length+2,"named paths plus category and sample aliases, missing entities, old slugs and unknowns");
    const filter = "/catalog?category="+encodeURIComponent(category.slug)+"&q=cards&sort=newest";
    await page.goto(origin+filter,{waitUntil:"networkidle"});
    await page.locator(".print-card a").first().click();
    await page.locator(".journey").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("q"),"cards");
    await page.goBack();
    await page.locator(".print-card").first().waitFor();
    assert.equal(new URL(page.url()).searchParams.get("sort"),"newest");
    assert.deepEqual(errors,[]);
    await page.locator("header select").first().selectOption("ur");
    await page.locator('meta[property="og:locale"][content=ur_IN]').waitFor({state:"attached"});
    assert.equal(await page.locator("html").getAttribute("dir"),"rtl");
    assert.equal(await page.locator("link[hreflang]").count(),0);
    await page.locator(".dock a[href='/account/profile']").click();
    await page.locator('meta[name=robots][content=noindex]').waitFor({state:"attached"});
    assert.equal(await page.locator("head [data-public-preview],link[rel=canonical]").count(),0);
    await page.goBack();
    await page.locator(".print-card").first().waitFor();
    assert.equal(await page.locator('meta[property="og:url"]').getAttribute("content"),
        origin+"/catalog?category="+encodeURIComponent(category.slug));
    console.log("History, structured data, private navigation, locale and encoded filter round trip passed");
} finally {
    await browser.close();
    server.close();
}
