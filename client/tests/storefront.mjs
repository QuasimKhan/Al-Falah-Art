// Run from client/. All application and third-party requests use synthetic fixtures.
import assert from "node:assert/strict";
import { records, examples } from "../../server/tools/contentFixtures.mjs";
import { build, createServer } from "vite";
import { chromium } from "@playwright/test";

process.env.VITE_API_URL = "/api";
process.env.VITE_SHOP_WHATSAPP = "";
const vite = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false }, logLevel: "error" });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const shop = { name: "Studio", phone: "09876543210", email: "support@example.test" };
const category = { name: "Premium cards", slug: "premium-card", id: "a".repeat(24), formSchema: [], formSchemaVersion: 1 };
const pricingSlabs = [{ minQty: 50, maxQty: null, unitPricePaise: 1050 }];
const products = [1, 2, 3, 4].map(n => ({
    id: String(n).repeat(24), slug: "print-" + n, name: n === 1 ? "Invitations ".repeat(14) : "Print " + n,
    localizedName: { hi: "निमंत्रण पत्र ".repeat(n === 1 ? 12 : 1), ur: "دعوت نامہ ".repeat(n === 1 ? 12 : 1) },
    category, pricingSlabs, description: "Print", imageUrl: "/fixture/0",
    gallery: Array.from({ length: n === 1 ? 12 : n === 2 ? 3 : 1 }, (_, i) => "/fixture/" + i),
    variants: n === 3 ? [{ key: "default", available: 0 }] : [],
    ...(n === 2 && { customSizing: { method: "area" }, printVariants: [{ stockKey: "default", id: "v", tiers: pricingSlabs }] }),
}));
const templates = ["RED", "BLUE"].map((code,i) => ({
    id: String(i+5).repeat(24), _id:String(i+5).repeat(24), __v:4, productId:products[0].id, code,
    title:"Flowers", version:i+1, isActive:!i, previewUrl:i?"/fixture/1":"/fixture/broken", personalizationFields:[],
}));
const coupon = { _id:"8".repeat(24), __v:4, code:"FESTIVAL", isActive:true, validFrom:"2020-01-01", validUntil:"2099-01-01",
    discountType:"percentage",discountPercent:10 };
const toggles = [];
let briefLines = 100, addressSaves = 0;
let proofs = [], submitted, decision, estimates = 0, alerts = [];
let count = 3, categories = [category], user, history = [];
const order = {
    _id: "c".repeat(24), orderNumber: "ACT1", quantity: 125, state: "COMPLETED", createdAt: "2026-01-01",
    productSnapshot: { productName: "Order snapshot", productId: products[0].id }, stateHistory: [],
    priceSnapshot: { totalPaise: 100 }, paymentSummary: { outstandingPaise: 0, settledPaise: 100 },
};
const errors = [];
const page = await browser.newPage({ viewport: { width: 320, height: 700 }, reducedMotion: "reduce" });
page.setDefaultTimeout(18000);
page.on("pageerror", error => { errors.push(error.message); console.error(error.message); });
try {
    await vite.listen();
    const base = vite.resolvedUrls.local[0];
    await page.route("**/*", async route => {
        const url = new URL(route.request().url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (url.pathname === "/fixture/broken") return route.fulfill({ status: 404 });
        if (url.pathname === "/api/v1/orders/events") return route.fulfill({ status: 204 });
        if (url.pathname === "/api/v1/notifications") return route.fulfill({ json: { data: alerts, pagination: {}, unreadCount: 0 } });
        if (url.pathname.startsWith("/fixture/"))
            return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"></svg>' });
        if (!url.pathname.startsWith("/api/")) return route.continue();
        if (url.pathname === "/api/v1/orders/estimate") estimates++;
        if (url.pathname === "/api/v1/orders" && route.request().method() === "POST")
            submitted = route.request().postData();
        if (url.pathname.endsWith("/decision")) decision = route.request().postDataJSON();
        if (url.pathname === "/api/v1/customers/me/addresses") addressSaves++;
        if (route.request().method() === "PUT" && /\/(coupons|templates)\//.test(url.pathname)) {
            toggles.push(route.request().postDataJSON());
            return route.fulfill({status:400,json:{message:"Fixture rejection"}});
        }
        const values = {
            "/api/v1/admin/catalog/templates":templates,
            "/api/v1/admin/catalog/products":[{...products[0],_id:products[0].id}],
            "/api/v1/admin/catalog/categories":[{...category,_id:category.id}],
            "/api/v1/admin/coupons":[coupon],
            "/api/v1/admin/site-settings":{__v:3,offerBanner:{},flatDeliveryChargePaise:0, minimumDeliveryChargePaise:0,
                deliveryChargeMode:"flat",advancePaymentPercent:20},
            ["/api/v1/catalog/products/"+products[0].id+"/templates"]:templates,
            "/api/v1/customers/me":{addresses:[]},
            "/api/v1/customers/me/addresses":{},
            ["/api/v1/enquiries/admin/" + order._id]: {
                _id:order._id, status:"Submitted", balanceDue:100, canUploadProof:true, proofVersion:0,
                formData: { instructions: "नमस्ते سلام Test\n".repeat(briefLines) },
            },
            "/api/v1/orders": { id: order._id },
            ["/api/v1/orders/" + order._id + "/payments"]: { orderId: "fixture", keyId: "fake", currency: "INR", amount: 50 },
            ["/api/v1/orders/" + order._id + "/proofs/proof/decision"]: {ok: true},
            "/api/v1/enquiries/track/fixture": { ...order, status: order.state, productId: { name: "Test" } },
            "/api/v1/catalog/products": url.searchParams.get("search")==="zzz" ? [] : products.slice(0, count),
            "/api/v1/catalog/categories": categories,
            "/api/v1/health":{status:"ok"}, "/api/v1/promotions":[], "/api/v1/reviews/prompts":[],
            "/api/v1/reviews/mine":[], "/api/v1/events/batch":{},
            ...Object.fromEntries(products.map(p=>["/api/v1/reviews/product/"+p.id,[]])),
            "/api/v1/auth/me": user,
            "/api/v1/orders/me": history,
            ["/api/v1/orders/" + order._id]: order,
            ["/api/v1/orders/" + order._id + "/proofs"]: proofs,
            "/api/v1/mail/preference": {},
            "/api/v1/orders/estimate": { revision: "current", totalPaise: 100, advancePaise: 50, unitPricePaise: 10,
                subtotalPaise: 100, deliveryChargePaise: 0, balancePaise: 50, discountPaise: 0 },
            ...Object.fromEntries(products.flatMap(product => [product.slug, product.id]
                .map(key => ["/api/v1/catalog/products/" + key, product]))),
            "/api/v1/catalog/offers": { shop, offers: [] },
        };
        const data = values[url.pathname];
        return route.fulfill({ status: data ? 200 : 401, json: { data } });
    });
    if (process.argv.includes("--edges")) {
        count = products.length;
        const {shopEdges,proofEdges,courierEdges} = await import("./uiMatrix.mjs");
        order.state = "PROOF_SHARED";
        proofs = [{_id:"proof",version:2,customerDecision:"pending"}, {_id:"previous",version:1,customerDecision:"changes_requested"}];
        user = {id:"u",name:"Fixture",role:"customer",email:"test@example.test",csrfToken:"test"};
        category.designSourcePolicy = "studio_or_customer_artwork";
        await courierEdges(page,base,products,order);
        const secondId = "d".repeat(24);
        const nextPath = "/account/orders/" + secondId;
        alerts = [{_id:"notice", readAt:"2026-11-08", title:"Review second proof", targetPath:nextPath}];
        await page.route("**/api/v1/orders/"+secondId, route =>
            route.fulfill({json:{data:{...order,_id:secondId,orderNumber:"ACT2"}}}));
        await page.route("**/api/v1/orders/"+secondId+"/proofs", route =>
            route.fulfill({json:{data:[{_id:"second-proof",version:1,customerDecision:"pending"}]}}));
        await page.goto(base+"account/orders/"+order._id);
        const revision = page.getByLabel(/Revision notes/);
        await revision.fill("A note for ACT1 only");
        await page.getByRole("button",{name:/Unread updates/}).click();
        await page.getByRole("button",{name:/Review second proof/}).click();
        await page.waitForURL("**"+nextPath);
        await page.locator("main bdi").filter({hasText:"ACT2"}).first().waitFor();
        assert.equal(await revision.inputValue(),"");
        assert.ok(await page.getByRole("button",{name:"Request changes"}).isDisabled());
        alerts = [];
        console.log("Order drafts remain isolated across direct notification navigation");
        const tracking = "**/api/v1/enquiries/track/fixture";
        await page.route(tracking, route => route.fulfill({status:500,json:{}}), {times:1});
        await page.goto(base+"track/fixture");
        await page.getByRole("button",{name:"Retry",exact:true}).click();
        await page.getByRole("heading",{name:"Order Tracking"}).waitFor();
        await page.route(tracking, route => route.fulfill({status:404,json:{}}), {times:1});
        await page.reload();
        await page.getByRole("heading",{name:"Invalid Tracking Link"}).waitFor();
        assert.equal(await page.getByRole("button",{name:"Retry",exact:true}).count(),0);
        console.log("Tracking distinguishes a recoverable outage from a missing order");
        await proofEdges(page,base,order,proofs,()=>{ user = undefined; });
        await shopEdges(page,base,products);
    } else if (process.argv.includes("--matrix")) {
        const {shopMatrix} = await import("./uiMatrix.mjs");
        await shopMatrix(page,base,{category,products,order,signIn(active) {
            user = active ? {id:"u",name:"Fixture",role:"customer",email:"test@example.test",csrfToken:"test"} : undefined;
            order.state="PROOF_SHARED";
            history=[order];
            proofs=[{_id:"proof",version:2,customerDecision:"pending"}];
        }});
    } else {
    async function accessibility(label) {
        if (!process.env.AXE_PATH) return;
        if (!await page.evaluate(() => Boolean(window.axe))) await page.addScriptTag({path:process.env.AXE_PATH});
        const report = await page.evaluate(async () => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const results = await window.axe.run(document, {
                runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]},
            });
            return {
                locale:document.documentElement.lang,
                width:innerWidth,
                height:innerHeight,
                overflow:document.documentElement.scrollWidth > innerWidth,
                violations:results.violations.map(item => [item.id,item.nodes.length,item.nodes[0].target.join(" "),item.nodes[0].failureSummary]),
            };
        });
        console.log("axe",label,JSON.stringify(report));
        assert.equal(report.overflow,false,JSON.stringify(report));
        assert.deepEqual(report.violations,[],JSON.stringify(report));
    }
    const go = async (path = "") => {
        await page.goto(base + path);
        await page.locator(".print-card").first().waitFor();
        await page.evaluate(() => document.fonts.ready);
    };
    const locale = async value => {
        await page.locator("header select").first().selectOption(value);
        await page.locator(".home-page[lang=" + value + "]").waitFor();
    };
    if (!process.argv.includes("--admin")) {
    if (!process.argv.includes("--journey")) {
    await go();
    if (process.env.AXE_PATH) {
        const cdp = await page.context().newCDPSession(page);
        const rail = page.locator(".card-track").first();
        const setInset = bottom => cdp.send("Emulation.setSafeAreaInsetsOverride",{insets:{bottom}});
        await setInset(24);
        for (const lang of ["hi","ur","en"]) {
            await locale(lang);
            for (const [width,height] of [[320,700],[375,700],[768,900],[1280,900],[568,320],[284,160]]) {
                await page.setViewportSize({width,height});
                await accessibility("home");
                const fixture = lang+" "+width+"×"+height;
                if (width < 1024) {
                    assert.equal(await page.locator(".dock").evaluate(el => getComputedStyle(el).paddingBottom),"24px",fixture);
                    assert.ok(await page.locator(".dock a").evaluateAll(items =>
                        items.every(a => a.getBoundingClientRect().bottom <= innerHeight-24)),fixture);
                }
                await rail.focus();
                await page.keyboard.press("Home");
                await page.keyboard.press(lang === "ur" ? "ArrowLeft" : "ArrowRight");
                await page.waitForFunction(() => document.querySelector(".card-dots button:nth-child(2)[aria-current=true]"));
                assert.ok(await rail.evaluate(el => {
                    const buttons = el.parentElement.querySelectorAll(".card-dots button");
                    return el.matches(":focus-visible") && el.hasAttribute("aria-label") &&
                        Array.from(buttons).every(button => {
                            const rect = button.getBoundingClientRect();
                            return rect.width >= 24 && rect.height >= 24 && button.getAttribute("aria-label");
                        });
                }),fixture);
                await page.keyboard.press("Home");
                await page.keyboard.press("Tab");
                assert.equal(await rail.evaluate(el => document.activeElement === el),false,fixture);
            }
        }
        await setInset(0);
        await cdp.detach();
        await page.setViewportSize({width:320,height:700});
    }
    const intersection = () => page.evaluate(() => {
        const chat = document.querySelector(".chat-link").getBoundingClientRect();
        const search = document.querySelector(".studio-search").getBoundingClientRect();
        return chat.left < search.right && chat.right > search.left && chat.top < search.bottom && chat.bottom > search.top;
    });
    await page.evaluate(() => window.scrollBy(0, document.querySelector(".studio-search").getBoundingClientRect().top -
        document.querySelector(".chat-link").getBoundingClientRect().top));
    assert.equal(await intersection(), false);
    const card = page.locator(".print-card").first();
    const track = card.locator(".card-track");
    const dots = card.locator(".card-dots button");
    const position = async index => {
        await page.waitForFunction(i => {
            const rail = document.querySelector(".card-track");
            const dots = document.querySelector(".card-dots");
            return dots.querySelectorAll("[aria-current=true]").length === 1 &&
                dots.children[i]?.matches("[aria-current=true]") &&
                Math.abs(rail.children[i].getBoundingClientRect().left - rail.getBoundingClientRect().left) < 1;
        }, index);
    };
    assert.equal(await page.locator(".print-card a button").count(), 0);
    assert.equal(await page.locator(".print-card").nth(2).locator("button,.card-track").count(), 0);
    assert.equal(await dots.count(), 12);
    await track.scrollIntoViewIfNeeded();
    await track.focus();
    await page.keyboard.press("ArrowRight");
    await position(1);
    await page.keyboard.press("End");
    await position(11);
    await page.keyboard.press("Home");
    await position(0);
    assert.ok(await track.evaluate(el => getComputedStyle(el).outlineStyle !== "none"));
    for (let n = 0; n < 15; n++) await page.keyboard.press("Tab");
    assert.ok(await card.locator("a").evaluate(el => document.activeElement === el));
    await page.evaluate(() => { document.documentElement.style.fontSize = "125%"; });
    const sizes = await dots.evaluateAll(items => items.map(button => {
        const r = button.getBoundingClientRect(), mark = button.firstElementChild.getBoundingClientRect();
        return [r.x, r.width, r.height, mark.width, mark.height];
    }));
    for (const [i, [x,w,h,m,n]] of sizes.entries()) {
        assert.ok(w >= 24 && h >= 24 && m === 8 && n === 8);
        if (i) assert.ok(x >= sizes[i-1][0] + sizes[i-1][1]);
        await dots.nth(i).click();
        await position(i);
    }
    await locale("ur");
    await position(11);
    await track.focus();
    await page.keyboard.press("ArrowRight");
    await position(10);
    await page.keyboard.press("ArrowLeft");
    await position(11);
    await track.evaluate(el => el.scrollBy({ left: el.clientWidth, behavior: "instant" }));
    await position(10);
    await page.setViewportSize({ width: 1440, height: 900 });
    await position(10);
    console.log("Keyboard, 12 targets, 8px markers, manual RTL scroll, language and resize passed");
    for (count of [1,2,3,4]) {
        await go();
        for (const lang of ["en","hi","ur"]) {
            await locale(lang);
            const layout = await page.locator(".print-card").evaluateAll(cards => cards.map(el => {
                const price = el.querySelector(".print-card-price"), title = el.querySelector("h3");
                return { y: price.getBoundingClientRect().top, width: el.getBoundingClientRect().width,
                    lines: title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight),
                    clipped: price.scrollWidth > price.clientWidth };
            }));
            assert.equal(layout.length, count);
            assert.ok(layout.every(r => Math.abs(r.y - layout[0].y) <= 1 && r.lines <= 2.05 && !r.clipped), JSON.stringify(layout));
            if (count === 3) assert.ok(layout.every(r => r.width > 320));
        }
    }
    console.log("Aligned prices and title heights for 1–4 cards in en/hi/ur");
    await locale("en");
    count = 3;
    const changed = records.map((row, i) => ({ ...row, name: examples[i][1],
        localizedName: { ...row.localizedName, ...(row.localizedName.en && { en: examples[i][1] }) } }));
    categories = changed.slice(0, 3);
    for (const i of [0, 1]) Object.assign(products[i], changed[i+3], { category: categories[i ? 0 : 2] });
    order.productSnapshot.productId = products[0].id;
    const cover = page.locator(".category-showcase .collection-photo").nth(1);
    products[2].category = categories[1];
    categories[1].imageUrl = "/fixture/approved";
    await go();
    assert.equal(await cover.locator("img").getAttribute("src"), "/fixture/approved");
    for (const [i, row] of categories.entries()) {
        const link = page.locator(".category-showcase a").nth(i);
        assert.ok((await link.textContent()).includes(row.name));
        assert.equal(await link.getAttribute("href"), "/catalog?category=" + row.slug);
    }
    for (const [i, row] of products.slice(0,2).entries())
        assert.equal(await page.locator(".card-title").nth(i).textContent(), row.name);
    for (const row of categories) {
        await go("catalog?category=" + row.slug);
        assert.equal(await page.locator("main h1").textContent(), row.name);
        assert.ok(await page.locator("main nav").getByText(row.name, { exact: true }).count());
    }
    for (const row of products.slice(0, 2)) {
        await page.goto(base + "products/" + row.slug);
        assert.equal(await page.locator("main h1").textContent(), row.name);
    }
    categories[1].imageUrl = "";
    await go();
    assert.equal(await cover.locator("img").getAttribute("src"), "/fixture/0");
    count = 2;
    await go();
    assert.equal(await cover.locator("svg").count(), 1);
    categories[1].briefType = "Wedding Card";
    await go();
    assert.match(await cover.locator("img").getAttribute("src"), /invitation-portrait/);
    categories[1].imageUrl = "/fixture/broken";
    await go();
    await cover.scrollIntoViewIfNeeded();
    await cover.locator("svg").waitFor();
    console.log("Five fixture names on home, catalog and detail and category fallback chain passed");
    for (const [people, title] of [
        [{ ownerName: "A", ownerIsFounder: true }, "Meet the founder"],
        [{ ownerName: "A" }, "Meet the owner"],
        [{ ownerName: "A", managerPhotoUrl: "/fixture/1" }, "Meet the owner"],
        [{ ownerName: "A", ownerIsFounder: true, managerPhotoUrl: "/fixture/1" }, "Meet the founder"],
        [{ ownerName: "A", ownerIsFounder: true, managerPhotoUrl: "/fixture/broken" }, "Meet the founder"],
        [{ managerPhotoUrl: "/fixture/1" }, "Our studio"],
        [{ ownerName: "A", ownerIsFounder: true, managerName: "M", managerPhotoUrl: "/fixture/1" }, "Meet the team"],
        [{ managerName: "M", managerPhotoUrl: "/fixture/broken" }, "Meet the manager"],
        [{ editorName: "E" }, "Meet the editor"],
        [{ ownerName: "A", ownerIsFounder: true, editorName: "E" }, "Meet the team"],
        [{ ownerExperienceYears: 12 }, "Our studio"], [{}, "Visit the studio"],
    ]) {
        for (const key of ["ownerName","ownerIsFounder","managerName","managerPhotoUrl","editorName","ownerExperienceYears"]) delete shop[key];
        Object.assign(shop, people);
        await go();
        if (people.managerName) {
            await page.locator("#our-studio").scrollIntoViewIfNeeded();
            await page.locator(".studio-team .studio-person bdi").filter({ hasText: "M" }).waitFor();
        }
        await page.locator("#our-studio").scrollIntoViewIfNeeded();
        assert.equal(await page.locator("#our-studio").textContent(), title);
        if (people.managerPhotoUrl === "/fixture/1") {
            assert.equal(await page.locator(".studio-team figure img").getAttribute("alt"),
                people.managerName || people.ownerName || "Studio portrait");
            assert.equal(await page.locator(".studio-team figcaption").count(), Number(Boolean(people.managerName)));
        }
        if (people.managerPhotoUrl === "/fixture/broken") {
            await page.locator(".studio-team .team-art").waitFor();
            assert.equal(await page.locator("#our-studio").textContent(), title);
        }
        if (people.ownerIsFounder) {
            await page.goto(base + "about");
            assert.equal(await page.locator("#our-studio").textContent(), title);
        }
    }
    console.log("Founder verification, portrait failure and team variants passed");
    const contrast = (x,y) => {
        const lum = color => color.match(/\d+/g).slice(0,3).map(channel => {
            const c = Number(channel)/255;
            return c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4;
        }).reduce((sum,c,i) => sum+c*[0.2126,0.7152,0.0722][i],0);
        return (Math.max(lum(x),lum(y))+.05)/(Math.min(lum(x),lum(y))+.05);
    };
    const cta = page.locator(".print-process a");
    assert.equal(await cta.textContent().then(s => s.trim()), "Track or reorder");
    assert.equal(await page.locator(".print-process h2").textContent(), "How to order");
    assert.equal(await page.locator(".print-process h3").last().textContent(), "Pick up or receive delivery");
    await page.keyboard.press("Tab");
    await cta.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    assert.ok(await cta.evaluate(el => el.matches(":focus-visible")));
    const colors = await cta.evaluate(el => {
        const s = getComputedStyle(el);
        return [s.color, s.backgroundColor, s.outlineColor, getComputedStyle(el.parentElement).backgroundColor];
    });
    console.log("CTA colors", colors);
    assert.ok(colors.every(color => /^rgb\(/.test(color)));
    assert.ok(contrast(colors[0],colors[1]) >= 4.5 && contrast(colors[2],colors[3]) >= 3);
    console.log("CTA text and focus contrast", contrast(colors[0], colors[1]).toFixed(2), contrast(colors[2], colors[3]).toFixed(2));
    for (const width of [320,375,768,1280]) {
        for (const lang of ["en","hi","ur"]) {
            await locale(lang);
            await page.setViewportSize({ width, height: 620 });
            await page.locator(".studio-search input").focus();
            await page.setViewportSize({ width, height: 300 });
            await page.evaluate(() => document.querySelector(".studio-search").scrollIntoView({ block: "center" }));
            assert.equal(await intersection(), false);
            assert.ok(await page.locator(".print-process").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        }
    }
    await locale("en");
    const contacts = page.locator("footer address a");
    assert.equal(await contacts.first().getAttribute("href"), "tel:+919876543210");
    assert.equal(await contacts.last().getAttribute("href"), "mailto:" + shop.email);
    assert.ok(await contacts.evaluateAll(links => links.every(link => getComputedStyle(link).textDecorationLine === "underline")));
    await page.setViewportSize({ width: 320, height: 700 });
    const email = "اردو" + "a".repeat(68) + "@example.test";
    for (const [phone, address, num] of [["9876543210", "", 1], ["", email, 1], ["", "", 0]]) {
        Object.assign(shop, { phone, email: address });
        await go();
        assert.equal(await contacts.count(), num);
        assert.ok(await page.locator("footer").evaluate(el => el.scrollWidth <= el.clientWidth));
    }
    await cta.focus();
    await page.keyboard.press("Enter");
    const login = await page.locator("main a[href*='auth/google']").getAttribute("href");
    assert.equal(new URL(login, base).searchParams.get("returnTo"), "/account/orders");
    user = { id: "u", name: "Fixture", role: "customer" };
    await page.reload();
    await page.locator("main a[href='/catalog']").last().waitFor();
    history = [order];
    await page.reload();
    await page.locator("main a[href='/account/orders/" + order._id + "']").click();
    const reorder = page.locator("main a[href*='productId=']");
    assert.equal(await reorder.getAttribute("href"), "/enquiry?productId=" + order.productSnapshot.productId + "&quantity=125");
    await reorder.click();
    await page.locator(".journey form").waitFor();
    assert.equal(await page.locator(".journey input[type=number]").first().inputValue(), "125");
    console.log("Phone, footer, reduced-height search, guest, empty history and reorder passed");
    // Exercise server markup with a stored client preference.
    const { render } = await vite.ssrLoadModule("/src/entry-server.tsx");
    page.on("console", msg => { if (msg.type() === "error" && /hydrat/i.test(msg.text())) errors.push(msg.text()); });
    await page.route(base + "privacy", async route => {
        const shell = await (await route.fetch()).text();
        const { html } = render("/privacy");
        assert.ok(html.includes("Privacy policy"));
        await route.fulfill({ contentType: "text/html", body: shell.replace('<div id="root"></div>', () => '<div id="root">' + html + '</div>') });
    });
    products[0].localizedName = { en: "English override", ur: "   ", hi: "निमंत्रण" };
    products[1].localizedName = {};
    for (const lang of ["hi","ur","en"]) {
        await page.locator("header select").first().selectOption(lang);
        await page.goto(base + "privacy");
        await page.locator("html[lang=" + lang + "][dir=" + (lang === "ur" ? "rtl" : "ltr") + "] article p[lang=en]").first().waitFor();
        assert.equal((await page.locator("h1").textContent()).includes("Privacy policy"), lang === "en");
        await go("catalog");
        assert.equal(await card.locator("h3").textContent(), lang === "hi" ? "निमंत्रण" : "English override");
        assert.equal(await page.locator(".print-card h3").nth(1).textContent(), products[1].name);
    }
    const menu = page.locator("#mobile-navigation");
    const trigger = page.locator("button[aria-controls=mobile-navigation]");
    const bell = page.locator("header button[aria-label*='Unread']");
    const pair = async el => el.evaluate(element => {
        let parent = element;
        while (getComputedStyle(parent).backgroundColor === "rgba(0, 0, 0, 0)") parent = parent.parentElement;
        return [getComputedStyle(element).color, getComputedStyle(parent).backgroundColor];
    });
    const measure = async element => {
        await element.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
        const colors = await pair(element);
        assert.ok(colors.every(color => /^rgb\(/.test(color)), colors.join("/"));
        console.log("Menu", ...colors, contrast(...colors).toFixed(2));
        assert.ok(contrast(...colors) >= 4.5);
    };
    for (const [width,height] of [[568,320],[284,160]]) {
        await page.setViewportSize({width,height});
        await bell.click();
        await measure(page.locator("header [role=region] p").nth(1));
        await trigger.click();
        await menu.waitFor();
        assert.equal(await page.locator("header [role=region]").count(), 0);
        const links = menu.locator("a,button");
        assert.ok(await links.count() >= 7);
        for (let i=0; i<await links.count(); i++) {
            await page.keyboard.press("Tab");
            assert.equal(await links.nth(i).evaluate(el => el === document.activeElement), true);
            await links.nth(i).scrollIntoViewIfNeeded();
            const box = await links.nth(i).boundingBox();
            assert.ok(box.y >= 63 && box.y + box.height <= height + 1, JSON.stringify(box));
        }
        await page.keyboard.press("Escape");
        assert.equal(await trigger.evaluate(el => document.activeElement === el),true);
        await trigger.click();
        await measure(menu.locator("nav p").first());
        await measure(links.nth(1));
        await measure(links.first());
        await links.first().hover();
        await measure(links.first());
        await page.mouse.down();
        await measure(links.first());
        await page.mouse.move(0,0);
        await page.mouse.up();
        await page.keyboard.press("Tab");
        await links.first().focus();
        await measure(links.first());
        await bell.click();
        assert.equal(await menu.count(),0);
        await page.keyboard.press("Escape");
        assert.equal(await bell.evaluate(el => document.activeElement === el),true);
    }
    console.log("Hydration, legal language, fallback, keyboard navigation and competing layers passed");
    }
    category.designSourcePolicy = "studio_or_customer_artwork";
    const checkout = "enquiry?productId=" + products[0].id + "&quantity=125";
    const next = page.locator(".checkout-action button");
    const main = page.locator("main");
    for (const lang of ["hi","ur"]) {
        const ur = lang === "ur";
        await page.setViewportSize({width: 375,height:700});
        user = undefined;
        await page.goto(base + checkout);
        await page.locator("header select").first().selectOption(lang);
        await next.click();
        await page.getByText(ur ? "Google سے آگے بڑھیں" : "Google से आगे बढ़ें", {exact:true}).first().waitFor();
        user = { id:"u", name:"Fixture", role:"customer", email:"test@example.test", csrfToken:"test" };
        Object.assign(order, { state:"PENDING_ADVANCE", amountPaid: 0, balanceDue:100, priceSnapshot:{totalPaise:100,advancePaise:50},
            paymentSummary:{outstandingPaise:100,settledPaise:0} });
        proofs = [];
        submitted = decision = undefined;
        await page.reload();
        const qty = page.locator(".journey input[type=number]").first();
        await qty.fill("");
        await main.getByText(ur ? "کاپیوں کی تعداد لکھیں۔" : "प्रतियों की संख्या लिखें।").waitFor();
        const before = estimates;
        await qty.fill("150");
        await next.click();
        assert.ok(estimates > before);
        const brief = page.locator("#designBrief");
        await brief.fill("    ");
        await next.click();
        await page.locator("#designBrief-error").waitFor();
        await brief.fill(ur ? "آرڈر 124" : "ऑर्डर 124");
        await next.click();
        await page.locator("#name").fill(ur ? "عرفان" : "इरफ़ान");
        await page.locator("#phone").fill("9876543210");
        await next.click();
        await next.click();
        await page.waitForURL("**/account/orders/" + order._id);
        await main.getByRole("button", {name:ur ? /محفوظ پیشگی ادائیگی/ : /सुरक्षित अग्रिम भुगतान/}).waitFor();
        assert.match(submitted, /name="fulfillmentMode"\s+pickup/);
        assert.match(submitted, /name="quantity"\s+150/);
        assert.match(submitted, /name="expectedAdvancePaise"\s+50/);
        assert.match(submitted, /studio_request/);
        await page.evaluate(() => {
            window.Razorpay = class {
                constructor(config) { this.config = config; }
                on(_, fn) { this.fail = fn; }
                open() { this.fail(); this.config.modal.ondismiss(); }
            };
        });
        await main.getByRole("button", {name:ur ? /محفوظ پیشگی ادائیگی/ : /सुरक्षित अग्रिम भुगतान/}).click();
        await main.getByText(ur ? /ادائیگی ناکام/ : /भुगतान असफल/).waitFor();
        order.state = "PROOF_SHARED";
        proofs = [{ _id: "proof", version: 2, customerDecision: "pending" }];
        await page.reload();
        await main.locator("input[type=checkbox]").first().check();
        const decided = page.waitForResponse(r => r.url().endsWith("/decision"));
        await main.getByText(ur ? "چھپائی کی منظوری دیں" : "छपाई की मंज़ूरी दें").click();
        await decided;
        assert.equal(decision.decision, "approved");
        await page.goto(base + "track/fixture");
        await main.getByText(ur ? "پروف دیکھیں" : "प्रूफ़ जाँचें", {exact:true}).waitFor();
        assert.equal(await main.locator("bdi").filter({hasText:order.orderNumber}).count(),1);
        order.state = "COMPLETED";
        await page.goto(base + "account/orders/" + order._id);
        await main.locator("a[href*='productId=']").click();
        await qty.waitFor();
        assert.equal(await qty.inputValue(), "125");
        console.log(lang, "sign-in, invalid inputs, quote refresh, order, payment failure, proof, tracking and reorder passed");
    }
    }
    user = { id:"u", name:"Fixture", role:"customer", csrfToken:"test" };
    await page.goto(base + "account/profile");
    const street = page.locator("#addr-line1");
    await street.fill("x".repeat(180) + "7");
    await page.locator("#addr-recipient").fill("عرفان");
    await page.locator("#addr-phone").fill("abc");
    await page.locator("#addr-city").fill("दिल्ली");
    await page.locator("#addr-postal").fill("12345");
    const submitAddress = page.locator("form button[type=submit]").last();
    await submitAddress.click();
    await page.locator("#addressLine1-error").waitFor();
    assert.equal(await page.locator("form [aria-invalid=true]").count(),3);
    assert.equal(await street.inputValue(),"x".repeat(180)+"7");
    assert.equal(addressSaves,0);
    await street.fill("x".repeat(179)+"7");
    await page.locator("#addr-phone").fill("9876543210");
    await page.locator("#addr-postal").fill("110025");
    await submitAddress.click();
    await page.waitForFunction(() => document.querySelector("#addr-line1")?.value === "");
    assert.equal(addressSaves,1);
    console.log("Address rejection, draft retention and corrected submission passed");
    alerts = [{ _id:"c".repeat(24), title:"Test proof", message:"A new proof", targetPath:"/account/orders/"+order._id,
        readAt:"2026-11-08" }];
    await page.evaluate(() => localStorage.setItem("afa-language", "en"));
    await page.reload();
    await page.getByRole("button",{name:/Unread updates/}).click();
    await page.getByRole("button",{name:/Test proof/}).click();
    await page.waitForURL("**/account/orders/"+order._id);
    await page.locator("main bdi").filter({hasText:order.orderNumber}).first().waitFor();
    alerts=[];
    console.log("Notification reached the expected customer order");
    user = { id:"a", name:"Staff", role:"admin", csrfToken:"test" };
    await page.setViewportSize({width: 768, height: 720});
    await page.goto(base + "admin/enquiry/" + order._id);
    const region = page.getByRole("region", {name:"Submitted Content"});
    await page.locator("[aria-labelledby=submitted-heading][tabindex='0']").waitFor();
    if (process.env.AXE_PATH) {
        for (const [width,height] of [[320,700],[375,700],[768,720],[1280,900],[568,320],[284,160]]) {
            await page.setViewportSize({width,height});
            await accessibility("admin-proof");
        }
        await page.setViewportSize({width:768,height:720});
    }
    await region.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    assert.ok(await region.evaluate(el => el === document.activeElement && el.matches(":focus-visible")));
    await page.keyboard.press("PageDown");
    await page.waitForFunction(() => document.querySelector("[aria-labelledby=submitted-heading]").scrollTop > 0);
    await page.keyboard.press("Tab");
    const file = page.getByLabel(/Upload exported design/);
    assert.ok(await file.evaluate(el => document.activeElement === el));
    await file.setInputFiles({name:"bad.txt", mimeType:"text/plain", buffer:Buffer.from("a")});
    await page.getByRole("alert").filter({hasText:/non-empty file/}).waitFor();
    assert.ok(await file.evaluate(el => el.getAttribute("aria-describedby").split(" ").some(id => document.getElementById(id)?.role === "alert")));
    await page.keyboard.press("Tab");
    assert.ok(await page.getByLabel("Internal notes").evaluate(el => document.activeElement === el));
    if (process.env.VIRTUAL_READER) {
        const bundle = await build({ configFile:false, logLevel:"error", define:{"process.env.NODE_ENV":'"production"'},
            build:{ write:false, lib:{ entry:process.env.VIRTUAL_READER, name:"Guidepup", formats:["iife"] } } });
        await page.addScriptTag({content:bundle[0].output[0].code});
        const speech = await page.evaluate(async () => {
            const { virtual } = window.Guidepup;
            await virtual.start({container:document.querySelector("main")});
            try {
                for (let n=0; n<300 && await virtual.lastSpokenPhrase() !== "end of document"; n++) await virtual.next();
                return (await virtual.spokenPhraseLog()).join(" ");
            } finally { await virtual.stop(); }
        });
        for (const word of ["Submitted Content","Upload exported design","non-empty file","Internal notes"])
            assert.ok(speech.includes(word), word + " missing: " + speech.slice(-690));
        console.log("Virtual screen reader confirmed region, labels and validation message");
    }
    briefLines = 1;
    await page.reload();
    await region.waitFor();
    assert.equal(await region.getAttribute("tabindex"),null);
    console.log("Long and short submissions, proof labels, rejection and keyboard scrolling passed");
    await page.evaluate(() => localStorage.setItem("afa-language", "en"));
    products[0].category = category;
    for (const template of templates) template.productId = products[0].id;
    category.designSourcePolicy = "admin_template_only";
    await page.goto(base + "enquiry?productId=" + products[0].id);
    await page.locator(".checkout-action button").click();
    const red = page.getByRole("button",{ name:/Flowers · RED · Version 1/ }).and(page.locator(".template"));
    const blue = page.getByRole("button",{ name:/Flowers · BLUE · Version 2/ }).and(page.locator(".template"));
    await page.getByRole("button",{name:/Retry preview · Flowers · RED/}).click();
    await red.getByText("Preview unavailable.").waitFor();
    await red.focus();
    await page.keyboard.press("Enter");
    assert.equal(await red.getAttribute("aria-pressed"),"true");
    assert.equal(await blue.getAttribute("aria-pressed"),"false");
    await blue.click();
    assert.equal(await red.getAttribute("aria-pressed"),"false");
    templates[0].previewUrl="/fixture/0";
    await page.reload();
    await page.locator(".checkout-action button").click();
    await red.locator("img").waitFor();
    assert.equal(await red.locator("img").getAttribute("src"),"/fixture/0");
    console.log("Identical titles, keyboard selection, failed preview, retry and URL replacement passed");

    async function checkToggle(button, expected) {
        const before = toggles.length;
        const ask = async accept => {
            await button.waitFor();
            const prompt = page.waitForEvent("dialog");
            const click = button.evaluate((el, twice) => {el.click(); if (twice) el.click();}, accept);
            const dialog = await prompt;
            assert.match(dialog.message(),expected);
            if (accept) await dialog.accept(); else await dialog.dismiss();
            await click;
        };
        await ask(false);
        assert.equal(toggles.length,before);
        await ask(true);
        await page.getByText(/Fixture rejection/).first().waitFor();
        assert.deepEqual(toggles.slice(before),[{isActive:false,expectedVersion:4}]);
        await button.waitFor();
    }
    await page.goto(base + "admin/catalog?tab=templates&product=" + products[0].id);
    const draftTitle = page.getByLabel("Template title");
    await draftTitle.fill("Keep this draft");
    const deactivate = page.getByRole("button",{name:"Deactivate",exact:true});
    await checkToggle(deactivate,/Flowers.*RED.*last active template/);
    assert.equal(await draftTitle.inputValue(),"Keep this draft");
    await page.goto(base + "admin/settings");
    await page.getByText("Checkout coupons",{exact:true}).click();
    await checkToggle(deactivate,/FESTIVAL/);
    console.log("Template and coupon cancel, duplicate clicks, versioned saves, last choice and failure passed");
    }
    assert.deepEqual(errors, []);
} catch (error) {
    console.error((await page.locator("body").innerText()).slice(0,1100));
    throw error;
} finally {
    await browser.close();
    await vite.close();
}
