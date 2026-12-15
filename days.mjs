// Local encryption limits exposure in raw database files. The key is held by
// this same browser profile, so no protection against access to a live profile.
const store='days';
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
export async function loadLocalDays(keys){
  const records=await Promise.all(keys.map(date=>run(false,s=>s.get(date))));
  const data={};
  if(records.some(Boolean)){
    const key=await secret();
    await Promise.all(records.map(async(rec,i)=>{
      if(!rec) return;
      const raw=await crypto.subtle.decrypt(params(keys[i],rec.iv),key,rec.bytes);
      data[keys[i]]=JSON.parse(new TextDecoder().decode(raw));
    }));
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
    await Promise.all(keys.map(async(date,i)=>{
      const localRec=records[i];
      const remoteRec=records[half+i];
      let row=null;
      if(localRec){
        const raw=await crypto.subtle.decrypt(params(date,localRec.iv),key,localRec.bytes);
        row=JSON.parse(new TextDecoder().decode(raw));
      }
      if(remoteRec){
        const raw=await crypto.subtle.decrypt(params('sync:'+date,remoteRec.iv),key,remoteRec.bytes);
        const byDev=JSON.parse(new TextDecoder().decode(raw));
        row??={};
        for(const hosts of Object.values(byDev||{})){
          for(const [host,[ms,n]] of Object.entries(hosts||{})){
            if(!(ms>0||n>0))continue;
            const hours=row[host]??={};
            const cur=hours['0']??=[0,0];
            cur[0]+=ms;
            cur[1]+=n;
          }
        }
      }
      if(row && Object.keys(row).length)data[date]=row;
    }));
  }
  return data;
}
export async function saveRemoteDays(entries){
  // entries: [{ d: 'YYYY-MM-DD', b: deviceId, h: { host: [ms, n] } }]
  if(!entries?.length)return false;
  const byDate=new Map();
  for(const e of entries){
    if(!e?.d||!e?.b||!e?.h)continue;
    if(!byDate.has(e.d))byDate.set(e.d,[]);
    byDate.get(e.d).push(e);
  }
  const dates=[...byDate.keys()];
  const existing=await Promise.all(dates.map(d=>run(false,s=>s.get('sync:'+d))));
  const key=await secret();
  const toWrite=[];
  let changed=false;
  for(let i=0;i<dates.length;i++){
    const date=dates[i];
    let cur={};
    if(existing[i]){
      const raw=await crypto.subtle.decrypt(params('sync:'+date,existing[i].iv),key,existing[i].bytes);
      cur=JSON.parse(new TextDecoder().decode(raw));
    }
    let dirty=false;
    for(const {b,h} of byDate.get(date)){
      const dev=cur[b]??={};
      for(const [host,[ms,n]] of Object.entries(h)){
        if(!(ms>0||n>0))continue;
        const prev=dev[host]||[0,0];
        const nextMs=Math.max(prev[0],ms);
        const nextN=Math.max(prev[1],n);
        if(nextMs!==prev[0]||nextN!==prev[1]){
          dev[host]=[nextMs,nextN];
          dirty=true;
        }
      }
    }
    if(dirty){
      changed=true;
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const bytes=await crypto.subtle.encrypt(params('sync:'+date,iv),key,new TextEncoder().encode(JSON.stringify(cur)));
      toWrite.push({k:'sync:'+date,iv,bytes});
    }
  }
  if(toWrite.length){
    await run(true,s=>{for(const {k,iv,bytes} of toWrite)s.put({iv,bytes},k)});
  }
  return changed;
}
export async function scrubRemoteHost(keys,excludedFn){
  const syncKeys=keys.map(d=>'sync:'+d);
  const records=await Promise.all(syncKeys.map(k=>run(false,s=>s.get(k))));
  if(!records.some(Boolean))return;
  const key=await secret();
  const toWrite=[];
  for(let i=0;i<syncKeys.length;i++){
    if(!records[i])continue;
    const raw=await crypto.subtle.decrypt(params(syncKeys[i],records[i].iv),key,records[i].bytes);
    const cur=JSON.parse(new TextDecoder().decode(raw));
    let dirty=false;
    for(const dev of Object.values(cur)){
      for(const host of Object.keys(dev)){
        if(excludedFn(host)){delete dev[host];dirty=true;}
      }
    }
    if(dirty){
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const bytes=await crypto.subtle.encrypt(params(syncKeys[i],iv),key,new TextEncoder().encode(JSON.stringify(cur)));
      toWrite.push({k:syncKeys[i],iv,bytes});
    }
  }
  if(toWrite.length){
    await run(true,s=>{for(const {k,iv,bytes} of toWrite)s.put({iv,bytes},k)});
  }
}
export async function saveDays(data){
  const key=await secret();
  const items=await Promise.all(Object.entries(data).map(async ([date,row])=>{
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const bytes=await crypto.subtle.encrypt(params(date,iv),key,new TextEncoder().encode(JSON.stringify(row)));
    return {date,iv,bytes};
  }));
  await run(true,s=>{for(const {date,iv,bytes} of items)s.put({iv,bytes},date)});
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
