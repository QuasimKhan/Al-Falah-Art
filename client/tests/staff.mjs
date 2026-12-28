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
        if (path === "/admin/customers") searches.push(q);
        const values = {
            "/auth/me":{id,role:"admin",name:"Staff "+id,csrfToken:"test"},
            "/notifications":[], "/catalog/offers":{shop:{name:settings.shopName},offers:[]},
            "/admin/orders/operations":{states:{PRINTING:orders},issues:[],holds:[],emails:[],revenue:0,stock:0},
            "/admin/orders":[], "/admin/catalog/categories":[category],["/admin/catalog/categories/"+category._id]:category,
            "/admin/catalog/products":[product],["/admin/catalog/products/"+product._id]:product,
            "/admin/catalog/templates":templates, "/admin/coupons":[coupon], "/admin/site-settings":settings,
            "/admin/inventory":[], "/admin/metrics":{ordersCreated:0,settledPaise:0},
            "/admin/customers":!q || customer.name.includes(q) ? [customer] : [],
            ["/admin/customers/"+customer._id]:{customer,orders:[],settledPaise:0,duesPaise:0},
            "/mail/status":{campaigns:[],failed:[],eligible:2},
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
    const [first,second] = await Promise.all([session("one"),session("two")]);
    for (const page of pages) {
        await visit(page,"/catalog?tab=categories");
        await button(page,"Edit").click();
    }
    await first.getByLabel("Category name",{exact:true}).last().fill("Printed cards");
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
    console.log("All five catalog tabs and customer search and detail opened");
    await visit(first,"");
    await first.locator(".queue-list a").first().waitFor();
    const queues = await first.locator(".queue-list a").evaluateAll(links => links.map(a => a.href));
    assert.equal(new Set(queues).size,8);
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
    console.log("Eight dashboard queues, reconnect, 500/501 export preview and legacy renewal passed");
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
} catch (error) {
    for (const page of pages) console.error(page.url(),(await page.locator("body").innerText()).slice(0,520));
    console.error(errors,writes.slice(-2));
    throw error;
} finally {
    await browser.close();
    await vite.close();
}
