export const DAY=86400000;
const ZONE=8*3600000;
export function bounds(now){const end=Math.floor((now+ZONE)/DAY)*DAY-ZONE;return {start:end-30*DAY,end};}
function safeURL(value,base=false){try{const raw=String(value||"").trim();if(!raw)return null;const u=new URL(base&&!/^[\w+.-]+:\/\//.test(raw)?"https://"+raw:raw);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password&&u.hostname?u:null;}catch{return null;}}
export function key(host){return host.toLowerCase().replace(/^www\./,"").replace(/\.$/,"");}
function pathMatches(value,prefix){return !prefix||value===prefix||value.startsWith(prefix+"/");}
export function rulesFor(sites,defaults){const seen=new Set(sites.map(s=>s.id));const all=[...sites,...defaults.filter(s=>!seen.has(s.id)&&(s.id==="dot"||s.id==="duet"))];return all.flatMap(s=>(s.aliases??[]).map(d=>({id:s.id,host:key(d),prefix:s.prefix??"",wild:s.wild??false,active:seen.has(s.id)}))).sort((a,b)=>b.prefix.length-a.prefix.length||b.host.length-a.host.length);}
export function classify(raw,rules){const u=safeURL(raw);if(!u)return null;const host=key(u.hostname);const r=rules.find(r=>(host===r.host||(r.wild&&host.endsWith("."+r.host)))&&pathMatches(u.pathname,r.prefix));return r?.active?r.id:null;}
export function normalizeAdded(name,url,sites){
 const u=safeURL(url,true);if(!u)return {error:"请输入有效的 HTTP 或 HTTPS 网址，且不要包含账号或密码。"};
 u.hash="";const host=key(u.hostname);
 if(sites.some(s=>safeURL(s.url)?.href===u.href))return {error:"这个网址已在列表里。"};
 const isPresetChild=(host==="claude.ai"&&u.pathname.replace(/\/$/,"")==="/duet")||(host==="chatgpt.com"&&u.pathname.replace(/\/$/,"")==="/dots");
 if(!isPresetChild&&sites.some(s=>!s.prefix&&s.aliases.some(a=>key(a)===host)))return {error:"这个域名已有入口。"};
 return {item:{id:"custom-"+host,label:String(name||"").trim().slice(0,40)||host,url:u.href,aliases:[host],custom:true}};
}
export function sortSites(sites,counts){return [...sites].sort((a,b)=>(counts?.[b.id]??0)-(counts?.[a.id]??0));}
const SKIP=new Set(["auto_subframe","manual_subframe"]);
export async function countHistory(history,sites,defaults,now=Date.now(),progress=()=>{}){
 const {start,end}=bounds(now),rules=rulesFor(sites,defaults);
 const queries=[...new Set(rules.filter(r=>r.active).map(r=>r.host))];
 const maxResults=5000,counts=Object.fromEntries(sites.map(s=>[s.id,0])),urls=new Map();
 let limited=false;
 for(let i=0;i<queries.length;i+=8){
  const batch=await Promise.all(queries.slice(i,i+8).map(text=>history.search({text,startTime:start,endTime:end,maxResults})));
  for(const hits of batch){
   if(hits.length>=maxResults)limited=true;
   for(const hit of hits){if(!hit.url||urls.has(hit.url))continue;const id=classify(hit.url,rules);if(id)urls.set(hit.url,id);}
  }
 }
 const matched=[...urls];let next=0,done=0;
 async function task(){while(next<matched.length){
  const [url,id]=matched[next++],visits=await history.getVisits({url});
  counts[id]+=visits.filter(v=>v.isLocal===true&&v.visitTime>=start&&v.visitTime<end&&!SKIP.has(v.transition)).length;
  if(++done%60===0)progress(done,matched.length);
 }}
 await Promise.all(Array.from({length:Math.min(12,matched.length)},task));
 return {counts,start,end,limited};
}