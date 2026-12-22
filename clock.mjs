import {publicDomain} from './recommendations.mjs';
import {key} from './ranking.mjs';

export const permissions = ['tabs','idle','alarms'];
export const intervals = [60,180,300,600];
export const maxGap = 90000;
export const minStay = 1000;
export const SYNC_BUCKET = 'sync';
export const MAX_HOUR_MS = 3600000;
export const MAX_HOUR_VISITS = 3600;
// A day with a repeated hour (DST fall-back) lasts 25 hours.
export const MAX_DAY_MS = 90000000;
export const MAX_DAY_VISITS = 86400;
export const isHourBucket = h => /^(?:[0-9]|1[0-9]|2[0-3])$/.test(String(h));
// Host names come from storage, backups and other devices: never let one
// address an object prototype.
export const safeHost = h => typeof h === 'string' && h.length > 0 && h.length <= 253
  && h !== '__proto__' && h !== 'constructor' && h !== 'prototype';
// A visit counts only after one second, and only the visit that starts in the
// last second of a bucket can put less than a second into it.
export const plausibleVisits = (ms, n, buckets = 1) => n <= Math.floor(ms / 1000) + buckets + 1;
// On a DST fall-back day one local hour happens twice. The record may come from
// another zone: this device can have travelled since, or it is another
// device's. Clocks go back on Sundays, in these months, nearly everywhere.
export function hourCap(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  if (!y || !m || !d) return MAX_HOUR_MS;
  if ([3, 4, 9, 10, 11].includes(m) && new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0) return 2 * MAX_HOUR_MS;
  return new Date(y, m - 1, d + 1) - new Date(y, m - 1, d) > 86400000 ? 2 * MAX_HOUR_MS : MAX_HOUR_MS;
}
export function validTzOffset(tz) {
  return Number.isInteger(tz) && tz >= -840 && tz <= 840;
}
export function offsetOn(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTimezoneOffset();
}
// Offsets of a named time zone, by date. A backup can span clock changes, so
// one offset is not enough. Falls back to this device's zone.
export function zoneOffsets(timeZone) {
  let format;
  try {
    if (typeof timeZone !== 'string' || !timeZone) return offsetOn;
    format = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  } catch { return offsetOn; }
  return date => {
    const at = Date.parse(date + 'T12:00:00Z');
    const p = Object.fromEntries(format.formatToParts(at).map(x => [x.type, Number(x.value)]));
    return (at - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)) / 60000;
  };
}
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
export function summarize(data, keys, resolve, filter=null, metric='ms', groupBy='cats', cutoff=null) {
  const bySite=new Map(),byCat=new Map();
  const chart = Array.from({length:keys.length===1?24:keys.length},()=>new Map());
  let ms=0,n=0,unslicable=false;
  for(const [i,date] of keys.entries()) {
    const capHour = cutoff && cutoff.day === date && Number.isInteger(cutoff.maxHour) ? cutoff.maxHour : null;
    for(const [host,hours] of Object.entries(data[date]||{})) {
      const meta = bySite.get(host) || {...resolve(host),host,ms:0,n:0};
      if(filter && (filter.host ? filter.host!==host : filter.cat!==meta.cat)) continue;
      const cat = byCat.get(meta.cat) || {cat:meta.cat,ms:0,n:0};
      const series=groupBy==='sites'?host:meta.cat;
      let hit=false;
      for(const [hour,[time,visits]] of Object.entries(hours)){
        if(!(time>0 || visits>0)) continue;
        if(capHour !== null){
          if(isHourBucket(hour)){
            if(Number(hour) > capHour) continue;
          }else if(capHour < 23){
            // Remote synced totals are whole-day buckets and cannot be sliced by hour.
            unslicable=true;
            continue;
          }
        }
        hit=true;
        if(keys.length!==1 || isHourBucket(hour)){
          const bar=chart[keys.length===1?Number(hour):i];
          bar.set(series,(bar.get(series)||0)+(metric==='n'?visits:time));
        }
        ms+=time; n+=visits; meta.ms+=time; meta.n+=visits; cat.ms+=time; cat.n+=visits;
      }
      if(hit){ bySite.set(host,meta); byCat.set(meta.cat,cat); }
    }
  }
  return {ms,n,sites:[...bySite.values()],cats:[...byCat.values()],chart,unslicable};
}
