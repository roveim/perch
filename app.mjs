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
let pinned=[], hidden=new Set(), mode=null, aggregate=null, revision=0, loading=false, failed=false;
const CACHE_MS=10*60*1000;
function rows(){
 const matched=new Set(pinned.map(item=>publicDomain(item.url)).filter(Boolean));
 const auto=mode==="auto"?(aggregate?.domains??[]).filter(([domain])=>!matched.has(domain)&&!hidden.has(domain)).slice(0,MAX_RECOMMENDED)
 .map(([domain,count])=>({id:"auto-"+domain,label:domain,url:"https://"+domain+"/",auto:true,count})):[];
 const counts=new Map(aggregate?.domains??[]);
 return [...pinned.map(v=>({...v,count:mode==="auto"?counts.get(publicDomain(v.url)):undefined})),...auto];
}
function safeURL(url){try{const u=new URL(url);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password;}catch{return false;}}
function show(){
 const items=rows(),nodes=[];
 for(const item of items){if(!safeURL(item.url))continue;
  const li=el("li"),a=el("a"),circ=el("span","bubble"),label=el("span","label");
  const display=labelFor(item);a.href=item.url;a.referrerPolicy="no-referrer";a.title=display;
  circ.textContent=[...display][0]?.toUpperCase()??"·";
  label.textContent=display;
  const keyHint=el("span","shortcut-key");
  keyHint.textContent=triggerGlyph+String(nodes.length+1);keyHint.setAttribute("aria-hidden","true");
  a.append(circ,label);
  if(typeof item.count==="number"){const n=el("span","count");n.textContent=t(item.count===1?"visit":"visits",fmt.format(item.count));a.append(n);}
  a.append(keyHint);li.append(a);nodes.push(li);
 }
 cancelKeys();by("sites").replaceChildren(...nodes);
 by("onboard").hidden=mode!==null;
 by("list-mode").value=mode??"manual";
 by("status").textContent=mode===null?"":mode==="manual"?(nodes.length?"":t("empty")):
  failed?(aggregate?t("stale"):t("noHistory")):loading&&!aggregate?t("reading"):
  aggregate?.limited?t("autoLimited"):!nodes.length?t("autoEmpty"):t("autoApprox");
}
async function refresh(){
 const token=++revision;
 failed=false;loading=false;
 if(mode!=="auto"){show();edit();return;}
 const now=Date.now(),end=bounds(now).end;
 if(aggregate?.end===end&&now-aggregate.savedAt<CACHE_MS){show();edit();return;}
 loading=true;show();edit();
 try{
  const result=await recommend(chrome.history,now);
  if(token!==revision||mode!=="auto")return;
  aggregate=result;
  if(mode==="auto")await store.set({recommendationCache:result}).catch(()=>{});
 }catch{
  if(token===revision)failed=true;
 }finally{
  if(token===revision){loading=false;show();edit();}
 }
}
function edit(){
 const entries=[];
 for(const item of rows()){
  const li=el("li"),txt=el("span"),name=el("strong"),host=el("span","host"),buttons=el("span"),del=el("button","quiet");
  const display=labelFor(item);name.textContent=display;host.textContent=new URL(item.url).hostname;txt.append(name,host);
  del.textContent=t(item.auto?"hide":"delete");del.type="button";del.setAttribute("aria-label",t(item.auto?"hideSite":"deleteSite",display));
  del.addEventListener("click",async()=>{
   if(item.auto)hidden.add(display);
   else {pinned=pinned.filter(s=>s.id!==item.id);const domain=publicDomain(item.url);if(domain)hidden.add(domain);}
   await save(t(item.auto?"hiddenSite":"deleted",display));
  });
  if(item.auto){
   const pin=el("button","quiet");pin.type="button";pin.textContent=t("pin");pin.setAttribute("aria-label",t("pinSite",display));
   pin.addEventListener("click",async()=>{
    const parsed=normalizeAdded(display,item.url,pinned);
    if(parsed.error){by("notice").textContent=t(parsed.error);return;}
    pinned.push(parsed.item);hidden.delete(display);await save(t("pinned",display));
   });
   buttons.append(pin);
  }
  buttons.append(del);li.append(txt,buttons);entries.push(li);
 }
 by("edit-list").replaceChildren(...entries);
 by("restore-hidden").hidden=mode!=="auto"||!hidden.size;
}
async function save(msg=""){
 const snapshot={shortcutMode:mode,pinnedSites:pinned,hiddenDomains:[...hidden]};
 by("notice").textContent=msg;show();edit();
 try{await store.set(snapshot);}catch{by("notice").textContent=t("notSaved");}
}
async function setMode(next,open=false){
 mode=next;++revision;
 if(mode!=="auto"){aggregate=null;await store.remove("recommendationCache").catch(()=>{});}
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
 query.placeholder=engine.value?t("searchWith",engine.selectedOptions[0].textContent):t("searchWeb");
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
const mac=/^mac/i.test(navigator.userAgentData?.platform||navigator.platform||"");
const trigger=mac?"Meta":"Control", triggerGlyph=mac?"⌘":"Ctrl ";
let armed=false,hints=false,keyDigits="";
function cancelKeys(){
 armed=false;hints=false;keyDigits="";
 board.classList.remove("show-shortcut-keys");
 shortcutStatus.hidden=true;shortcutStatus.textContent="";
}
function inEditor(target){
 return by("editor").open||!!target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox]");
}
function otherModifiers(e){return e.altKey||e.shiftKey||(mac?e.ctrlKey:e.metaKey);}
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
const init=await store.get(["shortcutMode","pinnedSites","hiddenDomains","recommendationCache","sites"]).catch(()=>({}));
mode=init.shortcutMode==="auto"||init.shortcutMode==="manual"?init.shortcutMode:Array.isArray(init.sites)?"manual":null;
pinned=(init.pinnedSites??init.sites??[]).filter(s=>s?.label&&typeof s.id==="string"&&Array.isArray(s.aliases)&&safeURL(s.url))
 .map(({icon,...s})=>s);
hidden=new Set((init.hiddenDomains??[]).filter(v=>typeof v==="string"));
if(mode==="auto")aggregate=init.recommendationCache??null;
if(Array.isArray(init.sites)&&!Array.isArray(init.pinnedSites))await save();
await refresh();
