// Run from client/. Both staff contexts share only this in-memory API.
import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "@playwright/test";

process.env.VITE_API_URL = "/api";
const vite = await createServer({server:{host:"127.0.0.1",port:0,hmr:false},logLevel:"error"});
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
const category = { _id:"a".repeat(24),__v:4,name:"Cards",slug:"cards",isActive:true,formSchema:[],formSchemaVersion:1,
    designSourcePolicy:"studio_or_customer_artwork" };
const product = { _id:"b".repeat(24),__v:1,name:"Invitations",isActive:true,categoryId:category._id,
    pricingSlabs:[{minQty:1,maxQty:null,unitPricePaise:300}] };
const settings = { _id:"c".repeat(24),__v:2,shopName:"Studio",ownerIsFounder:false,offerBanner:{isEnabled:false},
    advancePaymentPercent:20,deliveryChargeMode:"flat",flatDeliveryChargePaise:0,minimumDeliveryChargePaise:0,
    maximumDeliveryChargePaise:12000,processingDays:3,deliveryDays:2 };
const customer = { _id:"d".repeat(24),name:"Test Buyer",phone:"9876543210",orderCount:0,settledPaise:0,duesPaise:0 };
const legacy = { _id:"e".repeat(24),__v:5,quantity:20,status:"Submitted",balanceDue:0,formData:{title:"Title"},
    recordSnapshot:{customer,product:"Invitations"},trackingToken:"t".repeat(48) };
const coupon = { _id:"7".repeat(24),__v:4,code:"FESTIVAL",isActive:true,validFrom:"2020-01-01",validUntil:"2099-01-01",
    discountType:"percentage",discountPercent:10,redemptionCount:5,maxRedemptions:8,minimumSubtotalPaise:0 };
const templates = [1,2].map(version => ({ _id:String(version).repeat(24),productId:product._id,__v:0,
    code:"RED",title:"Flowers",version,isActive:version===2,personalizationFields:[] }));
const matrix = process.argv.includes("--matrix");
const alternate = { ...product, _id: "f".repeat(24), name: "Tags" };
const job = {_id:"9".repeat(24),__v:1,orderNumber:"ACT1",state:"DESIGNING",stateHistory:[],createdAt:"2026-10-10",
    recordSnapshot:{customer,shop:{shopName:"Al-Falah Art"}},quantity:100,fulfillmentMode:"pickup",stockVariant:"default",
    productSnapshot:{productName:"Invitations",categoryName:"Cards"},trackingToken:"t".repeat(48),
    paymentSummary:{settledPaise:5000,outstandingPaise:25000},priceSnapshot:{totalPaise:30000,advancePaise:5000,balancePaise:25000},
    customizationData:{instructions:"नमस्ते سلام Test"},attachments:[],designSourceSnapshot:{source:"customer_artwork"}};
const edges = process.argv.includes("--edges");
const records = edges ? Array.from({ length: 15 }, (_, i) => ({
    ...customer, _id: i ? String(i).padStart(24,"0") : customer._id,
    name: "دعوت पत्र " + "Studio".repeat(12) + i, email: "x".repeat(104)+"@example.test",
    phone: i ? undefined : customer.phone, duesPaise: i ? undefined : 12345678,
})) : [customer];
const history = edges ? records.map((row,i) => ({
    ...job, _id: row._id, orderNumber:"ORD-"+i, productSnapshot:i ? undefined : { productName:row.name },
    priceSnapshot:i ? undefined : { totalPaise:12345678 },
})) : matrix ? [job] : [];
const errors = [], writes = [], searches = [], pages = [];
let base, orders = 0, previews = 500;
async function session(id) {
    const page = await browser.newPage();
    pages.push(page);
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => {errors.push(error.message); console.error(error.message);});
    await page.route("**/*",async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!url.pathname.startsWith("/api/")) return route.continue();
        const path = url.pathname.slice("/api/v1".length);
        const reply = data => route.fulfill({json:{success:true,data,pagination:{hasMore:false},unreadCount:0}});
        if (path === "/orders/events") return route.fulfill({status:204});
        if (req.method() !== "GET") {
            const body = req.postDataJSON();
            writes.push({id,path,body});
            const target = path === "/admin/catalog/categories/"+category._id ? category :
                path === "/admin/site-settings" ? settings : path === "/admin/coupons/"+coupon._id ? coupon : null;
            if (target) {
                const {expectedVersion,...patch} = body;
                if (target.__v !== expectedVersion)
                    return route.fulfill({status:409,json:{code:"EDIT_CONFLICT",message:"Refresh record"}});
                if (target === category && patch.formSchema) category.formSchemaVersion++;
                Object.assign(target,patch,{__v:expectedVersion+1});
                if (target === settings && patch.maximumDeliveryChargePaise === null) delete settings.maximumDeliveryChargePaise;
                return reply(target);
            }
            if (path === "/mail/campaigns") return reply({...body,_id:"fixture",state:"draft",count:2,preview:"approved"});
            if (path === "/mail/campaigns/fixture/send") return reply({state:"queued"});
            if (path === "/records/"+legacy._id+"/renew") {
                legacy.__v++;
                legacy.trackingToken = "n".repeat(48);
                return reply({});
            }
            errors.push("Unexpected write "+path);
            return route.fulfill({status:400,json:{}});
        }
        const q = url.searchParams.get("q");
        if (id === "recovery") {
            if (path === "/admin/catalog/products") return reply([product, alternate]);
            if (path === "/admin/orders") return reply([job]);
            if (path === "/admin/inventory" && !url.searchParams.has("history"))
                return reply([{ _id:"stock",variantKey:"blue",onHandQuantity:10,reservedQuantity:0 }]);
            if (path === "/mail/status") {
                const first = !url.searchParams.has("page");
                return reply({ eligible:0, campaigns:[], pagination:{hasMore:first}, failed:[
                    { _id:"message", subject:first ? "First failure" : "Next failure", lastError:"Delivery unavailable" }
                ]});
            }
        }
        if (path === "/admin/customers") searches.push(q);
        const values = {
            "/health":{status:"ok"},
            "/auth/me":{id,role:"admin",name:"Staff "+id,csrfToken:"test"},
            "/notifications":[], "/catalog/offers":{shop:{name:settings.shopName},offers:[]},
            "/admin/orders/operations":{states:{PRINTING:orders},issues:[],holds:[],refunds:matrix?[{id:job._id,job:"ACT1",orderId:job._id,refundId:"fixture",amountPaise:100}]:[],emails:[],revenue:0,stock:0},
            "/admin/orders":matrix?[job]:[], "/admin/catalog/categories":[category],["/admin/catalog/categories/"+category._id]:category,
            "/admin/catalog/products":[product],["/admin/catalog/products/"+product._id]:product,
            "/admin/catalog/templates":templates, "/admin/coupons":[coupon], "/admin/site-settings":settings,
            "/admin/inventory":[], "/admin/metrics":{ordersCreated:0,settledPaise:0},
            "/admin/customers":records.filter(row => !q || row.name.includes(q)),
            ["/admin/customers/"+customer._id]:{customer:records[0],orders:history,settledPaise:0,duesPaise:records[0].duesPaise},
            "/mail/status":{campaigns:[],failed:matrix?[{_id:"mail",subject:"Fixture",updatedAt:job.createdAt,uncertain:true}]:[],eligible:2},
            "/records/export":{count:previews,overLimit:previews>500,selection:"selected"},
            "/enquiries/admin":[legacy],["/enquiries/admin/"+legacy._id]:legacy,
        };
        if (!(path in values)) {
            errors.push("Unexpected read "+path);
            return route.fulfill({status:404,json:{}});
        }
        return reply(values[path]);
    });
    return page;
}

const button = (page,name) => page.getByRole("button",{name,exact:true});
const visit = (page,path) => page.goto(base+"admin"+path);
async function prompt(page,action,pattern,accept) {
    const pending = page.waitForEvent("dialog");
    const click = action.click();
    const dialog = await pending;
    const message = dialog.message();
    if (accept) await dialog.accept(); else await dialog.dismiss();
    await click;
    assert.match(message,pattern);
}
try {
    await vite.listen();
    base = vite.resolvedUrls.local[0];
    if (process.argv.includes("--recovery")) {
        const page = await session("recovery");
        await page.setViewportSize({width:390, height:844});
        await visit(page, "/orders");
        await page.getByRole("button", {name:"Cancel order", exact:true}).click();
        const dialog = page.getByRole("dialog");
        await dialog.locator("textarea").fill("Test cancellation");
        await page.context().setOffline(true);
        await page.waitForFunction(() => !navigator.onLine);
        await dialog.getByRole("button",{name:"Stop and cancel order"}).click();
        await dialog.getByRole("alert").waitFor();
        assert.ok(await dialog.getByText("Go back").isEnabled());
        await page.keyboard.press("Escape");
        await dialog.waitFor({state:"hidden"});
        await page.context().setOffline(false);
        await page.waitForFunction(() => navigator.onLine);
        await visit(page,"/catalog?tab=stock");
        const pick = page.locator(".admin-catalog form select").first();
        const stock = page.locator(".admin-catalog form select").nth(1);
        await pick.selectOption(product._id);
        await stock.selectOption("blue");
        const delta = page.getByLabel("Stock change", {exact:false});
        const reason = page.getByLabel("Reason",{exact:true});
        await delta.fill("8");
        await reason.fill("Incoming paper");
        page.once("dialog", d => d.dismiss());
        await pick.selectOption(alternate._id);
        assert.equal(await pick.inputValue(), product._id);
        assert.equal(await delta.inputValue(), "8");
        page.once("dialog", d => d.accept());
        await stock.selectOption("default");
        assert.equal(await reason.inputValue(), "");
        await delta.fill("4");
        page.once("dialog", d => d.accept());
        await pick.selectOption(alternate._id);
        assert.equal(await delta.inputValue(), "");
        await visit(page, "/catalog?tab=templates&product=" + product._id);
        await page.getByText("Add question",{exact:true}).click();
        await page.getByText(/Unsaved changes/).first().waitFor();
        const code = page.locator("#template-code");
        page.once("dialog", d => d.dismiss());
        await code.fill("OTHER");
        assert.equal(await code.inputValue(), "");
        await page.getByText("Remove question 1").click();
        const title = page.getByLabel("Template title");
        await title.fill("Invitation only");
        const file = page.locator(".admin-catalog form input[type=file]").last();
        await file.setInputFiles({name:"test.pdf",mimeType:"application/pdf",buffer:Buffer.from("fixture")});
        page.once("dialog", d => d.accept());
        await pick.selectOption(alternate._id);
        assert.equal(await title.inputValue(), "");
        assert.equal(await file.evaluate(el=>el.files.length), 0);
        await visit(page, "/settings");
        await page.getByText("Promotions and email delivery").click();
        await page.getByText(/First failure/).waitFor();
        await page.getByRole("navigation",{name:"Failed deliveries"}).getByText("Next").click();
        await page.getByText(/Next failure/).waitFor();
        assert.deepEqual(writes, []);
        console.log("Offline action, target changes, template protection and mail pagination passed");
    } else if (edges) {
        const { staffEdges } = await import("./uiMatrix.mjs");
        await staffEdges(await session("edge"),base,records.length,product._id);
        assert.deepEqual(writes,[]);
    } else if (matrix) {
        const {staffMatrix} = await import("./uiMatrix.mjs");
        await staffMatrix(await session("one"),base,{customer,legacy,product,category,job});
    } else {
    const [first,second] = await Promise.all([session("one"),session("two")]);
    for (const page of pages) {
        await visit(page,"/catalog?tab=categories");
        await button(page,"Edit").click();
    }
    await first.getByLabel("Category name",{exact:true}).last().fill("Printed cards");
    const draft = first.getByLabel("Category name",{exact:true}).last();
    for (const label of ["Products", "Close"]) {
        await prompt(first, button(first,label), /Discard unsaved/, false);
        assert.equal(await draft.inputValue(), "Printed cards");
    }
    await second.getByLabel("Description",{exact:true}).last().fill("A second draft");
    await button(first,"Save changes").click();
    await first.getByText("Changes saved.").waitFor();
    await button(second,"Save changes").click();
    await second.getByRole("dialog").getByText("A second draft").waitFor();
    await button(second,"Save my changes").click();
    await second.getByText("Changes saved.").waitFor();
    assert.deepEqual(writes.map(w => [w.id,w.body.expectedVersion]),[["one",4],["two",4],["two",5]]);
    assert.deepEqual([category.name,category.description,category.formSchemaVersion],["Printed cards","A second draft",1]);
    await button(second,"Edit").click();
    await second.getByPlaceholder("Field label, e.g. Event date").fill("Event date");
    await button(second,"Add field").click();
    await button(second,"Save changes").click();
    await button(second,"Edit").waitFor();
    assert.equal(category.formSchemaVersion,2);
    console.log("Two independent sessions resolved a 409 and preserved both fields and the form revision");
    for (const [tab,title] of [["Products","Invitations"],["Print setup","Print setup"],
        ["Templates","Design templates"],["Stock","Stock levels"]]) {
        await button(first,tab).click();
        await first.getByRole("heading",{name:title,exact:true}).first().waitFor();
        if (tab === "Templates") await first.getByText(/Flowers/).first().waitFor();
    }
    await visit(second,"/customers");
    await Promise.all([
        second.waitForResponse(r => new URL(r.url()).searchParams.get("q")==="Buyer"),
        second.getByPlaceholder(/Search customer/).fill("Buyer"),
    ]);
    assert.ok(searches.includes("Buyer"));
    await second.getByRole("link",{name:customer.name}).click();
    await second.getByRole("heading",{name:customer.name}).waitFor();
    await visit(second,"/catalog?tab=products");
    await button(second,"Categories").click();
    await button(second,"Edit").click();
    await second.getByLabel("Category name",{exact:true}).last().fill("Unsaved");
    const dialog = second.waitForEvent("dialog");
    const back = second.evaluate(() => history.back());
    await (await dialog).dismiss();
    await back;
    await second.waitForURL("**/catalog?tab=categories");
    assert.equal(await second.getByLabel("Category name",{exact:true}).last().inputValue(),"Unsaved");
    await prompt(second,button(second,"Products"),/Discard unsaved/,true);
    await button(second,"Categories").click();
    await button(second,"Edit").click();
    assert.equal(await second.getByLabel("Category name",{exact:true}).last().inputValue(),category.name);
    console.log("Discard, cancel, Back and clean editor navigation passed");
    console.log("All five catalog tabs and customer search and detail opened");
    await visit(first,"");
    await first.locator(".queue-list a").first().waitFor();
    const queues = await first.locator(".queue-list a").evaluateAll(links => links.map(a => a.href));
    assert.equal(new Set(queues).size,9);
    assert.ok(queues.some(href=>new URL(href).searchParams.get("state")==="CONFIRMED"));
    for (const url of queues) {
        await second.goto(url);
        await second.getByText("No orders found in this queue.").waitFor();
        assert.equal(await second.getByRole("combobox",{name:"Queue",exact:true}).inputValue(),new URL(url).searchParams.get("state"));
    }
    await first.context().setOffline(true);
    orders = 3;
    await first.context().setOffline(false);
    await first.getByText("3 open orders").waitFor();
    await second.getByText("Download order history").click();
    await second.getByText("500 matching records").waitFor();
    for (const label of ["Download CSV","Print","Download PDF"]) {
        const url = new URL(await second.getByRole("link",{name:label,exact:true}).getAttribute("href"),base);
        assert.equal(url.searchParams.get("selection"),"selected");
        assert.equal(url.searchParams.get("state"),new URL(queues.at(-1)).searchParams.get("state"));
    }
    previews++;
    await button(second,"Refresh preview").click();
    await second.getByText(/More than 500 records/).waitFor();
    assert.equal(await second.getByRole("link",{name:"Download CSV"}).count(),0);
    await second.getByRole("link",{name:"Legacy enquiries"}).click();
    await second.getByRole("link",{name:/Test Buyer/}).click();
    await second.getByText("Contact, dates and records").click();
    await prompt(second,button(second,"Renew tracking link"),/previous tracking/,true);
    await second.waitForFunction(() => !document.body.textContent.includes("Renewing…"));
    assert.deepEqual(writes.at(-1).body,{legacy:true,expectedVersion:5});
    console.log("Nine dashboard queues, reconnect, 500/501 export preview and legacy renewal passed");
    await visit(second,"/settings");
    await second.getByText("Payments, delivery & processing time").click();
    await second.getByLabel(/Maximum delivery charge/).fill("");
    await button(second,"Save website settings").click();
    await second.getByText("Changes saved.").waitFor();
    assert.deepEqual(writes.at(-1).body,{maximumDeliveryChargePaise:null,expectedVersion:2});
    await second.getByText("Checkout coupons",{exact:true}).click();
    await button(second,"Edit FESTIVAL").click();
    const limit = second.getByPlaceholder("Unlimited");
    await limit.fill("4");
    const before = writes.length;
    await button(second,"Save coupon").click();
    assert.ok(await limit.evaluate(input => input.validity.rangeUnderflow));
    assert.equal(writes.length,before);
    await limit.fill("6");
    await button(second,"Save coupon").click();
    await button(second,"Create coupon").waitFor();
    assert.equal(coupon.maxRedemptions,6);
    await second.getByText("Promotions and email delivery").click();
    await second.getByLabel("Offer subject").fill("Studio offer");
    await second.getByLabel("Message",{exact:true}).fill("Fixture only");
    const campaign = second.getByRole("button",{name:/Review campaign · 2/});
    await prompt(second,campaign,/at most 2/,false);
    await second.getByText("Draft kept unsent.").waitFor();
    assert.equal(writes.at(-1).path,"/mail/campaigns");
    await prompt(second,campaign,/at most 2/,true);
    await second.getByText("Campaign queued").waitFor();
    assert.deepEqual(writes.at(-1).body,{confirm:true,preview:"approved"});
    assert.deepEqual(errors,[]);
    console.log("Settings clear, coupon floor, campaign cancel and confirmation passed");
    }
    assert.deepEqual(errors,[]);
} catch (error) {
    for (const page of pages) console.error(page.url(),(await page.locator("body").innerText()).slice(0,520));
    console.error(errors,writes.slice(-2));
    throw error;
} finally {
    await browser.close();
    await vite.close();
}
