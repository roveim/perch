import { isHourBucket, SYNC_BUCKET, MAX_HOUR_VISITS, MAX_DAY_MS, MAX_DAY_VISITS, safeHost, plausibleVisits, hourCap } from './clock.mjs';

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

export async function loadRemoteDays(keys){
  const syncKeys=keys.map(d=>'sync:'+d);
  const records=await Promise.all(syncKeys.map(k=>run(false,s=>s.get(k))));
  const data={};
  if(records.some(Boolean)){
    const key=await secret();
    const updates={}, deletes=[];
    await Promise.all(records.map(async(rec,i)=>{
      if(!rec) return;
      const date=keys[i], sk='sync:'+date;
      const raw=await crypto.subtle.decrypt(params(sk,rec.iv),key,rec.bytes);
      const {byDev,dirty}=cleanRemoteByDev(JSON.parse(new TextDecoder().decode(raw)));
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

export async function loadDays(keys){
  const allKeys=[...keys,...keys.map(d=>'sync:'+d)];
  const records=await Promise.all(allKeys.map(k=>run(false,s=>s.get(k))));
  const data={};
  if(records.some(Boolean)){
    const key=await secret();
    const half=keys.length;
    const updates={}, deletes=[];
    await Promise.all(keys.map(async(date,i)=>{
      const localRec=records[i];
      const remoteRec=records[half+i];
      let row=null;
      if(localRec){
        const raw=await crypto.subtle.decrypt(params(date,localRec.iv),key,localRec.bytes);
        const cleaned=cleanLocalRow(JSON.parse(new TextDecoder().decode(raw)),date);
        if(Object.keys(cleaned.row).length){
          row=cleaned.row;
          if(cleaned.dirty) updates[date]=cleaned.row;
        }else if(cleaned.dirty){
          deletes.push(date);
        }
      }
      if(remoteRec){
        const sk='sync:'+date;
        const raw=await crypto.subtle.decrypt(params(sk,remoteRec.iv),key,remoteRec.bytes);
        const cleaned=cleanRemoteByDev(JSON.parse(new TextDecoder().decode(raw)));
        if(cleaned.dirty){
          if(Object.keys(cleaned.byDev).length) updates[sk]=cleaned.byDev;
          else deletes.push(sk);
        }
        if(Object.keys(cleaned.byDev).length){
          row??={};
          for(const hosts of Object.values(cleaned.byDev)){
            for(const [host,[ms,n]] of Object.entries(hosts)){
              if(!(ms>0||n>0))continue;
              const hours=row[host]??={};
              const cur=hours[SYNC_BUCKET]??=[0,0];
              cur[0]+=ms;
              cur[1]+=n;
            }
          }
        }
      }
      if(row && Object.keys(row).length)data[date]=row;
    }));
    await persistCleaned(key, updates, deletes);
  }
  return data;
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

export async function scrubRemoteHost(keys,excludedFn){
  const syncKeys=keys.map(d=>'sync:'+d);
  const records=await Promise.all(syncKeys.map(k=>run(false,s=>s.get(k))));
  if(!records.some(Boolean))return;
  const key=await secret();
  const toWrite={}, toDelete=[];
  for(let i=0;i<syncKeys.length;i++){
    if(!records[i])continue;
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
export async function trimDays(keep){
  const keepSet=new Set(keep);
  const keys=await run(false,s=>s.getAllKeys());
  await run(true,s=>keys.forEach(k=>{
    if(k==='key')return;
    const date=typeof k==='string'&&k.startsWith('sync:')?k.slice(5):k;
    if(!keepSet.has(date))s.delete(k);
  }));
}
export const erase=()=>run(true,s=>s.clear());
