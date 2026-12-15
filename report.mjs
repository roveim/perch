import {dateKey,dates} from './clock.mjs';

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
