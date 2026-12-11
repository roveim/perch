export const DAY=86400000;
const ZONE=8*3600000;
export function bounds(now){const end=Math.floor((now+ZONE)/DAY)*DAY-ZONE;return {start:end-30*DAY,end};}
function safeURL(value,base=false){try{const raw=String(value||"").trim();if(!raw)return null;const u=new URL(base&&!/^[\w+.-]+:\/\//.test(raw)?"https://"+raw:raw);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password&&u.hostname?u:null;}catch{return null;}}
export function key(host){return host.toLowerCase().replace(/^www\./,"").replace(/\.$/,"");}
export function normalizeAdded(name,url,sites){
 const u=safeURL(url,true);if(!u)return {error:"invalidUrl"};
 u.hash="";const host=key(u.hostname);
 if(sites.some(s=>safeURL(s.url)?.href===u.href))return {error:"duplicateUrl"};
 if(sites.some(s=>!s.prefix&&s.aliases.some(a=>key(a)===host)))return {error:"duplicateDomain"};
 return {item:{id:"custom-"+host,label:String(name||"").trim().slice(0,40)||host,url:u.href,aliases:[host],custom:true}};
}
