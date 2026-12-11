import defaults from "./defaults.mjs";
import {bounds,countHistory,normalizeAdded,sortSites} from "./ranking.mjs";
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
const labelFor=item=>item.customLabel||(nameKeys.has(item.id)?t(nameKeys.get(item.id)):item.label);
const store=chrome.storage.local;
let sites=defaults, current=null, revision=0;
const CACHE_MS=10*60*1000, fmt=new Intl.NumberFormat(language);
const signature=()=>JSON.stringify(sites.map(s=>[s.id,s.aliases,s.prefix||""]));
function safeURL(url){try{const u=new URL(url);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password;}catch{return false;}}
function show(result=null){
 const items=sortSites(sites,result?.counts),nodes=[];
 for(const item of items){if(!safeURL(item.url))continue;
  const li=el("li"),a=el("a"),circ=el("span","bubble"),label=el("span","label");
  const display=labelFor(item);a.href=item.url;a.referrerPolicy="no-referrer";a.title=display;
  if(item.icon){const img=el("img");img.src=item.icon;img.alt="";img.addEventListener("error",()=>{circ.textContent=[...display][0]??"·"},{once:true});circ.append(img);}
  else circ.textContent=[...display][0]??"·";
  label.textContent=display;
  const keyHint=el("span","shortcut-key");
  keyHint.textContent="⌃"+String(nodes.length+1);keyHint.setAttribute("aria-hidden","true");
  a.append(circ,label);
  if(result){const n=el("span","count");n.textContent=t(result.counts[item.id]===1?"visit":"visits",fmt.format(result.counts[item.id]??0));a.append(n);}
  a.append(keyHint);li.append(a);nodes.push(li);
 }
 cancelKeys();by("sites").replaceChildren(...nodes);
 if(!nodes.length)by("status").textContent=t("empty");
 else if(result)by("status").textContent=result.limited?t("limited"):t("period");
 else by("status").textContent=t("reading");
}
async function refresh(cache=null){
 const token=++revision,sig=signature(),now=Date.now(),b=bounds(now);
 const fits=cache?.sig===sig&&cache?.end===b.end;
 current=fits?cache:null;show(current);
 if(fits&&now-cache.savedAt<CACHE_MS)return;
 if(!sites.length)return;
 try{
  const fresh=await countHistory(chrome.history,sites,defaults,now,(i,n)=>{if(token===revision&&!current)by("status").textContent=t("counting",fmt.format(i),fmt.format(n));});
  if(token!==revision)return;
  current={...fresh,sig,savedAt:now};show(current);await store.set({cache:current});
 }catch{
  if(token===revision)by("status").textContent=current?t("stale"):t("noHistory");
 }
}
function edit(){
 const rows=[];
 for(const item of sites){
  const li=el("li"),txt=el("span"),name=el("strong"),host=el("span","host"),del=el("button","quiet");
  const display=labelFor(item);name.textContent=display;host.textContent=new URL(item.url).hostname;txt.append(name,host);
  del.textContent=t("delete");del.type="button";del.setAttribute("aria-label",t("deleteSite",display));
  del.addEventListener("click",async()=>{sites=sites.filter(s=>s.id!==item.id);await save(t("deleted",display));});
  li.append(txt,del);rows.push(li);
 }
 by("edit-list").replaceChildren(...rows);
}
async function save(msg){edit();by("notice").textContent=msg;try{await store.set({sites});await refresh();}catch{by("notice").textContent=t("notSaved");}}
by("manage").addEventListener("click",()=>{cancelKeys();edit();by("notice").textContent="";by("editor").showModal();});
by("close").addEventListener("click",()=>by("editor").close());
by("add").addEventListener("submit",async ev=>{ev.preventDefault();
 const parsed=normalizeAdded(by("name").value,by("url").value,sites);
 if(parsed.error){by("notice").textContent=t(parsed.error);return;}
 const preset=defaults.find(s=>new URL(s.url).href===parsed.item.url);
 const customLabel=by("name").value.trim().slice(0,40);
 const item=preset?(customLabel?{...preset,customLabel}:preset):parsed.item;
 sites=[...sites,item];by("add").reset();await save(t("added",labelFor(item)));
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
const board=by("sites");
let controlHeld=false,keyDigits="",keyOverflow=false;
function cancelKeys(){
 controlHeld=false;keyDigits="";keyOverflow=false;
 board.classList.remove("show-shortcut-keys");
}
function inEditor(target){
 return by("editor").open||!!target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox]");
}
function hasOtherModifiers(e){return e.altKey||e.metaKey||e.shiftKey;}
window.addEventListener("keydown",e=>{
 if(hasOtherModifiers(e)||inEditor(e.target)||e.isComposing||e.defaultPrevented){cancelKeys();return;}
 if(e.key==="Control"){
  if(e.repeat||controlHeld||!board.childElementCount)return;
  controlHeld=true;board.classList.add("show-shortcut-keys");return;
 }
 if(!controlHeld)return;
 if(!e.ctrlKey||!/^\d$/.test(e.key)){cancelKeys();return;}
 e.preventDefault();
 if(e.repeat)return;
 const maxDigits=String(board.childElementCount).length;
 if(keyDigits.length>=maxDigits)keyOverflow=true;
 else keyDigits+=e.key;
});
window.addEventListener("keyup",e=>{
 if(e.key!=="Control")return;
 const number=Number(keyDigits);
 const selected=controlHeld&&!keyOverflow&&!hasOtherModifiers(e)&&!inEditor(e.target)&&/^[1-9]\d*$/.test(keyDigits)
  ? board.children[number-1]?.querySelector("a[href]") : null;
 cancelKeys();
 if(selected){e.preventDefault();selected.click();}
});
window.addEventListener("blur",cancelKeys);
document.addEventListener("visibilitychange",()=>{if(document.hidden)cancelKeys();});
document.addEventListener("focusin",e=>{if(inEditor(e.target))cancelKeys();});
const init=await store.get(["sites","cache"]).catch(()=>({}));
if(Array.isArray(init.sites)){
 const known=new Map(defaults.map(item=>[item.id,item]));
 sites=init.sites.flatMap(s=>{
  const preset=known.get(s?.id);
  if(preset)return [typeof s.customLabel==="string"&&s.customLabel.trim()?{...preset,customLabel:s.customLabel.trim().slice(0,40)}:preset];
  return s?.custom===true&&typeof s.id==="string"&&s.id.startsWith("custom-")&&s.label&&Array.isArray(s.aliases)&&safeURL(s.url)?[s]:[];
 });
 if(sites.length!==init.sites.length)await store.set({sites}).catch(()=>{});
}
await refresh(init.cache);
