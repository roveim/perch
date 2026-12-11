import {normalizePinnedOrder,applyPinnedOrder,movePinnedSite} from "./pinned-order.mjs";
import {CATEGORIES,categoryFor} from "./categories.mjs";
import {hostLabel} from "./site-names.mjs";
import {bounds,normalizeAdded} from "./ranking.mjs";
import {MAX_RECOMMENDED,publicDomain,recommend,excludedHost} from "./recommendations.mjs";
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
const labelFor=item=>siteLabels.get(item.id)||item.customLabel||(item.custom!==true&&nameKeys.has(item.id)?t(nameKeys.get(item.id)):item.label);
const store=chrome.storage.local, fmt=new Intl.NumberFormat(language);
let siteOrder=[],draggedID=null,highlighted=null,activeCategory="all",categoryOverrides=new Map(),customCategories=new Map(),layout="flat",showFilters=false;
let pinned=[], hidden=new Set(), mode=null, aggregate=null, revision=0, loading=false, failed=false;
let iconPages=new Map(),siteLabels=new Map(),fixedLabels=new Map(),dismissed=new Map(), undoRemoval=null, menuAnchor=null, menuItem=null;
const CACHE_MS=10*60*1000;
function rows(){
 const matched=new Set(pinned.map(item=>publicDomain(item.url)).filter(Boolean));
 const ranked=aggregate?.domains??[], lookup=new Map(ranked.map(row=>[row[0],row]));
 const fixed=new Set(siteOrder.map(entry=>entry.id));
 const allowed=domain=>!matched.has(domain)&&!excludedHost(domain,hidden)&&(dismissed.get("auto-"+domain)||0)<=Date.now();
 const fixedRows=[...fixed].filter(id=>id.startsWith("auto-")).map(id=>id.slice(5))
  .filter(domain=>publicDomain("https://"+domain+"/")===domain&&allowed(domain))
  .map(domain=>lookup.get(domain)??[domain,undefined,fixedLabels.get("auto-"+domain)||hostLabel(domain)]);
 const auto=mode==="auto"?[...fixedRows,...ranked.filter(([domain])=>!fixed.has("auto-"+domain)&&allowed(domain))
  .slice(0,Math.max(0,MAX_RECOMMENDED-fixedRows.length))]
 .map(([domain,count,label])=>({id:"auto-"+domain,domain,label:label||hostLabel(domain),url:"https://"+domain+"/",auto:true,count})):[];
 const counts=new Map((aggregate?.domains??[]).map(([domain,count])=>[domain,count]));
 const natural=[...pinned.filter(v=>!excludedHost(publicDomain(v.url),hidden)).map(v=>({...v,count:mode==="auto"?counts.get(publicDomain(v.url)):undefined})),...auto];
 return applyPinnedOrder(natural.filter(item=>(dismissed.get(item.id)||0)<=Date.now()),siteOrder);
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
const categoryIDs=()=>[...CATEGORIES.filter(x=>x!=="other"),...customCategories.keys(),"other"];
const catName=id=>customCategories.get(id)??t("cat_"+id);
const validCategory=id=>CATEGORIES.includes(id)||customCategories.has(id);
function siteCategory(item){return categoryOverrides.get(item.id)??categoryFor(item.url);}
function filtered(items){return activeCategory==="all"?items:items.filter(item=>siteCategory(item)===activeCategory);}
function categoryTabs(items){
 const target=by("categories"),used=new Set(items.map(siteCategory)), restore=document.activeElement?.dataset.category;
 if(!showFilters||activeCategory!=="all"&&!used.has(activeCategory))activeCategory="all";
 const shown=showFilters&&items.length?["all",...categoryIDs().filter(cat=>used.has(cat))]:[];
 target.replaceChildren(...shown.map(cat=>{
  const b=el("button","quiet category-tab");b.type="button";b.dataset.category=cat;b.textContent=catName(cat);
  b.setAttribute("aria-pressed",String(activeCategory===cat));
  b.addEventListener("click",()=>{activeCategory=cat;show();});return b;
 }));
 target.hidden=!shown.length;
 if(restore)target.querySelector('[data-category="'+(shown.includes(restore)?restore:"all")+'"]')?.focus({preventScroll:true});
}
function show(){
 closeCardMenu(false);
 const all=rows(),nodes=[];categoryTabs(all);const items=filtered(all);
 const grouped=layout==="grouped"&&activeCategory==="all";
 const groups=grouped?categoryIDs().map(id=>[id,items.filter(site=>siteCategory(site)===id)]).filter(([,v])=>v.length):[[null,items]];
 let siteCount=0;
 for(const [group,list] of groups){
  if(group){const heading=el("li","site-group");heading.textContent=catName(group);nodes.push(heading);}
  for(const item of list){if(!safeURL(item.url))continue;
  const li=el("li"),a=el("a"),circ=el("span","bubble"),label=el("span","label");
  li.dataset.siteId=item.id;li.dataset.siteCategory=siteCategory(item);a.draggable=true;
  const display=labelFor(item);a.href=item.url;a.referrerPolicy="no-referrer";a.title=display;
  const initials=el("span");initials.textContent=[...display][0]?.toUpperCase()??"·";circ.append(initials);
  const icon=el("img");icon.alt="";icon.draggable=false;icon.decoding="async";icon.hidden=true;
  drawSiteIcon(item,icon,initials,circ);
  label.textContent=display;
  const keyHint=el("span","shortcut-key");
  keyHint.textContent=String(++siteCount);keyHint.setAttribute("aria-hidden","true");
  a.append(circ,label);
  if(typeof item.count==="number"){const n=el("span","count");n.textContent=t(item.count===1?"visit":"visits",fmt.format(item.count));a.append(n);}
  a.append(keyHint);li.append(a);
  const more=el("button","card-more");more.type="button";more.textContent="⋯";
  more.setAttribute("aria-label",t("moreFor",display));more.title=t("moreFor",display);
  more.setAttribute("aria-expanded","false");more.setAttribute("aria-controls","card-menu");
  more.addEventListener("click",()=>openCardMenu(item,more));
  li.append(more);nodes.push(li);
  }
 }
 cancelKeys();by("sites").replaceChildren(...nodes);
 by("onboard").hidden=mode!==null;
 by("list-mode").value=mode??"manual";
 by("status").textContent=mode===null?"":mode==="manual"?(siteCount?"":t("empty")):
  failed?(aggregate?t("stale"):t("noHistory")):loading&&!aggregate?t("reading"):
  !siteCount?t("autoEmpty"):t("period");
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
  const result=await recommend(chrome.history,now,pages,new Set(hidden));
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
  del.addEventListener("click",()=>removeSite(item,item.auto));
  if(item.auto){
   const pin=el("button","quiet");pin.type="button";pin.textContent=t("pin");pin.setAttribute("aria-label",t("pinSite",display));
   pin.addEventListener("click",async()=>{
    const parsed=normalizeAdded(display,item.url,pinned);
    if(parsed.error){by("notice").textContent=t(parsed.error);return;}
    pinned.push(parsed.item);siteOrder=siteOrder.map(entry=>entry.id===item.id?{...entry,id:parsed.item.id}:entry);if(categoryOverrides.has(item.id)){categoryOverrides.set(parsed.item.id,categoryOverrides.get(item.id));categoryOverrides.delete(item.id);}hidden.delete(item.domain);await save(t("pinned",display));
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
  for(const value of ["",...categoryIDs()]){
   const o=el("option");o.value=value;
   o.textContent=value?catName(value):t("categoryAuto",catName(categoryFor(item.url)));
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
 const ignored=by("ignored-sites"), ignoredList=by("ignored-list"), ignoredOpen=ignored.open;
 ignored.hidden=!hidden.size;
 by("ignored-summary").textContent=t("ignoredSites",fmt.format(hidden.size));
 ignoredList.replaceChildren(...[...hidden].sort().map(domain=>{
  const li=el("li"),name=el("span"),restore=el("button","quiet");name.textContent=domain;
  restore.type="button";restore.textContent=t("restoreOne");restore.setAttribute("aria-label",t("restoreDomain",domain));
  restore.addEventListener("click",async()=>{hidden.delete(domain);const id="auto-"+domain;dismissed.delete(id);
   if(aggregate)aggregate={...aggregate,savedAt:0};await save(t("restoredDomain",domain));await refresh();});
  li.append(name,restore);return li;
 }));
 ignored.open=ignoredOpen&&hidden.size>0;
 by("layout-grouped").setAttribute("aria-pressed",String(layout==="grouped"));
 by("layout-flat").setAttribute("aria-pressed",String(layout==="flat"));
 by("filter-switch").checked=showFilters;
 const editor=by("custom-categories");editor.replaceChildren(...[...customCategories].map(([id,title])=>{
  const form=el("form","category-row"), input=el("input"), ok=el("button","quiet"), del=el("button","quiet remove");
  input.value=title;input.maxLength=20;input.required=true;input.setAttribute("aria-label",t("categoryName"));
  ok.textContent=t("saveCategory");ok.type="submit";del.textContent="×";del.type="button";
  del.setAttribute("aria-label",t("deleteCategory",title));
  form.addEventListener("submit",e=>{e.preventDefault();const val=input.value.trim();if(val){customCategories.set(id,val);void save();}});
  del.addEventListener("click",()=>{customCategories.delete(id);for(const [site,value] of categoryOverrides){if(value===id)categoryOverrides.delete(site);}void save();});
  form.append(input,ok,del);return form;
 }));
}
async function save(msg=""){
 const snapshot={shortcutMode:mode,pinnedSites:pinned,hiddenDomains:[...hidden],layout,showFilters,siteOrder,categoryOverrides:[...categoryOverrides],customCategories:[...customCategories],siteLabels:[...siteLabels],fixedLabels:[...fixedLabels].filter(([id])=>siteOrder.some(entry=>entry.id===id)),dismissedSites:[...dismissed].filter(([,until])=>until>Date.now())};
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
const cardMenu=by("card-menu");
function closeCardMenu(restoreFocus=true){
 const anchor=menuAnchor;menuAnchor=null;menuItem=null;
 if(anchor)anchor.setAttribute("aria-expanded","false");
 cardMenu.hidden=true;
 if(restoreFocus&&anchor?.isConnected)anchor.focus({preventScroll:true});
}
function focusCard(id){
 [...by("sites").querySelectorAll("[data-site-id]")].find(node=>node.dataset.siteId===id)?.querySelector(".card-more")?.focus({preventScroll:true});
}
function openCardMenu(item,anchor){
 if(menuAnchor===anchor){closeCardMenu();return;}
 closeCardMenu(false);cancelKeys();menuAnchor=anchor;menuItem=item;
 anchor.setAttribute("aria-expanded","true");
 by("card-name").value=labelFor(item);
 const select=by("card-category");select.replaceChildren(...["",...categoryIDs()].map(value=>{
  const o=el("option");o.value=value;o.textContent=value?catName(value):t("categoryAuto",catName(categoryFor(item.url)));return o;
 }));
 select.value=categoryOverrides.get(item.id)??"";
 by("card-block").hidden=!publicDomain(item.url)||mode!=="auto";
 by("card-dismiss").textContent=t(item.auto?"dismissToday":"removeFromPage");
 cardMenu.hidden=false;
 const r=anchor.getBoundingClientRect(),w=cardMenu.offsetWidth,h=cardMenu.offsetHeight;
 cardMenu.style.left=Math.max(10,Math.min(innerWidth-w-10,r.right-w))+"px";
 cardMenu.style.top=Math.max(10,r.bottom+h+14<=innerHeight?r.bottom+6:r.top-h-6)+"px";
 by("card-name").focus({preventScroll:true});
}
by("card-fields").addEventListener("submit",async e=>{
 e.preventDefault();const item=menuItem;if(!item)return;
 const name=by("card-name").value.trim();
 if(name)siteLabels.set(item.id,name);else siteLabels.delete(item.id);
 const cat=by("card-category").value;
 if(validCategory(cat))categoryOverrides.set(item.id,cat);else categoryOverrides.delete(item.id);
 await save();focusCard(item.id);
});
by("card-dismiss").addEventListener("click",()=>{if(menuItem)void removeSite(menuItem,false);});
by("card-block").addEventListener("click",()=>{if(menuItem)void removeSite(menuItem,true);});
document.addEventListener("pointerdown",e=>{if(menuAnchor&&!cardMenu.contains(e.target)&&!menuAnchor.contains(e.target))closeCardMenu(false);});
document.addEventListener("focusin",e=>{if(menuAnchor&&!cardMenu.contains(e.target)&&!menuAnchor.contains(e.target))closeCardMenu(false);});
window.addEventListener("resize",()=>closeCardMenu(false));
window.addEventListener("keydown",e=>{if(menuAnchor&&e.key==="Escape"){e.preventDefault();closeCardMenu();}},true);
function showUndo(message){
 const panel=by("undo-panel");by("editor-undo").hidden=false;
 by("undo-message").textContent=message;panel.hidden=false;
}
function clearUndo(){undoRemoval=null;by("undo-panel").hidden=true;by("editor-undo").hidden=true;}
async function removeSite(item,block=false){
 const domain=publicDomain(item.url), index=pinned.findIndex(site=>site.id===item.id);
 if(block&&!domain)return;
 const oldEntry=siteOrder.find(entry=>entry.id===item.id);
 const previousDismiss=dismissed.get(item.id), alreadyHidden=domain&&hidden.has(domain);
 undoRemoval={item,index,site:pinned[index],domain,block,previousDismiss,alreadyHidden,oldEntry};
 if(index>=0){pinned=pinned.filter(site=>site.id!==item.id);siteOrder=siteOrder.filter(entry=>entry.id!==item.id);}
 if(block){
  ++revision;hidden.add(domain);iconPages.delete(domain);
  if(aggregate)aggregate={...aggregate,domains:aggregate.domains.filter(([key])=>!excludedHost(key,hidden)),savedAt:0};
 }else if(item.auto){dismissed.set(item.id,bounds(Date.now()).end+86400000);}
 const message=t(block?"blockedNotice":"removedNotice",labelFor(item));
 showUndo(message);
 await save(message);
 if(block&&mode==="auto"){if(aggregate)await store.set({recommendationCache:aggregate}).catch(()=>{});await refresh();}
 if(!by("editor").open)by("undo-action").focus({preventScroll:true});
 else by("editor-undo").focus({preventScroll:true});
}
async function undoLast(){
 const old=undoRemoval;if(!old)return;clearUndo();
 const {item,index,site,domain,block,previousDismiss,alreadyHidden,oldEntry}=old;
 if(site&&!pinned.some(x=>x.id===item.id)){pinned.splice(Math.min(index,pinned.length),0,site);if(oldEntry&&!siteOrder.some(entry=>entry.id===item.id))siteOrder=[oldEntry,...siteOrder];}
 if(previousDismiss)dismissed.set(item.id,previousDismiss);else dismissed.delete(item.id);
 if(block&&!alreadyHidden)hidden.delete(domain);
 if(block&&aggregate)aggregate={...aggregate,savedAt:0};
 await save(t("undoDone"));if(block)await refresh();
 if(!by("editor").open)focusCard(item.id);
}
by("undo-action").addEventListener("click",undoLast);
by("editor-undo").addEventListener("click",undoLast);
by("undo-dismiss").addEventListener("click",clearUndo);
for(const value of ["grouped","flat"])by("layout-"+value).addEventListener("click",()=>{layout=value;return save();});
by("filter-switch").addEventListener("change",()=>{showFilters=by("filter-switch").checked;return save();});
by("add-category").addEventListener("submit",e=>{
 e.preventDefault();const input=by("new-category"), value=input.value.trim();if(!value||customCategories.size>=24)return;
 customCategories.set("custom-"+crypto.randomUUID(),value);input.value="";void save();
});
by("manage").addEventListener("click",()=>{cancelKeys();edit();by("notice").textContent="";by("editor").showModal();});
by("close").addEventListener("click",()=>by("editor").close());
by("add").addEventListener("submit",async ev=>{ev.preventDefault();
 const parsed=normalizeAdded(by("name").value,by("url").value,pinned);
 if(parsed.error){by("notice").textContent=t(parsed.error);return;}
 if(mode===null)mode="manual";
 pinned=[...pinned,parsed.item];const unhide=publicDomain(parsed.item.url);if(unhide){hidden.delete(unhide);hidden.delete(unhide.startsWith("www.")?unhide.slice(4):"www."+unhide);}by("add").reset();await save(t("added",labelFor(parsed.item)));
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
 try{await store.set({siteOrder:next,fixedLabels:[...fixedLabels].filter(([id])=>next.some(entry=>entry.id===id))});}
 catch{
  if(siteOrder===next){siteOrder=previous;show();edit();by("notice").textContent=t("orderNotSaved");by("status").textContent=t("orderNotSaved");}
 }
}
function moveSite(from,to,visibleOnly=false){
 const all=rows(),source=all.find(x=>x.id===from);
 const scope=visibleOnly?filtered(all).filter(x=>layout!=="grouped"||activeCategory!=="all"||source&&siteCategory(x)===siteCategory(source)):all;
 const next=movePinnedSite(all,scope,siteOrder,from,to);
 if(next){if(source?.auto)fixedLabels.set(from,labelFor(source));return saveOrder(next);}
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
 if(!card||card.dataset.siteId===draggedID||layout==="grouped"&&activeCategory==="all"&&board.querySelector(".dragging")?.dataset.siteCategory!==card.dataset.siteCategory){setDropTarget(null);return;}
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
const siteCards=()=>[...board.querySelectorAll("li[data-site-id]")];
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
 if(e.key==="/"&&!anyModifiers(e)){e.preventDefault();cancelKeys();query.focus();return;}
 if(e.key===trigger){
  if(e.repeat){if(otherModifiers(e))cancelKeys();return;}
  if(otherModifiers(e)){cancelKeys();return;}
  armed=siteCards().length>0;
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
  if(!e.repeat&&keyDigits.length<=String(siteCards().length).length)moveNumber(keyDigits+e.key);
  return;
 }
 if(e.key==="Backspace"){
  e.preventDefault();moveNumber(keyDigits.slice(0,-1));return;
 }
 if(e.key==="Enter"){
  e.preventDefault();
  const candidate=/^[1-9]\d*$/.test(keyDigits)?siteCards()[Number(keyDigits)-1]?.querySelector("a[href]"):null;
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
const init=await store.get(["shortcutMode","pinnedSites","hiddenDomains","recommendationCache","sites","siteOrder","categoryOverrides","customCategories","layout","showFilters","siteLabels","fixedLabels","dismissedSites"]).catch(()=>({}));
siteOrder=normalizePinnedOrder(init.siteOrder);
layout=init.layout==="grouped"?"grouped":"flat";showFilters=init.showFilters===true;
customCategories=new Map(Array.isArray(init.customCategories)?init.customCategories.filter(v=>Array.isArray(v)&&typeof v[0]==="string"&&/^custom-[a-f0-9-]{36}$/.test(v[0])&&typeof v[1]==="string"&&v[1].trim()).slice(0,24).map(([k,v])=>[k,v.trim().slice(0,20)]):[]);
categoryOverrides=new Map(Array.isArray(init.categoryOverrides)?init.categoryOverrides.filter(v=>Array.isArray(v)&&typeof v[0]==="string"&&validCategory(v[1])).slice(0,500):[]);
mode=init.shortcutMode==="auto"||init.shortcutMode==="manual"?init.shortcutMode:Array.isArray(init.sites)?"manual":null;
pinned=(init.pinnedSites??init.sites??[]).filter(s=>s?.label&&typeof s.id==="string"&&Array.isArray(s.aliases)&&safeURL(s.url))
 .map(({icon,...s})=>s);
hidden=new Set((init.hiddenDomains??[]).filter(v=>typeof v==="string"));
siteLabels=new Map(Array.isArray(init.siteLabels)?init.siteLabels.filter(v=>Array.isArray(v)&&typeof v[0]==="string"&&typeof v[1]==="string"&&v[1].trim()).slice(0,500).map(([k,v])=>[k,v.trim().slice(0,40)]):[]);
fixedLabels=new Map(Array.isArray(init.fixedLabels)?init.fixedLabels.filter(v=>Array.isArray(v)&&typeof v[0]==="string"&&typeof v[1]==="string").slice(0,500).map(([k,v])=>[k,v.slice(0,40)]):[]);
dismissed=new Map(Array.isArray(init.dismissedSites)?init.dismissedSites.filter(v=>Array.isArray(v)&&typeof v[0]==="string"&&Number.isFinite(v[1])&&v[1]>Date.now()).slice(0,500):[]);
if(mode==="auto")aggregate=init.recommendationCache??null;
if(Array.isArray(init.sites)&&!Array.isArray(init.pinnedSites))await save();
await refresh();
