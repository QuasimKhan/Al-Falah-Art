// Exercise the actual shared components in a local page without a live API.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const entry = `
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Modal } from "/src/components/ui/Modal";
import { Badge } from "/src/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "/src/components/ui/tabs";
import { Notice } from "/src/components/ui/Feedback";
import { Input } from "/src/components/ui/input";
import { Button } from "/src/components/ui/button";
import { RouteErrorBoundary } from "/src/components/layout/RouteErrorBoundary";
import "/src/index.css";

function Crash() { throw Error("fixture"); }
function Example() {
    const [parent, setParent] = useState(false);
    const [child, setChild] = useState(false);
    const [fail,setFail] = useState(false);
    const [n,rerender] = useState(0);
    const [message,setMessage] = useState("");
    window.notify = setMessage;
    window.removeParent = () => setParent(false);
    window.crash = () => setFail(true);
    window.refresh = () => rerender(n + 1);
    window.onpopstate = () => { setChild(false); setParent(false); };
    return <main style={{height:"200vh"}}>
        <button onClick={() => { history.pushState({},"","#open"); setParent(true); }}>Open</button>
        <Button onAction={() => {
            window.calls++;
            return new Promise(resolve => { window.done = resolve; });
        }}>Save محفوظ करें</Button>
        <Button disabled onClick={() => window.calls++}>Disabled</Button>
        <Modal open={parent} title="Edit" onClose={() => setParent(false)}>
            <button onClick={() => setChild(true)}>Confirm</button>
            {message && <Notice error={message==="Retry"}>{message}</Notice>}
        </Modal>
        <Modal open={child} title="Discard" closeOnBackdrop={false} onClose={() => setChild(false)}>
            <button onClick={() => setChild(false)}>Keep editing</button>
        </Modal>
        <section id="labels">
            <Tabs defaultValue="hi">
                <TabsList aria-label="Language">
                    <TabsTrigger lang="hi" value="hi">मात्रा और कीमत की पुष्टि करें</TabsTrigger>
                    <TabsTrigger lang="ur" dir="rtl" value="ur">چھپائی سے پہلے تصدیق کریں</TabsTrigger>
                </TabsList>
            </Tabs>
            <Badge lang="ur" dir="rtl">آپ کی منظوری کا انتظار ہے</Badge>
            <Input aria-label="Reference" dir="auto" />
        </section>
        {fail && <Crash/>}
    </main>;
}
window.calls=0;
createRoot(document.getElementById("root")).render(<RouteErrorBoundary><Example/></RouteErrorBoundary>);
`;
const vite = await createServer({server:{host:"127.0.0.1",port:0,hmr:false},logLevel:"error",
    plugins:[{name:"test-entry", resolveId(id) { if (id==="/fixture.tsx") return id; },
        load(id) { if (id==="/fixture.tsx") return entry; }}]});
const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH });
try {
    await vite.listen();
    const base = vite.resolvedUrls.local[0];
    const page = await browser.newPage({reducedMotion:"reduce",viewport:{width:390,height:844}});
    page.setDefaultTimeout(6000);
    const html = await vite.transformIndexHtml("/",'<html><head></head><body style="overflow:auto;padding-right:7px"><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
    await page.route("**/*",route=>{
        const url=route.request().url();
        if (url===base) return route.fulfill({contentType:"text/html",body:html});
        return url.startsWith(base) ? route.continue() : route.abort();
    });
    await page.goto(base);
    const save = page.getByRole("button",{name:/Save/});
    const open = page.getByRole("button",{name:"Open"});
    for (const [index,key] of ["Enter","Space","click"].entries()) {
        if (key==="click") await save.click();
        else await save.press(key);
        await page.evaluate(()=>{ window.refresh(); document.querySelector('[data-slot=button]').click(); });
        assert.equal(await save.isDisabled(),true);
        assert.equal(await page.evaluate(()=>window.calls),index+1);
        await page.evaluate(()=>window.done());
        await page.waitForSelector('[data-slot=button]:enabled');
    }
    assert.equal(await page.getByRole("button",{name:"Disabled"}).isDisabled(),true);
    const input = page.getByLabel("Reference");
    for (const width of [320,390]) {
        await page.setViewportSize({width,height:844});
        await page.emulateMedia({forcedColors:"active",reducedMotion:"no-preference"});
        await page.evaluate(()=>{ document.documentElement.style.fontSize="200%"; });
        await page.evaluate(()=>document.fonts.ready);
        const tabs = page.getByRole("tab");
        await tabs.first().focus();
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("Enter");
        assert.equal(await tabs.last().getAttribute("aria-selected"),"true");
        assert.ok(await tabs.last().evaluate(node=>getComputedStyle(node).outlineStyle!=="none"));
        for (const text of ["Invitation", "निमंत्रण पत्र", "دعوت نامہ"]) {
            await input.fill("");
            await page.keyboard.insertText(text);
            assert.equal(await input.inputValue(),text);
        }
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
            Array.from(document.querySelectorAll("#labels button, #labels span")).every(node =>
                node.scrollHeight<=node.clientHeight+1 && node.scrollWidth<=node.clientWidth+1)));
        assert.ok(await input.evaluate(node=>parseFloat(getComputedStyle(node).fontSize)>=16 && node.clientHeight>=42));
        await page.evaluate(()=>{ document.documentElement.style.fontSize=""; });
        assert.equal(await save.evaluate(node=>getComputedStyle(node).transitionDuration),"0.15s");
        await save.focus();
        await page.keyboard.down("Space");
        await page.emulateMedia({forcedColors:"none",reducedMotion:"reduce"});
        assert.equal(await save.evaluate(node=>getComputedStyle(node).translate),"none");
        await page.keyboard.up("Space");
        await page.waitForSelector('[data-slot=button]:disabled[aria-busy=true]');
        await page.evaluate(()=>window.done());
        await page.waitForSelector('[data-slot=button]:enabled');
        assert.ok(await save.evaluate(node=>parseFloat(getComputedStyle(node).transitionDuration)<0.001));
    }
    console.log("Forced colors, 200% text, mixed-script labels, reduced motion switch and recovery passed");
    for (const method of ["escape","parent-first","back","backdrop","escape","crash"]) {
        await open.click();
        await page.getByRole("dialog",{name:"Edit"}).waitFor();
        await page.keyboard.press("Shift+Tab");
        assert.equal(await page.evaluate(()=>document.activeElement.innerText),"Confirm");
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(()=>document.activeElement.getAttribute("aria-label")),"Close");
        for (const message of ["Saved","Retry"]) {
            await page.evaluate(text=>window.notify(text),message);
            const notice = page.getByRole(message==="Saved"?"status":"alert");
            await notice.getByText(message).waitFor();
            assert.equal(await notice.count(),1);
            assert.equal(await page.evaluate(()=>document.activeElement.getAttribute("aria-label")),"Close");
        }
        await page.evaluate(()=>window.notify(""));
        await page.getByText("Confirm",{exact:true}).click();
        await page.getByRole("dialog",{name:"Discard"}).waitFor();
        await page.mouse.click(2,2);
        assert.equal(await page.locator("dialog:modal").count(),2);
        if (method==="crash") await page.evaluate(()=>window.crash());
        else if (method==="back") await page.goBack();
        else {
            if (method==="parent-first") await page.evaluate(()=>window.removeParent());
            await page.keyboard.press("Escape");
            if (method!=="parent-first") {
                await page.getByRole("dialog",{name:"Edit"}).waitFor();
                assert.equal(await page.evaluate(()=>document.activeElement.innerText),"Confirm");
                if (method==="backdrop") await page.mouse.click(2,2);
                else await page.keyboard.press("Escape");
            }
        }
        await page.locator("dialog:modal").first().waitFor({state:"detached"});
        assert.deepEqual(await page.evaluate(()=>[document.body.style.overflow,document.body.style.paddingRight,
            document.querySelectorAll("[inert]").length, getComputedStyle(document.body).overflow]),["auto","7px",0,"auto"]);
        if (method!=="crash") assert.equal(await open.evaluate(node=>node===document.activeElement),true,method);
    }
    console.log("Async activation, focus wrap, nested teardown, Back, backdrop and boundary recovery passed");
} finally {
    await browser.close();
    await vite.close();
}
