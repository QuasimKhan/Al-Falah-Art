// Optional extended coverage. Run storefront.mjs and staff.mjs with --matrix
// and AXE_PATH pointing to the local axe-core 4.14.0 browser bundle.
import assert from "node:assert/strict";

const screens = [{width:390,height:844},{width:768,height:1024},{width:1440,height:900}];
const issues = [];
async function scan(page, label) {
    assert.ok(process.env.AXE_PATH, "Set AXE_PATH for --matrix");
    if (!await page.evaluate(() => !!window.axe)) await page.addScriptTag({ path: process.env.AXE_PATH });
    const result = await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const root = document.documentElement;
        const report = await window.axe.run(document, {
            runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]},
        });
        return {
            width:innerWidth, lang:root.lang, dir:root.dir, overflow:root.scrollWidth-innerWidth,
            h1:document.querySelectorAll("h1").length, main:document.querySelectorAll("main").length,
            incomplete:report.incomplete.map(item=>[item.id,item.nodes.map(node=>node.target)]),
            violations:report.violations.map(item=>[item.impact,item.id,item.nodes[0].target,item.nodes[0].failureSummary]),
        };
    });
    console.log("scan",label,JSON.stringify(result));
    if (result.overflow>1 || result.h1!==1 || result.main!==1 || result.violations.length) issues.push({label,...result});
    if (process.env.UI_CAPTURES) await page.screenshot({
        path:process.env.UI_CAPTURES+"/"+result.width+"-"+result.lang+"-"+label+".png",
    });
}

export async function shopMatrix(page, base, data) {
    const {category, products, order, signIn} = data;
    category.designSourcePolicy = "studio_or_customer_artwork";
    products[1].printVariants.push({...products[1].printVariants[0],id:"v2",label:"Second size"});
    const go = async (path, selector="main h1") => {
        await page.goto(base + path);
        await page.locator(selector).first().waitFor();
    };
    for (const size of screens) for (const lang of ["en","hi","ur"]) {
        signIn(false);
        await page.setViewportSize(size);
        await go("", ".print-card");
        await page.locator("header select").first().selectOption(lang);
        await page.locator(".home-page[lang="+lang+"]").waitFor();
        await scan(page,"home");
        await page.locator(".card-track").first().focus();
        await scan(page,"rail");
        await go("catalog", ".print-card");
        await scan(page,"catalog");
        await go("catalog?category=premium-card&q=zzz","main section[role=status] button");
        await scan(page,"empty");
        await page.locator("main section[role=status] button").click();
        await page.locator(".print-card").first().waitFor();
        assert.equal(new URL(page.url()).searchParams.get("category"),category.slug);
        await go("products/print-2");
        await scan(page,"area");
        await go("products/print-1",".checkout-action");
        await scan(page,"detail");
        const next = page.locator(".checkout-action button");
        await next.click();
        await page.locator("main").getByText(/Google/).first().waitFor();
        await scan(page,"handoff");
        signIn(true);
        await go("enquiry?productId="+products[0].id+"&quantity=125",".journey input[type=number]");
        await page.locator(".journey input[type=number]").first().fill("150");
        await next.click();
        await page.locator("#designBrief").fill("नमस्ते سلام 124");
        await scan(page,"brief");
        await next.click();
        await page.locator("#name").fill("Fixture");
        await page.locator("#phone").fill("9876543210");
        await scan(page,"contact");
        await next.click();
        await page.locator("#phone").waitFor({state:"hidden"});
        await scan(page,"review");
        await go("account/orders","a[href*='/account/orders/"+order._id+"']");
        await scan(page,"history");
        await go("account/orders/"+order._id);
        await page.locator("main input[type=checkbox]").first().check();
        await scan(page,"proof");
        await go("track/fixture");
        await scan(page,"track");
        await go("account/profile","main input");
        await scan(page,"profile");
        signIn(false);
        await go("admin/login");
        await scan(page,"login");
    }
    assert.deepEqual(issues, []);
}

export async function staffMatrix(page, base, fixtures) {
    const {customer,legacy,product,category,job} = fixtures;
    legacy.canUploadProof = true;
    legacy.proofVersion = 1;
    legacy.formData.title = "नमस्ते سلام Test";
    const go = async (path="", selector=".admin-main h1") => {
        await page.goto(base+"admin"+path);
        await page.locator(selector).first().waitFor();
    };
    const click = name => page.getByText(name,{exact:true}).first().click();
    async function sheet(label) {
        const trigger = page.getByRole("button",{name:label,exact:true}).first();
        await trigger.focus();
        await page.keyboard.press("Enter");
        await page.getByRole("dialog").waitFor();
        await scan(page,label.replaceAll(" ","-"));
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").waitFor({state:"hidden"});
        assert.equal(await trigger.evaluate(el=>el===document.activeElement),true,label);
    }
    for (const size of screens) {
        await page.setViewportSize(size);
        await go("",".queue-list");
        await scan(page,"dashboard");
        await page.locator("select[name=choice]").focus();
        await scan(page,"refund");
        job.state="DESIGNING";
        await go("/orders",".order-card");
        await scan(page,"orders");
        await click("Download order history");
        await page.getByText(/500 matching records/).waitFor();
        await scan(page,"export");
        await sheet("Share proof");
        await sheet("Job sheet");
        await go("/orders?queue=legacy","a[href*='/admin/enquiry/']");
        await scan(page,"legacy");
        await go("/enquiry/"+legacy._id);
        await scan(page,"enquiry");
        await click("Contact, dates and records");
        await scan(page,"records");
        await go("/customers","tbody");
        await scan(page,"customers");
        await go("/customers/"+customer._id);
        await scan(page,"customer");
        await go("/settings","details");
        await scan(page,"settings");
        await page.locator("details").evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
        await scan(page,"settings-expanded");
        await page.locator("select[name=outcome]").focus();
        await scan(page,"mail");
        for (const [tab,add] of [["products","Add product"],["categories","Add category"]]) {
            await go("/catalog?tab="+tab,".admin-catalog form, .admin-catalog h1");
            await page.getByRole("button",{name:"Edit",exact:true}).waitFor();
            await scan(page,tab);
            await click(add);
            await scan(page,tab+"-add");
            await click(add);
            await click("Edit");
            await scan(page,tab+"-edit");
        }
        await go("/catalog?tab=print&product="+product._id);
        await page.getByText("Edit print options").waitFor();
        await scan(page,"print");
        await click("Set defaults for a category");
        await page.getByLabel("Choose a category").first().selectOption(category._id);
        await scan(page,"defaults");
        await click("Photos, sizes, prices and questions");
        await page.locator(".setup-form details").evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
        await scan(page,"variants");
        await click("Edit print options");
        await scan(page,"options");
        for(const tab of ["templates","stock"]) {
            await go("/catalog?tab="+tab,".admin-catalog form select");
            await scan(page,tab);
            await page.locator(".admin-catalog form select").first().selectOption(product._id);
            await scan(page,tab+"-selected");
        }
        for (const [state,label,mode="pickup",due=0] of [
            ["DESIGNING","Cancel order"],["READY_FOR_DISPATCH","Dispatch parcel","courier"],
            ["READY_FOR_PICKUP","Record payment","pickup",100],["READY_FOR_PICKUP","Confirm pickup"],
            ["DISPATCHED","Confirm delivery","courier"],["REFUND_PENDING","Verify refund"],
            ["PRINTING","Start quality check"],["ARTWORK_REVIEW","Request new artwork"],
        ]) {
            job.state=state;
            job.fulfillmentMode=mode;
            job.paymentSummary.outstandingPaise=due;
            await go("/orders",".order-card");
            await sheet(label);
        }
    }
    assert.deepEqual(issues,[]);
}

async function catalogRecovery(page, catalog) {
    const search = page.locator("#catalog-search");
    const prints = page.locator("main .print-card a");
    const submit = async value => {
        await search.fill(value);
        await search.press("Enter");
    };
    const delayed = Promise.withResolvers();
    const release = Promise.withResolvers();
    let timedOut = true;
    await page.route(catalog, async route => {
        const term = new URL(route.request().url()).searchParams.get("search");
        if (term === "older") {
            delayed.resolve();
            await release.promise;
            return route.fulfill({json:{data:[]}});
        }
        if (term === "timeout" && timedOut) return route.abort("timedout");
        return route.fallback();
    });
    const viewport = await page.context().newCDPSession(page);
    const network = settings => viewport.send("Network.emulateNetworkConditions", settings);
    try {
        await network({offline:false,latency:400,downloadThroughput:50000,uploadThroughput:50000,connectionType:"cellular3g"});
        await submit("older");
        await delayed.promise;
        const frame = page.locator("main .print-card-photo").first();
        const pending = await frame.boundingBox();
        await scan(page,"catalog-pending");
        await submit("newer");
        await prints.first().waitFor();
        release.resolve();
        await page.waitForLoadState("networkidle");
        assert.equal(await search.inputValue(),"newer");
        assert.equal(await prints.count(),4);
        const loaded = await frame.boundingBox();
        assert.deepEqual([pending.width,pending.height],[loaded.width,loaded.height]);
    } finally {
        release.resolve();
        await network({offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
        await viewport.detach();
    }
    await submit("timeout");
    const retry = page.getByRole("button",{name:"Retry",exact:true});
    await retry.waitFor();
    assert.equal(await search.inputValue(),"timeout");
    timedOut = false;
    await retry.click();
    await prints.first().waitFor();
    await page.context().setOffline(true);
    try {
        await page.waitForFunction(()=>!navigator.onLine);
        await submit("reconnect");
        await page.getByText("Reconnect to load prints.").waitFor();
        await scan(page,"catalog-offline");
    } finally {
        await page.context().setOffline(false);
    }
    await prints.first().waitFor();
    assert.equal(await search.inputValue(),"reconnect");
    await page.unroute(catalog);
    console.log("Throttled catalog geometry, superseded response, timeout, offline and reconnect passed");
}

export async function shopEdges(page,base,products) {
    await page.addInitScript(()=>{
        try {
            localStorage.setItem("afa-recent","{damaged");
            localStorage.setItem("afa-language","unsupported");
        } catch { /* The last case disables storage entirely. */ }
    });
    const go=async path=>{await page.goto(base+path); await page.locator("main h1").first().waitFor();};
    const catalog = "**/api/v1/catalog/products?*";
    let fail = true;
    await page.route(catalog,route => fail ? route.fulfill({status:500,json:{message:"Fixture outage"}}) : route.fallback());
    await go("catalog");
    await page.locator("main section[role=alert]").waitFor();
    assert.equal(await page.locator("main [role=alert]").count(),1);
    await scan(page,"outage");
    fail = false;
    await page.getByRole("button",{name:"Retry",exact:true}).click();
    await page.locator(".print-card").first().waitFor();
    await page.unroute(catalog);
    await catalogRecovery(page, catalog);
    products[0].name = "X".repeat(180);
    products[0].pricingSlabs = [{minQty:10,maxQty:null,unitPricePaise:12345678}];
    products[1].printVariants[0].tiers = [{minQty:10,maxQty:null,unitPricePaise:0}];
    products[2].imageUrl = "";
    products[2].gallery = [];
    products[3].imageUrl = "/fixture/broken";
    products[3].gallery = [products[3].imageUrl,products[3].imageUrl];
    await go("catalog");
    await page.locator(".print-card").nth(3).waitFor();
    const cards = page.locator(".print-card");
    for (const width of [320,390,768,1440]) {
        await page.setViewportSize({width,height:844});
        for (const lang of ["en","hi","ur"]) {
            await page.locator("header select").first().selectOption(lang);
            await page.evaluate(()=>document.fonts.ready);
            const values=await cards.evaluateAll(nodes=>nodes.map(node=>{
                const rate=node.querySelector(".print-card-price");
                const amount=rate.querySelector(".amount");
                return {top:Math.round(node.getBoundingClientRect().top),y:rate.querySelector("strong").getBoundingClientRect().top,
                    content:amount?.textContent, fit:rate.scrollWidth<=rate.clientWidth+1,
                    controls:node.querySelectorAll("button").length};
            }));
            assert.match(values[0].content,/1,23,456\.78/);
            assert.match(values[1].content,/0\.00/);
            assert.equal(values[2].controls+values[3].controls,0);
            for(const item of values) {
                assert.ok(item.fit,JSON.stringify({width,lang,values}));
                for(const other of values) if(other.top===item.top)
                    assert.ok(Math.abs(other.y-item.y)<=2,JSON.stringify({width,lang,values}));
            }
        }
    }
    await cards.nth(3).scrollIntoViewIfNeeded();
    await cards.nth(3).locator('[role="img"]').waitFor();
    const dots=cards.first().locator(".card-dots button");
    await dots.first().focus();
    for(const [key,i] of [["ArrowLeft",1],["End",11],["Home",0],["ArrowRight",11],["Space",11],["Enter",11]]) {
        await page.keyboard.press(key);
        await page.waitForFunction(i=>document.querySelectorAll(".card-dots button")[i].hasAttribute("aria-current"),i);
        assert.equal(await cards.first().locator(".card-dots [aria-current]").count(),1);
    }
    await go("products/print-1");
    await page.locator("header select").first().selectOption("ur");
    await page.locator("html[dir=rtl]").waitFor();
    const thumbs=page.locator("main button[aria-pressed]:has(img)");
    await thumbs.first().focus();
    for(const [key,i] of [["ArrowLeft",1],["End",11],["Home",0],["ArrowRight",11]]) {
        await page.keyboard.press(key);
        assert.equal(await thumbs.nth(i).getAttribute("aria-pressed"),"true");
    }
    await page.addInitScript(()=>Object.defineProperty(window,"localStorage",{get(){throw new Error("denied")}}));
    await go("catalog");
    await page.locator(".print-card").first().waitFor();
    assert.deepEqual(issues,[]);
    console.log("Outage retry, storage denial, whole INR baselines, broken and duplicate images and RTL galleries passed");
}

export async function staffEdges(page, base, count, productId) {
    const rows = page.locator(".customer-records tbody tr");
    const click = name => page.getByRole("button",{name,exact:true}).click();
    for (const size of [{width:320,height:640}, ...screens]) {
        await page.setViewportSize(size);
        await page.goto(base+"admin/customers");
        await rows.nth(count-1).waitFor();
        const table = page.getByRole("table",{name:"Customers and outstanding balances"});
        assert.equal(await table.getByRole("columnheader").count(),6);
        assert.match(await rows.first().innerText(),/1,23,456\.78/);
        assert.doesNotMatch(await table.innerText(),/NaN|undefined/);
        await scan(page,"customers-long");
        await rows.first().getByRole("link").focus();
        await page.keyboard.press("Tab");
        assert.ok(await rows.nth(1).getByRole("link").evaluate(el=>el===document.activeElement));
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Enter");
        await page.getByRole("table",{name:"Customer order history"}).waitFor();
        assert.equal(await rows.count(),count);
        await scan(page,"history-long");
        await page.goBack();
        await page.getByLabel("Search customers").fill("no-match");
        await page.getByText("No customer records found.").waitFor();
        assert.equal(await page.getByRole("table").count(),0);
    }
    await page.setViewportSize(screens[0]);
    await page.goto(base+"admin/catalog?tab=categories");
    await click("Edit");
    const file = page.getByLabel("Cover photo (optional)",{exact:true}).last();
    const png = {name:"fixture.png",mimeType:"image/png",buffer:Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=","base64")};
    await file.setInputFiles(png);
    const preview = page.locator('img[alt$="new cover preview"]');
    await preview.evaluate(img=>img.decode());
    const good = await preview.getAttribute("src");
    for (const invalid of [
        { ...png, name:"fixture.txt", mimeType:"text/plain" },
        { ...png, buffer:Buffer.alloc(10*1024*1024+1) },
    ]) {
        await file.setInputFiles(invalid);
        await click("Save changes");
        assert.equal(await file.evaluate(input=>!input.validity.valid && input===document.activeElement),true);
        assert.equal(await preview.getAttribute("src"),good);
        await scan(page,"category-invalid-"+invalid.name);
    }
    await file.setInputFiles(png);
    assert.ok(await file.evaluate(input=>input.validity.valid));
    await page.getByLabel("Field label · Cards").fill("دعوت का समय");
    await click("Add field");
    await scan(page,"category-question");
    page.once("dialog",dialog=>dialog.accept());
    await click("Close");
    await page.getByRole("button",{name:"Edit",exact:true}).waitFor();
    assert.equal(await preview.count(),0);
    await page.goto(base+"admin/catalog?tab=products");
    await click("Edit");
    const tier = page.getByLabel("From copies",{exact:true}).last();
    await click("Add quantity tier");
    await page.waitForFunction(()=>document.activeElement.closest("label")?.innerText.includes("From copies"));
    assert.ok(await tier.evaluate(el=>el===document.activeElement));
    await click("Remove quantity tier 2");
    await page.waitForFunction(()=>document.activeElement.closest("label")?.innerText.includes("From copies"));
    assert.ok(await tier.evaluate(el=>el===document.activeElement));
    page.once("dialog",dialog=>dialog.accept());
    await click("Close");
    await page.goto(base+"admin/catalog?tab=print&product="+productId);
    await page.getByText("Photos, sizes, prices and questions",{exact:true}).click();
    await page.getByText("Questions for customers",{exact:true}).click();
    await page.locator(".setup-form").getByRole("combobox",{name:/Customer questions/}).selectOption("own");
    await click("+ Add question");
    await page.waitForFunction(()=>document.activeElement.matches('input[lang="en"]'));
    const form = page.locator(".setup-form");
    const hindi = form.locator('input[lang="hi"]').first();
    const urdu = form.locator('input[lang="ur"]').first();
    await hindi.fill("विवाह का स्थान");
    await urdu.fill("تقریب کا مقام");
    await click("+ Add question");
    page.once("dialog",dialog=>dialog.accept());
    await click("Remove question 2");
    await page.waitForFunction(()=>document.activeElement.matches('input[lang="en"]'));
    assert.equal(await hindi.inputValue(),"विवाह का स्थान");
    assert.equal(await urdu.inputValue(),"تقریب کا مقام");
    await scan(page,"variant-question");
    page.once("dialog",dialog=>dialog.accept());
    await click("Products");
    await page.waitForURL("**/catalog?tab=products");
    await page.goto(base+"admin/settings");
    const delivery = page.locator("summary").filter({hasText:"Payments, delivery"});
    await delivery.click();
    await page.getByLabel(/Minimum delivery charge/).fill("140");
    const maximum = page.getByLabel(/Maximum delivery charge/);
    await delivery.click();
    assert.ok(await page.getByRole("button",{name:"Save website settings"}).isDisabled());
    await click("Fix the maximum delivery charge to save");
    assert.ok(await maximum.evaluate(el=>el===document.activeElement && el.ariaInvalid==="true"));
    await scan(page,"settings-invalid");
    await maximum.fill("150");
    assert.ok(await page.getByRole("button",{name:"Save website settings"}).isEnabled());

    assert.deepEqual(issues,[]);
    console.log("Record reflow, empty search, keyboard, bad replacement, retry and draft discard passed");
}

export async function proofEdges(page,base,order,proofs,expire) {
    const path = base+"account/orders/"+order._id;
    const requests = [];
    const reply = Promise.withResolvers();
    const decisionPath = "**/proofs/*/decision";
    await page.route(decisionPath,async route=>{
        requests.push([route.request().url(),route.request().postDataJSON()]);
        await reply.promise;
        return route.fulfill({status:409,json:{message:"Proof changed"}});
    });
    await page.goto(path);
    const note = page.getByLabel(/Revision notes/);
    const approve = page.getByRole("button",{name:"Approve for print"});
    const revise = page.getByRole("button",{name:"Request changes"});
    await note.fill("   ");
    assert.ok(await revise.isDisabled());
    assert.ok(await approve.isDisabled());
    const text="رنگ बदलें 124 ".repeat(70);
    await note.fill(text);
    assert.ok(await revise.isEnabled());
    assert.equal(await note.getAttribute("maxlength"), "4000");
    assert.ok(await page.getByLabel(/I checked spelling/).isDisabled());
    assert.ok(await approve.isDisabled());
    await revise.evaluate(node=>{node.click();node.click();});
    await page.waitForFunction(()=>document.querySelectorAll("main button[aria-busy=true]").length===2);
    proofs.unshift({_id:"latest",version:3,customerDecision:"pending"});
    reply.resolve();
    await page.locator("main [role=alert]").first().waitFor();
    assert.equal(requests.length,1);
    assert.ok(requests[0][0].endsWith("/proofs/proof/decision"));
    assert.deepEqual(requests[0][1],{decision:"changes_requested",comment:text.trim()});
    await page.getByText(/Proof version 3/).waitFor();
    assert.equal(await note.inputValue(),"");
    assert.ok(await revise.isDisabled());
    await scan(page,"proof-conflict");
    await page.getByLabel(/I checked spelling/).check();
    assert.ok(await approve.isEnabled());
    await note.fill("Correct this copy");
    assert.ok(await approve.isDisabled());
    await page.unroute(decisionPath);
    expire();
    await page.reload();
    await page.getByRole("heading",{name:"Sign in to view this order"}).waitFor();
    await page.waitForLoadState("networkidle");
    assert.equal(page.url(),path);
    assert.equal(await note.count(),0);
    assert.ok(!(await page.locator("main").innerText()).includes(order.orderNumber));
    await scan(page,"proof-guest");
    console.log("Proof confirmation, long notes, conflict, new version and expired access passed");
}

export async function courierEdges(page,base,products,order) {
    // A lost response must lead to an outcome check with the same reference.
    const sends = [], lookups = [];
    const path = "**/api/v1/orders";
    await page.route(path,route=>{
        sends.push({key:route.request().headers()["idempotency-key"],data:route.request().postData()});
        return route.abort("timedout");
    });
    await page.route(path+"/submission",route=>{
        lookups.push(route.request().headers()["idempotency-key"]);
        return route.fulfill({json:{data:{id:order._id,orderNumber:order.orderNumber}}});
    });
    await page.setViewportSize(screens[0]);
    await page.goto(base+"enquiry?productId="+products[0].id+"&quantity=125");
    const next = page.locator(".checkout-action button");
    await page.getByRole("button",{name:"Home Delivery"}).click();
    await next.click();
    await page.getByRole("button",{name:"Upload artwork"}).click();
    await page.locator('main input[type="file"]').setInputFiles({
        name:"fixture.pdf", mimeType:"application/pdf", buffer:Buffer.from("%PDF-1.4\n%%EOF"),
    });
    await next.click();
    const fields = {name:"Test Buyer",phone:"9876543210",addressLine1:"12 Studio Lane",
        city:"Azamgarh",state:"Uttar Pradesh",postalCode:"276121"};
    for (const [id,value] of Object.entries(fields)) await page.locator("#"+id).fill(value);
    await next.click();
    const back = page.locator(".journey-head button");
    await page.getByRole("button",{name:"Edit print options"}).waitFor();
    await back.click();
    for (const [id,value] of Object.entries({...fields,phone:"+919876543210"})) assert.equal(await page.locator("#"+id).inputValue(),value);
    await next.click();
    await page.getByRole("button",{name:"Edit print options"}).waitFor();
    await scan(page,"courier");
    await next.evaluate(button=>{ button.click(); button.click(); });
    await page.getByRole("link",{name:/Open order/}).waitFor();
    assert.equal(sends.length,1);
    assert.ok(sends[0].key);
    assert.deepEqual(lookups,[sends[0].key]);
    assert.match(sends[0].data,/name="fulfillmentMode"\s+courier/);
    assert.match(sends[0].data,/name="expectedTotalPaise"\s+100/);
    assert.match(sends[0].data,/filename="fixture.pdf"/);
    assert.ok(await next.isDisabled());
    await scan(page,"order-check");
    await page.unroute(path);
    await page.unroute(path+"/submission");
    console.log("Artwork, delivery, edit return and single submission after ambiguous response passed");
}
