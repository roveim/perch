import {publicDomain} from './recommendations.mjs';
import {key} from './ranking.mjs';

export const permissions = ['tabs','idle','alarms'];
export const intervals = [60,180,300,600];
export const maxGap = 90000;
export const minStay = 1000;
export function dateKey(date) {
  const d = new Date(date);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}
export function dates(end, length=365) {
  const d = new Date(end);
  d.setHours(12,0,0,0);
  return Array.from({length}, (_,i)=>{
    const key = dateKey(d);
    d.setDate(d.getDate()-1);
    return key;
  }).reverse();
}
export function excluded(host, list) {
  return list.some(x=>host===x || host.endsWith('.'+x));
}
export function trackedHost(url, list=[]) {
  const host = key(publicDomain(url));
  return host && !excluded(host,list) ? host : null;
}
// Each uninterrupted foreground stay starts once, independent of reloads.
// Bucket boundaries use local time, including days with clock changes.
export function slices(prev, now) {
  if (!prev || now <= prev.at || now-prev.at > maxGap || (prev.fresh && now-prev.at<minStay)) return [];
  const out=[];
  for(let at=prev.at;at<now;){
    const d=new Date(at);
    const end=Math.min(now, at + 3600000 - (d.getMinutes()*60000+d.getSeconds()*1000+d.getMilliseconds()));
    out.push({date:dateKey(d),hour:d.getHours(),host:prev.host,ms:end-at,n:+(prev.fresh && at===prev.at)});
    at=end;
  }
  return out;
}
export function nextAnchor(prev, now, tab, host) {
  if(!host) return null;
  const same = prev && prev.host===host && prev.tab===tab && now>=prev.at && now-prev.at<=maxGap;
  if(same && prev.fresh && now-prev.at < minStay) return prev;
  return {at:now,tab,host,fresh:!same};
}
export function addSlice(day,{hour,host,ms,n}){
  const hours = day[host] ??= {};
  const pair = hours[hour] ??= [0,0];
  pair[0]+=ms;
  pair[1]+=n;
}
export function summarize(data, keys, resolve, filter=null, metric='ms', groupBy='cats') {
  const bySite=new Map(),byCat=new Map();
  const chart = Array.from({length:keys.length===1?24:keys.length},()=>new Map());
  let ms=0,n=0;
  for(const [i,date] of keys.entries()) {
    for(const [host,hours] of Object.entries(data[date]||{})) {
      const meta = bySite.get(host) || {...resolve(host),host,ms:0,n:0};
      if(filter && (filter.host ? filter.host!==host : filter.cat!==meta.cat)) continue;
      const cat = byCat.get(meta.cat) || {cat:meta.cat,ms:0,n:0};
      const series=groupBy==='sites'?host:meta.cat;
      for(const [hour,[time,visits]] of Object.entries(hours)){
        const bar=chart[keys.length===1?Number(hour):i];
        bar.set(series,(bar.get(series)||0)+(metric==='n'?visits:time));
        ms+=time; n+=visits; meta.ms+=time; meta.n+=visits; cat.ms+=time; cat.n+=visits;
      }
      bySite.set(host,meta); byCat.set(meta.cat,cat);
    }
  }
  return {ms,n,sites:[...bySite.values()],cats:[...byCat.values()],chart};
}
