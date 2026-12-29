// Node-only regression test. Read the real token values, including alpha.
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";

const source = new URL("../src/", import.meta.url);
const css = readFileSync(new URL("index.css",source),"utf8");
const colors = Object.fromEntries(Array.from(css.matchAll(/--([\w-]+): #([A-F0-9]{6,8});/gi),
    ([,key,hex])=>[key,hex.match(/../g).map(s=>parseInt(s,16))]));
function light(color) {
    return color.slice(0,3).reduce((sum,value,i)=>{
        const c=value/255;
        return sum+[.2126,.7152,.0722][i]*(c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4);
    },0);
}
function check(fg,bg,limit=4.5) {
    const a=light(colors[fg]), b=light(colors[bg]);
    const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    assert.ok(ratio>=limit,fg+" on "+bg+" = "+ratio);
}
for (const surface of ["background","card","secondary","muted","popover"]) {
    for (const text of ["foreground","muted-foreground","primary","destructive"]) check(text,surface);
    check("input",surface,3);
}
for (const surface of ["primary","primary-hover","inverse","success","destructive"]) check("primary-foreground",surface);
check("inverse-secondary","inverse");
check("secondary","inverse",3);
for (const status of ["success","warning","destructive","info"]) {
    check(status,(status==="destructive"?"danger":status)+"-surface");
}
const alpha=colors.rail[3]/255;
for (const under of [0,255]) {
    colors.composite=colors.rail.slice(0,3).map(c=>alpha*c+(1-alpha)*under);
    check("popover","composite",3);
}
for (const [name,level] of Object.entries({base:0,content:10,sticky:20,action:30,chat:35,menu:40,dialog:50,confirm:60,toast:70}))
    assert.ok(css.includes("--layer-"+name+": "+level+";"));
for (const file of readdirSync(source,{recursive:true})) {
    if (!/\.tsx$|Home\.css$/.test(file)) continue;
    const text=readFileSync(new URL(file,source),"utf8");
    assert.doesNotMatch(text,/(?:bg|text|border|outline|ring)-\[#[0-9a-f]{6}\]/i,file);
    if (file.endsWith("Home.css")) assert.doesNotMatch(text,/#[0-9a-f]{6}/i);
}
console.log("Design token contrast, layers, alpha compositing and palette migration passed");
