import {dateKey,dates,excluded} from './clock.mjs';

function shift(key,days){
  const d=new Date(key+'T12:00:00');
  d.setDate(d.getDate()+days);
  return dateKey(d);
}
export function windowFor(now,since,preset,custom=[]){
  const available=dates(now).filter(k=>since && k>=since);
  const today=dateKey(now);
  const monday=shift(today,-((new Date(now).getDay()+6)%7));
  let [from,to]=({
    today:[today,today], yesterday:[shift(today,-1),shift(today,-1)],
    week:[monday,today], last:[shift(monday,-7),shift(monday,-1)],
    month:[today.slice(0,8)+'01',today], seven:[shift(today,-6),today],
    thirty:[shift(today,-29),today], ninety:[shift(today,-89),today],
    half:[shift(today,-179),today], year:[shift(today,-364),today],
    all:[available[0],today], custom
  })[preset];
  const keys=available.filter(k=>k>=from && k<=to);
  const partial=keys[0]!==from || keys.at(-1)!==to;
  const start=available.indexOf(from);
  const previous=!partial && start>=keys.length ? available.slice(start-keys.length,start) : [];
  return {available,keys,previous,partial};
}
// Saved sync data can predate a block. Apply the same exclusion when
// serving reports and daily insights without changing navigation hiding.
export function reportScope(data,blocked=[]){
  return blocked.length ? Object.fromEntries(Object.entries(data).map(([day,hosts])=>[
    day,Object.fromEntries(Object.entries(hosts).filter(([host])=>!excluded(host,blocked)))
  ])) : data;
}
export function fixedReportDay(search){
  const p=new URLSearchParams(search), day=p.get('date');
  if(p.get('period')!=='yesterday'||!/^\d{4}-\d{2}-\d{2}$/.test(day||''))return null;
  const stamp=+new Date(day+'T12:00:00');
  return Number.isFinite(stamp)&&dateKey(stamp)===day?day:null;
}
export function reportSelection(now,period,custom,pinnedDay){
  if(!pinnedDay)return {period,custom};
  return {period:pinnedDay===dates(now,2)[0]?'yesterday':'custom',custom:[pinnedDay,pinnedDay]};
}
export function csvFor(data,keys,resolve,category,filter){
  const lines=['Date,Domain,Category,Visits,Seconds'];
  function quote(value){
    let s=String(value);
    if (/^[\s\u0000-\u001f]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  }
  for(const k of keys)for(const [domain,hours] of Object.entries(data[k]||{})){
    const {cat}=resolve(domain);
    if(filter && (filter.host ? domain!==filter.host : cat!==filter.cat))continue;
    let ms=0,n=0;
    for(const [duration,count] of Object.values(hours)){ms+=duration;n+=count}
    lines.push([k,quote(domain),quote(category(cat)),n,ms/1000].join(','));
  }
  return '\uFEFF'+lines.join('\r\n')+'\r\n';
}
