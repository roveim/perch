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
export async function loadDays(keys){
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
  const keys=await run(false,s=>s.getAllKeys());
  await run(true,s=>keys.forEach(k=>{if(k!=='key'&&!keep.includes(k))s.delete(k)}));
}
export const erase=()=>run(true,s=>s.clear());
