import defaults from "./defaults.mjs";
import {bounds,countHistory,normalizeAdded,sortSites} from "./ranking.mjs";
const by=id=>document.getElementById(id), el=(tag,cls)=>Object.assign(document.createElement(tag),{className:cls??""});
const store=chrome.storage.local;
let sites=defaults, current=null, revision=0;
const CACHE_MS=10*60*1000, fmt=new Intl.NumberFormat("zh-CN");
const signature=()=>JSON.stringify(sites.map(s=>[s.id,s.aliases,s.prefix||""]));
function safeURL(url){try{const u=new URL(url);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password;}catch{return false;}}
function show(result=null){
 const items=sortSites(sites,result?.counts),nodes=[];
 for(const item of items){if(!safeURL(item.url))continue;
  const li=el("li"),a=el("a"),circ=el("span","bubble"),label=el("span","label");
  a.href=item.url;a.referrerPolicy="no-referrer";a.title=item.label;
  if(item.icon){const img=el("img");img.src=item.icon;img.alt="";img.addEventListener("error",()=>{circ.textContent=[...item.label][0]??"·"},{once:true});circ.append(img);}
  else circ.textContent=[...item.label][0]??"·";
  label.textContent=item.label;a.append(circ,label);
  if(result){const n=el("span","count");n.textContent=fmt.format(result.counts[item.id]??0)+" 次";a.append(n);}
  li.append(a);nodes.push(li);
 }
 by("sites").replaceChildren(...nodes);
 if(!nodes.length)by("status").textContent="还没有网站，可点「设置」添加。";
 else if(result)by("status").textContent=result.limited?"近 30 天 · 历史记录过多，次数为下限":"近 30 天 · 本机 Chrome";
 else by("status").textContent="正在读取本机访问次数…";
}
async function refresh(cache=null){
 const token=++revision,sig=signature(),now=Date.now(),b=bounds(now);
 const fits=cache?.sig===sig&&cache?.end===b.end;
 current=fits?cache:null;show(current);
 if(fits&&now-cache.savedAt<CACHE_MS)return;
 if(!sites.length)return;
 try{
  const fresh=await countHistory(chrome.history,sites,defaults,now,(i,n)=>{if(token===revision&&!current)by("status").textContent="正在统计本机历史 "+i+"/"+n+"…";});
  if(token!==revision)return;
  current={...fresh,sig,savedAt:now};show(current);await store.set({cache:current});
 }catch{
  if(token===revision)by("status").textContent=current?"暂未更新，显示上次本机统计":"无法读取 Chrome 历史，暂按列表顺序显示";
 }
}
function edit(){
 const rows=[];
 for(const item of sites){
  const li=el("li"),txt=el("span"),name=el("strong"),host=el("span","host"),del=el("button","quiet");
  name.textContent=item.label;host.textContent=new URL(item.url).hostname;txt.append(name,host);
  del.textContent="删除";del.type="button";del.setAttribute("aria-label","删除 "+item.label);
  del.addEventListener("click",async()=>{sites=sites.filter(s=>s.id!==item.id);await save("已删除 "+item.label+"。");});
  li.append(txt,del);rows.push(li);
 }
 by("edit-list").replaceChildren(...rows);
}
async function save(msg){edit();by("notice").textContent=msg;try{await store.set({sites});await refresh();}catch{by("notice").textContent="Chrome 没能保存此次更改。";}}
by("manage").addEventListener("click",()=>{edit();by("notice").textContent="";by("editor").showModal();});
by("close").addEventListener("click",()=>by("editor").close());
by("add").addEventListener("submit",async ev=>{ev.preventDefault();
 const parsed=normalizeAdded(by("name").value,by("url").value,sites);
 if(parsed.error){by("notice").textContent=parsed.error;return;}
 const preset=defaults.find(s=>new URL(s.url).href===parsed.item.url);
 sites=[...sites,preset??parsed.item];by("add").reset();await save("已添加 "+(preset?.label??parsed.item.label)+"。");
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
 query.placeholder=engine.value?"用 "+engine.selectedOptions[0].textContent+" 搜索":"搜索网页";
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
 }catch{searchStatus.textContent="无法开始搜索，请重试或使用 Chrome 地址栏。";}
});choose("");
const init=await store.get(["sites","cache"]).catch(()=>({}));
if(Array.isArray(init.sites)){
 const known=new Map(defaults.map(item=>[item.id,item]));
 sites=init.sites.flatMap(s=>{
  const preset=known.get(s?.id);
  if(preset)return [preset];
  return s?.custom===true&&typeof s.id==="string"&&s.id.startsWith("custom-")&&s.label&&Array.isArray(s.aliases)&&safeURL(s.url)?[s]:[];
 });
 if(sites.length!==init.sites.length)await store.set({sites}).catch(()=>{});
}
await refresh(init.cache);