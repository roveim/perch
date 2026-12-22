import { isHourBucket, SYNC_BUCKET, MAX_HOUR_VISITS, MAX_DAY_MS, MAX_DAY_VISITS, safeHost, plausibleVisits, hourCap, validTzOffset, offsetOn } from './clock.mjs';

// Local encryption limits exposure in raw database files. The key is held by
// this same browser profile, so no protection against access to a live profile.
const store='days';
const isPlain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
let opening;
function db(){
  return opening ??= new Promise((resolve,reject)=>{
    const request=indexedDB.open('perch-time',1);
    request.onupgradeneeded=()=>request.result.createObjectStore(store);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
async function run(write,operation){
  const database=await db();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction(store,write?'readwrite':'readonly');
    const result=operation(tx.objectStore(store));
    tx.oncomplete=()=>resolve(result?.result);
    tx.onabort=()=>reject(tx.error);
  });
}
async function secret(){
  const existing=await run(false,s=>s.get('key'));
  if(existing) return existing;
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  await run(true,s=>s.put(key,'key'));
  return key;
}
const params=(date,iv)=>({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(date)});

export function cleanLocalRow(rawRow, date){
  if(!isPlain(rawRow)) return {row:{},dirty:rawRow!==undefined && rawRow!==null};
  const cap=hourCap(date);
  const row={};
  let dirty=false;
  for(const [host,hours] of Object.entries(rawRow)){
    if(!safeHost(host) || !isPlain(hours)){dirty=true;continue;}
    const cleanHours={};
    for(const [hour,pair] of Object.entries(hours)){
      if(!isHourBucket(hour) || !Array.isArray(pair) || pair.length!==2){dirty=true;continue;}
      const [ms,n]=pair;
      if(!Number.isFinite(ms) || !Number.isFinite(n) || ms<0 || n<0 || !(ms>0||n>0) || ms>cap || n>MAX_HOUR_VISITS || !plausibleVisits(ms,n)){
        dirty=true;
        continue;
      }
      const rMs=Math.round(ms), rN=Math.round(n);
      if(rMs!==ms || rN!==n) dirty=true;
      if(rMs>0 || rN>0) cleanHours[String(hour)]=[rMs,rN];
      else dirty=true;
    }
    if(Object.keys(cleanHours).length) row[host]=cleanHours;
    else dirty=true;
  }
  return {row,dirty};
}

export function cleanRemoteByDev(rawByDev, ignoreDeviceId = null){
  if(!isPlain(rawByDev)) return {byDev:{},dirty:rawByDev!==undefined && rawByDev!==null};
  const byDev={};
  let dirty=false;
  for(const [devId,hosts] of Object.entries(rawByDev)){
    if(!safeHost(devId) || devId===ignoreDeviceId || !isPlain(hosts)){dirty=true;continue;}
    const cleanHosts={};
    for(const [host,pair] of Object.entries(hosts)){
      if(!safeHost(host) || !Array.isArray(pair) || pair.length!==2){dirty=true;continue;}
      const [ms,n]=pair;
      if(!Number.isFinite(ms) || !Number.isFinite(n) || ms<0 || n<0 || !(ms>0||n>0) || ms>MAX_DAY_MS || n>MAX_DAY_VISITS || !plausibleVisits(ms,n,24)){
        dirty=true;
        continue;
      }
      const rMs=Math.round(ms), rN=Math.round(n);
      if(rMs!==ms || rN!==n) dirty=true;
      if(rMs>0 || rN>0) cleanHosts[host]=[rMs,rN];
      else dirty=true;
    }
    if(Object.keys(cleanHosts).length) byDev[devId]=cleanHosts;
    else dirty=true;
  }
  return {byDev,dirty};
}

export function cleanRemoteHourlyByDev(rawByDev, date, ignoreDeviceId = null){
  if(!isPlain(rawByDev)) return {byDev:{},dirty:rawByDev!==undefined && rawByDev!==null};
  const cap=hourCap(date);
  const byDev={};
  let dirty=false;
  for(const [devId,rec] of Object.entries(rawByDev)){
    if(!safeHost(devId) || devId===ignoreDeviceId || !isPlain(rec) || !validTzOffset(rec.tz) || !isPlain(rec.h)){dirty=true;continue;}
    const cleanHosts={};
    for(const [host,hours] of Object.entries(rec.h)){
      if(!safeHost(host) || !isPlain(hours)){dirty=true;continue;}
      const cleanHours={};
      for(const [hour,pair] of Object.entries(hours)){
        if(!isHourBucket(hour) || !Array.isArray(pair) || pair.length!==2){dirty=true;continue;}
        const [ms,n]=pair;
        if(!Number.isFinite(ms) || !Number.isFinite(n) || ms<0 || n<0 || !(ms>0||n>0) || ms>cap || n>MAX_HOUR_VISITS || !plausibleVisits(ms,n)){
          dirty=true;
          continue;
        }
        const rMs=Math.round(ms), rN=Math.round(n);
        if(rMs!==ms || rN!==n) dirty=true;
        if(rMs>0 || rN>0) cleanHours[String(Number(hour))]=[rMs,rN];
        else dirty=true;
      }
      if(Object.keys(cleanHours).length) cleanHosts[host]=cleanHours;
      else dirty=true;
    }
    if(Object.keys(cleanHosts).length){
      const partial=rec.partial===true;
      if(typeof rec.partial!=='boolean') dirty=true;
      byDev[devId]={tz:rec.tz,partial,h:cleanHosts};
    }else dirty=true;
  }
  return {byDev,dirty};
}

async function persistCleaned(key, updates, deletes){
  const items=await Promise.all(Object.entries(updates).map(async ([k,val])=>{
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const bytes=await crypto.subtle.encrypt(params(k,iv),key,new TextEncoder().encode(JSON.stringify(val)));
    return {k,iv,bytes};
  }));
  if(!items.length && !deletes.length) return;
  await run(true,s=>{
    for(const {k,iv,bytes} of items) s.put({iv,bytes},k);
    for(const k of deletes) s.delete(k);
  });
}

export async function loadLocalDays(keys){
  const records=await Promise.all(keys.map(date=>run(false,s=>s.get(date))));
  const data={};
  if(records.some(Boolean)){
    const key=await secret();
    const updates={}, deletes=[];
    await Promise.all(records.map(async(rec,i)=>{
      if(!rec) return;
      const date=keys[i];
      const raw=await crypto.subtle.decrypt(params(date,rec.iv),key,rec.bytes);
      const {row,dirty}=cleanLocalRow(JSON.parse(new TextDecoder().decode(raw)),date);
      if(Object.keys(row).length){
        data[date]=row;
        if(dirty) updates[date]=row;
      }else if(dirty){
        deletes.push(date);
      }
    }));
    await persistCleaned(key, updates, deletes);
  }
  return data;
}

async function loadRemote(prefix, clean, keys){
  const records=await Promise.all(keys.map(d=>run(false,s=>s.get(prefix+d))));
  const data={};
  if(records.some(Boolean)){
    const key=await secret();
    const updates={}, deletes=[];
    await Promise.all(records.map(async(rec,i)=>{
      if(!rec) return;
      const date=keys[i], sk=prefix+date;
      const raw=await crypto.subtle.decrypt(params(sk,rec.iv),key,rec.bytes);
      const {byDev,dirty}=clean(JSON.parse(new TextDecoder().decode(raw)),date);
      if(Object.keys(byDev).length){
        data[date]=byDev;
        if(dirty) updates[sk]=byDev;
      }else if(dirty){
        deletes.push(sk);
      }
    }));
    await persistCleaned(key, updates, deletes);
  }
  return data;
}
export const loadRemoteDays=keys=>loadRemote('sync:',raw=>cleanRemoteByDev(raw),keys);
export const loadRemoteHourlyDays=keys=>loadRemote('synch:',(raw,date)=>cleanRemoteHourlyByDev(raw,date),keys);

// Received hours outlive a daylight-saving change, so a day is also matched
// against this device's offset on that day, not only today's.
const matchesHere=(tz,date,myTz)=>tz===myTz || tz===offsetOn(date);

function addDays(into, data){
  for(const [date,hosts] of Object.entries(data)){
    const row=into[date]??={};
    for(const [host,hours] of Object.entries(hosts)){
      const mine=row[host]??={};
      for(const [bucket,[ms,n]] of Object.entries(hours)){
        const cur=mine[bucket]??=[0,0];
        cur[0]+=ms;
        cur[1]+=n;
      }
    }
  }
  return into;
}
export function mergeDays(local, others){
  return Object.keys(others).length ? addDays(addDays({},local),others) : local;
}
export async function loadDays(keys, now = Date.now()){
  const {local,others}=await loadDaysByDevice(keys,now);
  return mergeDays(local,others);
}

// The same days split into what this device recorded and what came from others.
export async function loadDaysByDevice(keys, now = Date.now()){
  const allKeys=[...keys,...keys.map(d=>'sync:'+d),...keys.map(d=>'synch:'+d)];
  const records=await Promise.all(allKeys.map(k=>run(false,s=>s.get(k))));
  const local={}, others={};
  if(records.some(Boolean)){
    const key=await secret();
    const nKeys=keys.length;
    const hOffset=nKeys*2;
    const myTz=new Date(now).getTimezoneOffset();
    const updates={}, deletes=[];
    const remoteDailyByDate=new Map();
    const hourlyByDate=new Map();

    await Promise.all([
      ...keys.map(async(date,i)=>{
        const localRec=records[i];
        if(localRec){
          const raw=await crypto.subtle.decrypt(params(date,localRec.iv),key,localRec.bytes);
          const cleaned=cleanLocalRow(JSON.parse(new TextDecoder().decode(raw)),date);
          if(Object.keys(cleaned.row).length){
            local[date]=cleaned.row;
            if(cleaned.dirty) updates[date]=cleaned.row;
          }else if(cleaned.dirty){
            deletes.push(date);
          }
        }
        const remoteRec=records[nKeys+i];
        if(remoteRec){
          const sk='sync:'+date;
          const raw=await crypto.subtle.decrypt(params(sk,remoteRec.iv),key,remoteRec.bytes);
          const cleaned=cleanRemoteByDev(JSON.parse(new TextDecoder().decode(raw)));
          if(cleaned.dirty){
            if(Object.keys(cleaned.byDev).length) updates[sk]=cleaned.byDev;
            else deletes.push(sk);
          }
          if(Object.keys(cleaned.byDev).length) remoteDailyByDate.set(date,cleaned.byDev);
        }
      }),
      ...keys.map(async(rDate,i)=>{
        const hRec=records[hOffset+i];
        if(!hRec) return;
        const hk='synch:'+rDate;
        const raw=await crypto.subtle.decrypt(params(hk,hRec.iv),key,hRec.bytes);
        const cleaned=cleanRemoteHourlyByDev(JSON.parse(new TextDecoder().decode(raw)),rDate);
        if(cleaned.dirty){
          if(Object.keys(cleaned.byDev).length) updates[hk]=cleaned.byDev;
          else deletes.push(hk);
        }
        if(Object.keys(cleaned.byDev).length) hourlyByDate.set(rDate,cleaned.byDev);
      })
    ]);

    const addBucket=(row,host,bucket,ms,n)=>{
      if(!(ms>0||n>0))return;
      const hours=row[host]??={};
      const cur=hours[bucket]??=[0,0];
      cur[0]+=ms;
      cur[1]+=n;
    };

    for(const date of keys){
      let target=null;
      const dailyDevs=remoteDailyByDate.get(date) || {};
      const hourlyDevs=hourlyByDate.get(date) || {};
      for(const devId of new Set([...Object.keys(dailyDevs),...Object.keys(hourlyDevs)])){
        const daily=dailyDevs[devId] || {};
        // Do not shift daily totals across dates. Different offsets and partially
        // synced days cannot be projected without losing or double-counting totals.
        const rec=hourlyDevs[devId];
        const hourly=rec && matchesHere(rec.tz,date,myTz) ? rec.h : {};
        for(const host of new Set([...Object.keys(daily),...Object.keys(hourly)])){
          const buckets=Object.entries(hourly[host] || {});
          const total=daily[host];
          const [sumMs,sumN]=buckets.reduce(([tm,tn],[,[ms,n]])=>[tm+ms,tn+n],[0,0]);
          target??={};
          // Daily and hourly lanes can arrive separately. Don't display stale
          // hours that would inflate a hostname above its known daily total.
          if(total && (sumMs>total[0] || sumN>total[1])){
            addBucket(target,host,SYNC_BUCKET,...total);
            continue;
          }
          for(const [hr,[ms,n]] of buckets) addBucket(target,host,hr,ms,n);
          if(total) addBucket(target,host,SYNC_BUCKET,total[0]-sumMs,total[1]-sumN);
        }
      }
      if(target && Object.keys(target).length) others[date]=target;
    }
    await persistCleaned(key, updates, deletes);
  }
  return {local,others};
}

export async function saveRemoteDays(entries, options = {}){
  // entries: [{ d: 'YYYY-MM-DD', b: deviceId, h: { host: [ms, n] } }]
  // reconcile: `lanes` maps each device that has a cloud lane to the first
  // date that lane is complete for (null: every date). For those devices the
  // lane replaces the cache from that date on; devices without a lane, older
  // truncated dates and dates up to `ignoreUntil` keep their cached totals.
  const { reconcile = false, lanes = new Map(), ignoreUntil = null, myDeviceId = null } = options;
  if(!reconcile && !entries?.length) return false;
  const byDate=new Map();
  for(const e of entries||[]){
    if(!e?.d||!safeHost(e?.b)||!isPlain(e?.h)||e.b===myDeviceId) continue;
    const cleanH={};
    for(const [host,pair] of Object.entries(e.h)){
      if(!safeHost(host) || !Array.isArray(pair) || pair.length!==2) continue;
      const [ms,n]=pair;
      if(!Number.isFinite(ms) || !Number.isFinite(n) || ms<0 || n<0 || !(ms>0||n>0) || ms>MAX_DAY_MS || n>MAX_DAY_VISITS || !plausibleVisits(ms,n,24)) continue;
      cleanH[host]=[Math.round(ms),Math.round(n)];
    }
    if(!Object.keys(cleanH).length) continue;
    if(!byDate.has(e.d)) byDate.set(e.d,new Map());
    byDate.get(e.d).set(e.b,cleanH);
  }
  const dateSet=new Set(byDate.keys());
  if(reconcile && lanes.size){
    const allKeys=await run(false,s=>s.getAllKeys());
    for(const k of allKeys){
      if(typeof k==='string' && k.startsWith('sync:')) dateSet.add(k.slice(5));
    }
  }
  const dates=[...dateSet];
  if(!dates.length) return false;
  const existing=await Promise.all(dates.map(d=>run(false,s=>s.get('sync:'+d))));
  const key=await secret();
  const toWrite={}, toDelete=[];
  let changed=false;
  for(let i=0;i<dates.length;i++){
    const date=dates[i], sk='sync:'+date;
    let cur={}, cleanDirty=false;
    if(existing[i]){
      const raw=await crypto.subtle.decrypt(params(sk,existing[i].iv),key,existing[i].bytes);
      const cleaned=cleanRemoteByDev(JSON.parse(new TextDecoder().decode(raw)), myDeviceId);
      cur=cleaned.byDev;
      cleanDirty=cleaned.dirty;
    }
    const incomingDevs=byDate.get(date);
    const next=JSON.parse(JSON.stringify(cur));
    if(reconcile){
      if(!ignoreUntil || date>ignoreUntil){
        for(const [b,from] of lanes){
          if(!from || date>=from) delete next[b];
        }
      }
      if(incomingDevs){
        for(const [b,cleanH] of incomingDevs) next[b]=cleanH;
      }
    }else if(incomingDevs){
      for(const [b,cleanH] of incomingDevs){
        const dev=next[b]??={};
        for(const [host,[ms,n]] of Object.entries(cleanH)){
          const prev=dev[host]||[0,0];
          dev[host]=[Math.max(prev[0],ms),Math.max(prev[1],n)];
        }
      }
    }
    const mutated=cleanDirty || JSON.stringify(cur)!==JSON.stringify(next);
    if(mutated){
      changed=true;
      if(Object.keys(next).length){
        toWrite[sk]=next;
      }else if(existing[i]){
        toDelete.push(sk);
      }
    }
  }
  await persistCleaned(key, toWrite, toDelete);
  return changed;
}

export async function saveRemoteHourlyDays(entries, options = {}){
  // entries: [{ d: 'YYYY-MM-DD', b: deviceId, tz: offsetMin, partial: bool, h: { host: { hr: [ms, n] } } }]
  // The cloud holds only the latest days of hours, so reconciling keeps
  // hours already received. The device's daily totals, saved first, decide
  // what may stay: a site or day it cleared or removed loses its hours too.
  const { reconcile = false, lanes = new Map(), ignoreUntil = null, myDeviceId = null } = options;
  if(!reconcile && !entries?.length) return false;
  const byDate=new Map();
  for(const e of entries||[]){
    if(!e?.d||!safeHost(e?.b)||e.b===myDeviceId||!validTzOffset(e?.tz)||!isPlain(e?.h)) continue;
    const cap=hourCap(e.d);
    const cleanHosts={};
    for(const [host,hours] of Object.entries(e.h)){
      if(!safeHost(host) || !isPlain(hours)) continue;
      const cleanHours={};
      for(const [hr,pair] of Object.entries(hours)){
        if(!isHourBucket(hr) || !Array.isArray(pair) || pair.length!==2) continue;
        const [ms,n]=pair;
        if(!Number.isFinite(ms) || !Number.isFinite(n) || ms<0 || n<0 || !(ms>0||n>0) || ms>cap || n>MAX_HOUR_VISITS || !plausibleVisits(ms,n)) continue;
        cleanHours[String(Number(hr))]=[Math.round(ms),Math.round(n)];
      }
      if(Object.keys(cleanHours).length) cleanHosts[host]=cleanHours;
    }
    if(!Object.keys(cleanHosts).length) continue;
    if(!byDate.has(e.d)) byDate.set(e.d,new Map());
    byDate.get(e.d).set(e.b,{tz:e.tz,partial:e.partial===true,h:cleanHosts});
  }
  const dateSet=new Set(byDate.keys());
  if(reconcile && lanes.size){
    const allKeys=await run(false,s=>s.getAllKeys());
    for(const k of allKeys){
      if(typeof k==='string' && k.startsWith('synch:')) dateSet.add(k.slice(6));
    }
  }
  const dateList=[...dateSet];
  if(!dateList.length) return false;
  const existing=await Promise.all(dateList.map(d=>run(false,s=>s.get('synch:'+d))));
  const totals=reconcile ? await loadRemoteDays(dateList) : {};
  const key=await secret();
  const toWrite={}, toDelete=[];
  let changed=false;
  for(let i=0;i<dateList.length;i++){
    const date=dateList[i], hk='synch:'+date;
    let cur={}, cleanDirty=false;
    if(existing[i]){
      const raw=await crypto.subtle.decrypt(params(hk,existing[i].iv),key,existing[i].bytes);
      const cleaned=cleanRemoteHourlyByDev(JSON.parse(new TextDecoder().decode(raw)),date,myDeviceId);
      cur=cleaned.byDev;
      cleanDirty=cleaned.dirty;
    }
    const incomingDevs=byDate.get(date);
    const next=JSON.parse(JSON.stringify(cur));
    if(reconcile){
      if(!ignoreUntil || date>ignoreUntil){
        for(const devId of lanes.keys()){
          const old=next[devId];
          if(!old) continue;
          for(const host of Object.keys(old.h)){
            if(!totals[date]?.[devId]?.[host]) delete old.h[host];
          }
          if(!Object.keys(old.h).length) delete next[devId];
        }
      }
      if(incomingDevs){
        for(const [devId,rec] of incomingDevs){
          const old=next[devId];
          // A trimmed upload omits small sites; keep the hours already here.
          next[devId]=rec.partial && old?.tz===rec.tz ? {...rec,h:{...old.h,...rec.h}} : rec;
        }
      }
    }else if(incomingDevs){
      // A restored backup can be older than what is here: keep the larger hour.
      for(const [devId,rec] of incomingDevs){
        const old=next[devId];
        if(!old){next[devId]=rec;continue;}
        if(old.tz!==rec.tz) continue;
        for(const [host,hours] of Object.entries(rec.h)){
          const mine=old.h[host]??={};
          for(const [hr,[ms,n]] of Object.entries(hours)){
            const prev=mine[hr]||[0,0];
            mine[hr]=[Math.max(prev[0],ms),Math.max(prev[1],n)];
          }
        }
      }
    }
    const mutated=cleanDirty || JSON.stringify(cur)!==JSON.stringify(next);
    if(mutated){
      changed=true;
      if(Object.keys(next).length) toWrite[hk]=next;
      else if(existing[i]) toDelete.push(hk);
    }
  }
  await persistCleaned(key, toWrite, toDelete);
  return changed;
}

export async function scrubRemoteHost(keys,excludedFn){
  const syncKeys=keys.map(d=>'sync:'+d);
  const hourlyKeys=keys.map(d=>'synch:'+d);
  const records=await Promise.all([...syncKeys,...hourlyKeys].map(k=>run(false,s=>s.get(k))));
  if(!records.some(Boolean))return;
  const key=await secret();
  const toWrite={}, toDelete=[];
  const half=syncKeys.length;
  for(let i=0;i<half;i++){
    if(records[i]){
      const raw=await crypto.subtle.decrypt(params(syncKeys[i],records[i].iv),key,records[i].bytes);
      const cleaned=cleanRemoteByDev(JSON.parse(new TextDecoder().decode(raw)));
      const cur=cleaned.byDev;
      let dirty=cleaned.dirty;
      for(const [devId,dev] of Object.entries(cur)){
        for(const host of Object.keys(dev)){
          if(excludedFn(host)){delete dev[host];dirty=true;}
        }
        if(!Object.keys(dev).length){delete cur[devId];dirty=true;}
      }
      if(dirty){
        if(Object.keys(cur).length) toWrite[syncKeys[i]]=cur;
        else toDelete.push(syncKeys[i]);
      }
    }
    if(records[half+i]){
      const raw=await crypto.subtle.decrypt(params(hourlyKeys[i],records[half+i].iv),key,records[half+i].bytes);
      const cleaned=cleanRemoteHourlyByDev(JSON.parse(new TextDecoder().decode(raw)),keys[i]);
      const cur=cleaned.byDev;
      let dirty=cleaned.dirty;
      for(const [devId,rec] of Object.entries(cur)){
        for(const host of Object.keys(rec.h)){
          if(excludedFn(host)){delete rec.h[host];dirty=true;}
        }
        if(!Object.keys(rec.h).length){delete cur[devId];dirty=true;}
      }
      if(dirty){
        if(Object.keys(cur).length) toWrite[hourlyKeys[i]]=cur;
        else toDelete.push(hourlyKeys[i]);
      }
    }
  }
  await persistCleaned(key, toWrite, toDelete);
}

export async function saveDays(data){
  const entries=Object.entries(data||{});
  if(!entries.length)return;
  const toPut=[], toDelete=[];
  for(const [date,row] of entries){
    if(isPlain(row) && Object.keys(row).length) toPut.push([date,row]);
    else toDelete.push(date);
  }
  const key=toPut.length?await secret():null;
  const items=await Promise.all(toPut.map(async ([date,row])=>{
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const bytes=await crypto.subtle.encrypt(params(date,iv),key,new TextEncoder().encode(JSON.stringify(row)));
    return {date,iv,bytes};
  }));
  await run(true,s=>{
    for(const {date,iv,bytes} of items)s.put({iv,bytes},date);
    for(const date of toDelete)s.delete(date);
  });
}
// Later dates stay: after flying west, or with a wrong clock, records from
// "tomorrow" are real.
export async function trimDays(keep){
  const first=[...keep].sort()[0];
  const keys=await run(false,s=>s.getAllKeys());
  await run(true,s=>keys.forEach(k=>{
    if(k==='key'||isStashed(k))return;
    const date=typeof k==='string'
      ? (k.startsWith('synch:')?k.slice(6):k.startsWith('sync:')?k.slice(5):k)
      : k;
    if(!(date>=first))s.delete(k);
  }));
}

// Every date with a record, whatever today's date is.
export async function storedDates(){
  const keys=await run(false,s=>s.getAllKeys());
  return [...new Set(keys.map(k=>String(k).replace(/^synch?:/,'')).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
}
// The key is made with the first record and never removed, so a missing key
// means Chrome dropped the whole database.
export const hasStore=async()=>Boolean(await run(false,s=>s.get('key')));

// "Clear statistics" sets records aside, still encrypted, until the undo
// period ends. Nothing reads them there.
const STASH='undo:';
const isStashed=k=>typeof k==='string' && k.startsWith(STASH);
export async function stashDays(){
  const keys=(await run(false,s=>s.getAllKeys())).filter(k=>k!=='key'&&!isStashed(k));
  const records=await Promise.all(keys.map(k=>run(false,s=>s.get(k))));
  await run(true,s=>keys.forEach((k,i)=>{s.put(records[i],STASH+k);s.delete(k)}));
}
export async function dropStash(){
  const keys=(await run(false,s=>s.getAllKeys())).filter(isStashed);
  if(keys.length)await run(true,s=>keys.forEach(k=>s.delete(k)));
}
export async function restoreStash(){
  const all=await run(false,s=>s.getAllKeys()), present=new Set(all);
  const keys=all.filter(isStashed), names=keys.map(k=>k.slice(STASH.length));
  const records=await Promise.all(keys.map(k=>run(false,s=>s.get(k))));
  // Time recorded since the clear is added to what the same day already had.
  const later=await loadLocalDays(names.filter(k=>!k.includes(':')&&present.has(k)));
  await run(true,s=>keys.forEach((k,i)=>{
    if(!names[i].includes(':')||!present.has(names[i]))s.put(records[i],names[i]);
    s.delete(k);
  }));
  if(!Object.keys(later).length)return;
  const joined=addDays(await loadLocalDays(Object.keys(later)),later);
  for(const [date,hosts] of Object.entries(joined)){
    for(const hours of Object.values(hosts)){
      for(const pair of Object.values(hours))pair[0]=Math.min(pair[0],hourCap(date));
    }
  }
  await saveDays(joined);
}
