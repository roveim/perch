import {CATEGORIES,categoryFor} from "./categories.mjs";
import {hostLabel} from "./site-names.mjs";
import {bounds,normalizeAdded} from "./ranking.mjs";
import {MAX_RECOMMENDED,publicDomain,recommend} from "./recommendations.mjs";
const by=id=>document.getElementById(id), el=(tag,cls)=>Object.assign(document.createElement(tag),{className:cls??""});
const ui=chrome.i18n.getUILanguage();
const language=/^zh(?:[-_]|$)/i.test(ui)?"zh-CN":"en";
const t=(key,...subs)=>chrome.i18n.getMessage(key,subs.map(String));
document.documentElement.lang=language;
for(const item of document.querySelectorAll("[data-msg]"))item.textContent=t(item.dataset.msg);
for(const [data,attr] of [["aria","aria-label"],["title","title"],["placeholder","placeholder"]]){
 for(const item of document.querySelectorAll("[data-"+data+"]"))item.setAttribute(attr,t(item.dataset[data]));
}
const nameKeys=new Map([["baidu","baidu"],["xhs","xiaohongshu"]]);
const labelFor=item=>item.customLabel||(item.custom!==true&&nameKeys.has(item.id)?t(nameKeys.get(item.id)):item.label);
const store=chrome.storage.local, fmt=new Intl.NumberFormat(language);
let siteOrder=[],draggedID=null,highlighted=null,activeCategory="all",categoryOverrides=new Map();
let pinned=[], hidden=new Set(), mode=null, aggregate=null, revision=0, loading=false, failed=false;
let iconPages=new Map();
const CACHE_MS=10*60*1000;
function rows(){
 const matched=new Set(pinned.map(item=>publicDomain(item.url)).filter(Boolean));
 const auto=mode==="auto"?(aggregate?.domains??[]).filter(([domain])=>!matched.has(domain)&&!hidden.has(domain)).slice(0,MAX_RECOMMENDED)
 .map(([domain,count,label])=>({id:"auto-"+domain,domain,label:label||hostLabel(domain),url:"https://"+domain+"/",auto:true,count})):[];
 const counts=new Map((aggregate?.domains??[]).map(([domain,count])=>[domain,count]));
 const natural=[...pinned.map(v=>({...v,count:mode==="auto"?counts.get(publicDomain(v.url)):undefined})),...auto];
 const positions=new Map(siteOrder.map((id,i)=>[id,i]));
 return natural.sort((a,b)=>(positions.get(a.id)??Infinity)-(positions.get(b.id)??Infinity));
}
function safeURL(url){try{const u=new URL(url);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password;}catch{return false;}}
function faviconURL(page){
 const u=new URL(chrome.runtime.getURL("/_favicon/"));
 u.searchParams.set("pageUrl",page);
 u.searchParams.set("size","32");
 return u.href;
}
function readIcon(src){
 return new Promise(resolve=>{
  const image=new Image();
  image.onload=()=>{
   try{
    const canvas=document.createElement("canvas");canvas.width=canvas.height=32;
    const context=canvas.getContext("2d");context.drawImage(image,0,0,32,32);
    resolve(canvas.toDataURL());
   }catch{resolve(null);}
  };
  image.onerror=()=>resolve(null);image.src=src;
 });
}
let emptyIcon;
async function drawSiteIcon(item,icon,initials,circ){
 try{
  const url=new URL(item.url), plain=url.hostname.replace(/^www\./,"");
  url.hash="";
  const alternate=new URL(url);alternate.hostname=url.hostname===plain?"www."+plain:plain;
  const list=[url.href,...(iconPages.get(item.domain??publicDomain(item.url))??[]),url.origin+"/"];
  if(publicDomain(alternate.href))list.push(alternate.origin+"/");
  if(url.protocol==="https:"&&publicDomain(url.href)){const legacy=new URL(url);legacy.protocol="http:";list.push(legacy.origin+"/");}
  emptyIcon??=readIcon(faviconURL("https://perch-favicon-missing.invalid/"));
  const missing=await emptyIcon;
  for(const page of new Set(list)){
   if(!circ.isConnected)return;
   const src=faviconURL(page), pixels=await readIcon(src);
   if(!pixels||pixels===missing)continue;
   if(!circ.isConnected)return;
   icon.addEventListener("load",()=>{icon.hidden=false;initials.hidden=true;},{once:true});
   circ.append(icon);icon.src=src;return;
  }
 }catch{}
}
function siteCategory(item){return categoryOverrides.get(item.id)??categoryFor(item.url);}
function filtered(items){return activeCategory==="all"?items:items.filter(item=>siteCategory(item)===activeCategory);}
function categoryTabs(items){
 const target=by("categories"),used=new Set(items.map(siteCategory)), restore=document.activeElement?.dataset.category;
 if(activeCategory!=="all"&&!used.has(activeCategory))activeCategory="all";
 const shown=items.length?["all",...CATEGORIES.filter(cat=>used.has(cat))]:[];
 target.replaceChildren(...shown.map(cat=>{
  const b=el("button","quiet category-tab");b.type="button";b.dataset.category=cat;b.textContent=t("cat_"+cat);
  b.setAttribute("aria-pressed",String(activeCategory===cat));
  b.addEventListener("click",()=>{activeCategory=cat;show();});return b;
 }));
 target.hidden=!shown.length;
 if(restore)target.querySelector('[data-category="'+(shown.includes(restore)?restore:"all")+'"]')?.focus({preventScroll:true});
}
function show(){
 const all=rows(),nodes=[];categoryTabs(all);const items=filtered(all);
 for(const item of items){if(!safeURL(item.url))continue;
  const li=el("li"),a=el("a"),circ=el("span","bubble"),label=el("span","label");
  li.dataset.siteId=item.id;a.draggable=true;
  const display=labelFor(item);a.href=item.url;a.referrerPolicy="no-referrer";a.title=display;
  const initials=el("span");initials.textContent=[...display][0]?.toUpperCase()??"·";circ.append(initials);
  const icon=el("img");icon.alt="";icon.draggable=false;icon.decoding="async";icon.hidden=true;
  drawSiteIcon(item,icon,initials,circ);
  label.textContent=display;
  const keyHint=el("span","shortcut-key");
  keyHint.textContent=String(nodes.length+1);keyHint.setAttribute("aria-hidden","true");
  a.append(circ,label);
  if(typeof item.count==="number"){const n=el("span","count");n.textContent=t(item.count===1?"visit":"visits",fmt.format(item.count));a.append(n);}
  a.append(keyHint);li.append(a);nodes.push(li);
 }
 cancelKeys();by("sites").replaceChildren(...nodes);
 by("onboard").hidden=mode!==null;
 by("list-mode").value=mode??"manual";
 by("status").textContent=mode===null?"":mode==="manual"?(nodes.length?"":t("empty")):
  failed?(aggregate?t("stale"):t("noHistory")):loading&&!aggregate?t("reading"):
  !nodes.length?t("autoEmpty"):t("period");
}
async function refresh(){
 const token=++revision;
 failed=false;loading=false;
 if(mode!=="auto"){show();edit();return;}
 const now=Date.now(),end=bounds(now).end;
 if(iconPages.size&&aggregate?.end===end&&aggregate.domains?.every(row=>typeof row[2]==="string")&&now-aggregate.savedAt<CACHE_MS){show();edit();return;}
 loading=true;show();edit();
 try{
  const pages=new Map();
  const result=await recommend(chrome.history,now,pages);
  if(token!==revision||mode!=="auto")return;
  aggregate=result;iconPages=pages;
  if(mode==="auto")await store.set({recommendationCache:result}).catch(()=>{});
 }catch{
  if(token===revision)failed=true;
 }finally{
  if(token===revision){loading=false;show();edit();}
 }
}
function edit(){
 const entries=[],items=rows();
 for(const [index,item] of items.entries()){
  const li=el("li"),txt=el("span"),name=el("strong"),host=el("span","host"),buttons=el("span"),del=el("button","quiet remove");
  const display=labelFor(item);name.textContent=display;host.textContent=new URL(item.url).hostname;txt.append(name,host);
  del.textContent=t(item.auto?"hide":"delete");del.type="button";del.setAttribute("aria-label",t(item.auto?"hideSite":"deleteSite",display));
  del.addEventListener("click",async()=>{
   if(item.auto)hidden.add(item.domain);
   else {pinned=pinned.filter(s=>s.id!==item.id);const domain=publicDomain(item.url);if(domain)hidden.add(domain);}
   await save(t(item.auto?"hiddenSite":"deleted",display));
  });
  if(item.auto){
   const pin=el("button","quiet");pin.type="button";pin.textContent=t("pin");pin.setAttribute("aria-label",t("pinSite",display));
   pin.addEventListener("click",async()=>{
    const parsed=normalizeAdded(display,item.url,pinned);
    if(parsed.error){by("notice").textContent=t(parsed.error);return;}
    pinned.push(parsed.item);hidden.delete(item.domain);await save(t("pinned",display));
   });
   buttons.append(pin);
  }
  const arrows=el("span","order-controls");
  for(const [offset,glyph,key] of [[-1,"↑","moveEarlier"],[1,"↓","moveLater"]]){
   const button=el("button","quiet");button.type="button";button.textContent=glyph;
   const neighbor=items[index+offset];button.disabled=!neighbor;
   button.setAttribute("aria-label",t(key,display));button.title=t(key,display);
   if(neighbor)button.addEventListener("click",()=>moveSite(item.id,neighbor.id));
   arrows.append(button);
  }
  const category=el("select","site-category");
  category.setAttribute("aria-label",t("categoryFor",display));
  for(const value of ["",...CATEGORIES]){
   const o=el("option");o.value=value;
   o.textContent=value?t("cat_"+value):t("categoryAuto",t("cat_"+categoryFor(item.url)));
   category.append(o);
  }
  category.value=categoryOverrides.get(item.id)??"";
  category.addEventListener("change",async()=>{
   const value=category.value, old=categoryOverrides.get(item.id);
   if(value)categoryOverrides.set(item.id,value);else categoryOverrides.delete(item.id);
   try{await store.set({categoryOverrides:[...categoryOverrides]});show();}
   catch{if(old)categoryOverrides.set(item.id,old);else categoryOverrides.delete(item.id);category.value=old??"";by("notice").textContent=t("notSaved");}
  });
  buttons.prepend(category,arrows);buttons.append(del);li.append(txt,buttons);entries.push(li);
 }
 by("edit-list").replaceChildren(...entries);
 by("reset-order").hidden=by("reset-order-top").hidden=!siteOrder.length;
 by("restore-hidden").hidden=mode!=="auto"||!hidden.size;
}
async function save(msg=""){
 const snapshot={shortcutMode:mode,pinnedSites:pinned,hiddenDomains:[...hidden]};
 by("notice").textContent=msg;show();edit();
 try{await store.set(snapshot);}catch{by("notice").textContent=t("notSaved");}
}
async function setMode(next,open=false){
 mode=next;++revision;
 if(mode!=="auto"){aggregate=null;iconPages.clear();await store.remove("recommendationCache").catch(()=>{});}
 await save();
 const scanning=refresh();
 if(open)by("editor").showModal();
 await scanning;
}
by("start-auto").addEventListener("click",()=>setMode("auto"));
by("start-manual").addEventListener("click",()=>setMode("manual",true));
by("list-mode").addEventListener("change",()=>setMode(by("list-mode").value==="auto"?"auto":"manual"));
by("restore-hidden").addEventListener("click",()=>{hidden.clear();return save();});
by("manage").addEventListener("click",()=>{cancelKeys();edit();by("notice").textContent="";by("editor").showModal();});
by("close").addEventListener("click",()=>by("editor").close());
by("add").addEventListener("submit",async ev=>{ev.preventDefault();
 const parsed=normalizeAdded(by("name").value,by("url").value,pinned);
 if(parsed.error){by("notice").textContent=t(parsed.error);return;}
 if(mode===null)mode="manual";
 pinned=[...pinned,parsed.item];by("add").reset();await save(t("added",labelFor(parsed.item)));
});
const searchEngines=new Map([
 ["google",["https://www.google.com/search","q"]],
 ["bing",["https://www.bing.com/search","q"]],
 ["duckduckgo",["https://duckduckgo.com/","q"]],
 ["brave",["https://search.brave.com/search","q"]],
 ["yahoo",["https://search.yahoo.com/search","p"]],
 ["baidu",["https://www.baidu.com/s","wd"]],
]);
const engine=by("engine"),alternate=by("settings-engine"),query=by("query"),searchStatus=by("search-status");
for(const o of engine.options)alternate.append(o.cloneNode(true));
function choose(value){
 engine.value=value;alternate.value=engine.value;
 query.removeAttribute("placeholder");
 searchStatus.textContent="";
}
engine.addEventListener("change",()=>choose(engine.value));
alternate.addEventListener("change",()=>choose(alternate.value));
by("search").addEventListener("submit",async ev=>{
 ev.preventDefault();
 const text=query.value.trim();if(!text)return;
 const chosen=searchEngines.get(engine.value);choose("");
 try{
  if(chosen){
   const url=new URL(chosen[0]);url.searchParams.set(chosen[1],text);window.location.assign(url);
  }else{
   await chrome.search.query({text,disposition:"CURRENT_TAB"});
  }
 }catch{searchStatus.textContent=t("searchError");}
});choose("");
const board=by("sites"),shortcutStatus=by("shortcut-status");
async function saveOrder(next){
 const previous=siteOrder;siteOrder=next;by("notice").textContent="";show();edit();
 try{await store.set({siteOrder:next});}
 catch{
  if(siteOrder===next){siteOrder=previous;show();edit();by("notice").textContent=t("orderNotSaved");by("status").textContent=t("orderNotSaved");}
 }
}
function moveSite(from,to,visibleOnly=false){
 const all=rows(), scope=visibleOnly?filtered(all):all;
 const ids=scope.map(site=>site.id), start=ids.indexOf(from), finish=ids.indexOf(to);
 if(start<0||finish<0||start===finish)return;
 ids.splice(start,1);ids.splice(finish,0,from);
 if(!visibleOnly||activeCategory==="all")return saveOrder(ids);
 const positions=new Set(ids);let i=0;return saveOrder(all.map(site=>positions.has(site.id)?ids[i++]:site.id));
}
function setDropTarget(target){
 highlighted?.classList.remove("drop-target");highlighted=target;
 highlighted?.classList.add("drop-target");
}
function stopDrag(){
 draggedID=null;setDropTarget(null);board.querySelector(".dragging")?.classList.remove("dragging");
}
board.addEventListener("dragstart",event=>{
 const link=event.target.closest("a[draggable=true]"), card=link?.closest("li[data-site-id]");
 if(!card||!event.dataTransfer)return;
 cancelKeys();draggedID=card.dataset.siteId;card.classList.add("dragging");
 event.dataTransfer.effectAllowed="move";
 event.dataTransfer.setData("text/plain",draggedID);
});
board.addEventListener("dragover",event=>{
 if(!draggedID)return;
 const card=event.target.closest("li[data-site-id]");
 if(!card||card.dataset.siteId===draggedID){setDropTarget(null);return;}
 event.preventDefault();event.dataTransfer.dropEffect="move";
 if(highlighted!==card)setDropTarget(card);
});
board.addEventListener("dragleave",event=>{if(!board.contains(event.relatedTarget))setDropTarget(null);});
board.addEventListener("drop",event=>{
 if(!draggedID)return;
 const card=event.target.closest("li[data-site-id]"),from=draggedID;event.preventDefault();
 stopDrag();if(card)void moveSite(from,card.dataset.siteId,true);
});
board.addEventListener("dragend",stopDrag);
for(const id of ["reset-order","reset-order-top"])by(id).addEventListener("click",()=>saveOrder([]));
const trigger="Control";
let armed=false,hints=false,keyDigits="";
function cancelKeys(){
 armed=false;hints=false;keyDigits="";
 board.classList.remove("show-shortcut-keys");
 shortcutStatus.hidden=true;shortcutStatus.textContent="";
}
function inEditor(target){
 return by("editor").open||!!target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox]");
}
function otherModifiers(e){return e.altKey||e.shiftKey||e.metaKey;}
function anyModifiers(e){return e.metaKey||e.ctrlKey||e.altKey||e.shiftKey;}
function moveNumber(text){
 keyDigits=text;shortcutStatus.textContent=text?t("shortcutNumber",text):t("shortcutHelp");
}
window.addEventListener("keydown",e=>{
 if(inEditor(e.target)||e.isComposing||e.defaultPrevented){cancelKeys();return;}
 if(e.key===trigger){
  if(e.repeat){if(otherModifiers(e))cancelKeys();return;}
  if(otherModifiers(e)){cancelKeys();return;}
  armed=board.childElementCount>0;
  return;
 }
 if(armed)cancelKeys();
 if(!hints)return;
 if(anyModifiers(e)){cancelKeys();return;}
 if(e.key==="Escape"){
  e.preventDefault();cancelKeys();return;
 }
 if(/^\d$/.test(e.key)){
  e.preventDefault();
  if(!e.repeat&&keyDigits.length<=String(board.childElementCount).length)moveNumber(keyDigits+e.key);
  return;
 }
 if(e.key==="Backspace"){
  e.preventDefault();moveNumber(keyDigits.slice(0,-1));return;
 }
 if(e.key==="Enter"){
  e.preventDefault();
  const candidate=/^[1-9]\d*$/.test(keyDigits)?board.children[Number(keyDigits)-1]?.querySelector("a[href]"):null;
  if(!candidate){keyDigits="";shortcutStatus.textContent=t("shortcutInvalid");return;}
  cancelKeys();candidate.click();return;
 }
 cancelKeys();
});
window.addEventListener("keyup",e=>{
 if(e.key!==trigger||!armed)return;
 armed=false;
 if(otherModifiers(e)||inEditor(e.target)){cancelKeys();return;}
 if(hints){cancelKeys();return;}
 hints=true;board.classList.add("show-shortcut-keys");
 shortcutStatus.hidden=false;moveNumber("");
});
window.addEventListener("blur",cancelKeys);
document.addEventListener("visibilitychange",()=>{if(document.hidden)cancelKeys();});
document.addEventListener("focusin",e=>{if(inEditor(e.target))cancelKeys();});
document.addEventListener("pointerdown",cancelKeys);
document.addEventListener("click",cancelKeys);
const init=await store.get(["shortcutMode","pinnedSites","hiddenDomains","recommendationCache","sites","siteOrder","categoryOverrides"]).catch(()=>({}));
siteOrder=Array.isArray(init.siteOrder)?[...new Set(init.siteOrder.filter(v=>typeof v==="string"))].slice(0,500):[];
categoryOverrides=new Map(Array.isArray(init.categoryOverrides)?init.categoryOverrides.filter(v=>Array.isArray(v)&&typeof v[0]==="string"&&CATEGORIES.includes(v[1])).slice(0,500):[]);
mode=init.shortcutMode==="auto"||init.shortcutMode==="manual"?init.shortcutMode:Array.isArray(init.sites)?"manual":null;
pinned=(init.pinnedSites??init.sites??[]).filter(s=>s?.label&&typeof s.id==="string"&&Array.isArray(s.aliases)&&safeURL(s.url))
 .map(({icon,...s})=>s);
hidden=new Set((init.hiddenDomains??[]).filter(v=>typeof v==="string"));
if(mode==="auto")aggregate=init.recommendationCache??null;
if(Array.isArray(init.sites)&&!Array.isArray(init.pinnedSites))await save();
await refresh();
