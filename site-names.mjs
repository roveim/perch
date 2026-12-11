const clean=value=>typeof value==="string"?value.normalize("NFKC").replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu," ").replace(/\s+/gu," ").trim():"";
const generic=/^(?:home(?:page)?|welcome|index|loading|login|log in|sign in|dashboard|untitled|new tab|not found|error|redirecting|just a moment|首页|主页|登录|登入|欢迎|加载中|文档|搜索|首页入口|官方网站)$/iu;
function brief(s){
 return s.length>=2&&[...s].length<=28&&s.split(" ").length<=4&&!generic.test(s)&&
 !/[@/\\?#]|https?:|\b(?:not found|access denied|just a moment|forbidden|undefined)\b|^\d{3}\b/u.test(s.toLowerCase());
}
export function hostLabel(host){return host.replace(/^www\./i,"");}
export function preferredTitle(pages,host){
 const candidates=new Map();
 for(const {title,url,count} of pages){
  const u=new URL(url),home=u.pathname==="/"&&!u.search;
  const parts=clean(title).split(/\s+(?:[|·•—–:\-])\s+|[｜丨]/u).map(clean).filter(Boolean);
  for(const [part,i] of [...new Map(parts.map((p,i)=>[p,i]))]){
   if(!brief(part)&&!(hostLabel(host)==="x.com"&&part==="X"))continue;
   if(!home&&(parts.length===1||(i!==0&&i!==parts.length-1)))continue;
   const key=part.toLocaleLowerCase("en");
   const v=candidates.get(key)??{name:part,pages:0,visits:0,home:false};
   v.pages++;v.visits+=count;
   if(home&&!v.home)v.name=part;
   v.home||=home;
   candidates.set(key,v);
  }
 }
 return [...candidates.values()].filter(v=>v.home||v.pages>=2)
  .sort((a,b)=>b.pages-a.pages||Number(b.home)-Number(a.home)||b.visits-a.visits||a.name.length-b.name.length||a.name.localeCompare(b.name))[0]?.name??hostLabel(host);
}
