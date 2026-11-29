import test from "node:test";
import assert from "node:assert/strict";
import {readFile,cp,mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
const root=new URL("../src/main/resources/static/",import.meta.url);
const vendor=new URL("assets/macky-ui/2.0.3/",root);
const html=await readFile(new URL("index.html",root),"utf8");
const dir=await mkdtemp(join(tmpdir(),"yaju-ui-"));
await cp(vendor,dir,{recursive:true});await writeFile(join(dir,"package.json"),'{"type":"module"}');
const adapter=await import(pathToFileURL(join(dir,"yaju-adapter.js")).href);
const core=await import(pathToFileURL(join(dir,"index.js")).href);
test.after(async()=>rm(dir,{recursive:true,force:true}));
class E{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={};this.attrs={};this.events={};this.disabled=false;this.isConnected=true;this._classes=new Set();this._text="";const s=this._classes;this.classList={add:(...v)=>v.forEach(x=>s.add(x)),remove:(...v)=>v.forEach(x=>s.delete(x)),contains:v=>s.has(v),[Symbol.iterator]:()=>s[Symbol.iterator]()};}
 set className(v){this._classes.clear();String(v).split(/\s+/).filter(Boolean).forEach(x=>this._classes.add(x));}
 get className(){return [...this._classes].join(" ");}
 set textContent(v){this._text=String(v);this.children=[];}
 get textContent(){return this._text+this.children.map(c=>c.textContent).join("");}
 append(...xs){for(const x of xs){if(x.tagName==="FRAGMENT"){this.append(...x.children);continue;}this.children.push(x);x.parent=this;}}
 replaceChildren(...xs){this.children=[];this._text="";this.append(...xs);}
 replaceWith(x){const i=this.parent.children.indexOf(this);this.parent.children[i]=x;x.parent=this.parent;}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);this.isConnected=false;}
 setAttribute(k,v){this.attrs[k]=String(v);}
 getAttribute(k){return this.attrs[k]??null;}
 removeAttribute(k){delete this.attrs[k];}
 addEventListener(n,f){(this.events[n]??=[]).push(f);}
 focus(){document.activeElement=this;}
 click(){if(!this.disabled){this.onclick?.();for(const f of this.events.click||[])f({target:this});}}
 contains(x){return this===x||this.children.some(c=>c.contains(x));}
 get firstElementChild(){return this.children[0];}
 querySelectorAll(s){const match=e=>s==="button"?e.tagName==="BUTTON":s==="button.btn,button.tap,button.floor-tile"?e.tagName==="BUTTON"&&["btn","tap","floor-tile"].some(c=>e.classList.contains(c)):s==="input:not([type=checkbox]),select"?e.tagName==="SELECT"||e.tagName==="INPUT"&&e.type!=="checkbox":s==="tbody tr"?e.tagName==="TR"&&e.parent?.tagName==="TBODY":false;const a=[];for(const c of this.children){if(match(c))a.push(c);a.push(...c.querySelectorAll(s));}return a;}
 querySelector(s){return this.querySelectorAll(s)[0]||null;}
 showModal(){this.open=true;}
 close(){this.open=false;}
}
function withDOM(fn){const keys=["document","HTMLElement","Node"],old=keys.map(k=>Object.getOwnPropertyDescriptor(globalThis,k));const doc={activeElement:null,createElement:t=>new E(t),createDocumentFragment:()=>new E("fragment")};Object.assign(globalThis,{document:doc,HTMLElement:E,Node:E});return Promise.resolve().then(()=>fn(doc)).finally(()=>keys.forEach((k,i)=>old[i]?Object.defineProperty(globalThis,k,old[i]):delete globalThis[k]));}
test("runtime imports, HTML entry point and fallback are wired",()=>{
 assert.equal(typeof core.createUI,"function");assert.equal(typeof core.createGrid,"function");assert.equal(typeof adapter.createYajuUI,"function");
 assert.match(html,/await initSharedUI\(\);/);assert.match(html,/import\('\/assets\/macky-ui\/2\.0\.3\/yaju-adapter\.js'\)/);assert.match(html,/return window\.confirm\(message\)/);assert.match(html,/const importLegacy=hasLegacy && await uiConfirm\(/);assert.match(html,/if\(sharedUI\)\{sharedUI\.results\(list,ranking\);return;\}/);assert.match(html,/button id="playButton"[^>]*onclick="playCards\(\)"/);assert.match(html,/button id="passButton"[^>]*onclick="passTurn\(\)"/);
 new Function(html.match(/<script>\s*([\s\S]*?)<\/script>/)[1]);
});
test("static buttons preserve identity, state, callbacks and dynamic variant",()=>withDOM(async doc=>{
 const root=doc.createElement("main"),b=doc.createElement("button"),badge=doc.createElement("span");let clicks=0;b.className="btn gold wide";b.id="playButton";b.disabled=true;b.onclick=()=>clicks++;b.append(badge);root.append(b);
 const ui=adapter.createYajuUI(root);try{assert.equal(root.children[0],b);assert.equal(b.children[0],badge);assert.equal(b.id,"playButton");assert.ok(b.disabled);assert.ok(b.classList.contains("mky-btn--primary"));b.click();assert.equal(clicks,0);b.disabled=false;b.click();assert.equal(clicks,1);b.className="btn red wide";ui.decorateButton(b);assert.ok(b.classList.contains("mky-btn--danger"));assert.ok(!b.classList.contains("mky-btn--primary"));const dyn=ui.button("受け取る","gold",()=>clicks++);dyn.click();assert.equal(clicks,2);}finally{ui.destroy();}
}));
test("menu, badge, progress and result grid use Macky UI factories",()=>withDOM(async doc=>{
 const root=doc.createElement("main"),ui=adapter.createYajuUI(root);try{let category;const menu=ui.menu({A:"アバター",B:"フレーム"},"A",v=>category=v);const buttons=menu.querySelectorAll("button");assert.equal(buttons[0].getAttribute("aria-current"),"true");buttons[1].click();assert.equal(category,"B");assert.ok(ui.badge("8 CUT").classList.contains("mky-badge"));const placeholder=doc.createElement("div");root.append(placeholder);ui.progress(placeholder,2,3,"経験値");assert.ok(root.children.at(-1).classList.contains("yaju-progress"));assert.equal(root.children.at(-1).children[1].value,2);const list=doc.createElement("div");root.append(list);ui.results(list,[{rank:1,playerName:"<b>YOU</b>",self:true},{rank:2,playerName:"CPU",cpu:true}]);assert.match(list.textContent,/#1/);assert.match(list.textContent,/<b>YOU<\/b>/);assert.match(list.textContent,/♛/);assert.match(list.textContent,/#2/);assert.ok(list.children[0].classList.contains("yaju-result-single-page"));ui.results(list,[{rank:1,playerName:"other",cpu:true}]);assert.equal(list.children.length,1);assert.ok(!list.textContent.includes("<b>YOU</b>"));}finally{ui.destroy();}
}));
test("single toast and asynchronous confirm accept/cancel",()=>withDOM(async doc=>{
 const root=doc.createElement("main"),ui=adapter.createYajuUI(root);try{const layers=root.children[0],notices=layers.children[0];ui.toast("first");ui.toast("second",true);assert.equal(notices.children.length,1);assert.match(notices.textContent,/second/);assert.ok(!notices.textContent.includes("first"));let pending=ui.confirm("引継ぎ");let dialog=layers.children.at(-1);dialog.querySelectorAll("button")[0].click();assert.equal(await pending,false);pending=ui.confirm("引継ぎ");dialog=layers.children.at(-1);dialog.querySelectorAll("button")[1].click();assert.equal(await pending,true);}finally{ui.destroy();}
}));
