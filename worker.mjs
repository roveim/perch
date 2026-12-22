import {permissions,intervals,trackedHost,excluded,dateKey,dates,slices,nextAnchor,addSlice,isHourBucket,MAX_HOUR_VISITS,safeHost,plausibleVisits,hourCap} from './clock.mjs';
import {loadDays,loadLocalDays,loadRemoteDays,saveDays,saveRemoteDays,scrubRemoteHost,trimDays,erase} from './days.mjs';
import {pushActivitySync,pullActivitySyncState,removeActivityLane,isActivitySyncKey,summarizeLocalDays,readSyncStatus} from './sync.mjs';
import {firstDailyOpen} from './daily.mjs';
import {reportScope} from './report.mjs';
const alarm='perch-minute';
const {local,session}=chrome.storage;
const allowed=()=>chrome.permissions.contains({permissions});
let tail=Promise.resolve(), settings, anchor, trimmed, idleListening=false, alarmListening=false, devId=null, lastSyncPush=0;
const SYNC_PUSH_INTERVAL=15*60*1000;
async function getDeviceId(){
  if(devId)return devId;
  const got=(await local.get('perchDeviceId')).perchDeviceId;
  if(typeof got==='string' && got.length>=4){devId=got;return devId;}
  const bytes=crypto.getRandomValues(new Uint8Array(6));
  devId=Array.from(bytes,b=>(b%36).toString(36)).join('');
  await local.set({perchDeviceId:devId});
  return devId;
}
async function isSyncOn(){
  return Boolean((await local.get('syncEnabled')).syncEnabled);
}
// Called only inside the worker queue, so toggles and activity pushes cannot
// race a pending deletion on this Chrome profile.
async function retryActivityRemoval(){
  const state=await local.get(['syncEnabled','activityRemovalPending']);
  if(state.syncEnabled || !state.activityRemovalPending)return false;
  if(!await removeActivityLane(await getDeviceId()))return false;
  await local.set({activityRemovalPending:false});
  return true;
}
async function syncActivityPull(now){
  if(!(await isSyncOn()))return false;
  await prefs();
  const id=await getDeviceId();
  const snap=await pullActivitySyncState(id);
  if(!snap.ok)return false;
  const keepSet=new Set(dates(now));
  // After "Clear statistics", other devices' totals up to that day stay out.
  const cutoff=settings.remoteCutoff||null;
  const filtered=[];
  for(const e of snap.entries){
    if(!keepSet.has(e.d)||(cutoff&&e.d<=cutoff))continue;
    const cleanH={};
    for(const [host,pair] of Object.entries(e.h||{})){
      if(!excluded(host,settings.blocked||[]))cleanH[host]=pair;
    }
    if(Object.keys(cleanH).length)filtered.push({d:e.d,b:e.b,h:cleanH});
  }
  const changed=await saveRemoteDays(filtered,{reconcile:true,lanes:snap.lanes,ignoreUntil:cutoff,myDeviceId:id});
  if(filtered.length){
    const earliest=[...(settings.since?[settings.since]:[]),...filtered.map(e=>e.d)].sort()[0]||null;
    if(earliest && earliest!==settings.since){
      await setPrefs({since:earliest});
    }
  }
  if(changed){
    chrome.runtime.sendMessage({type:'perch-report-invalidated',action:'sync-pull'}).catch(()=>{});
  }
  return changed;
}
async function syncActivityPush(now,force=false){
  if(!(await isSyncOn()))return;
  if(!force && now-lastSyncPush<SYNC_PUSH_INTERVAL)return;
  await prefs();
  const id=await getDeviceId();
  // Excluded sites never leave the device, even if a scrub was missed.
  const localData=reportScope(await loadLocalDays(dates(now)),settings.blocked||[]);
  const res=await pushActivitySync(id,localData,now);
  if(res?.ok)lastSyncPush=now;
}
function queue(job){
  const pending=tail.then(job);
  tail=pending.catch(e=>{
    if(!/browser is shutting down/i.test(e?.message))console.warn('Perch: local statistics unavailable');
  });
  return pending;
}
async function prefs(){
  if(!settings){
    settings={enabled:false, seconds:180, blocked:[], since:null,...(await local.get('insights')).insights};
    anchor=(await session.get('perchCurrent')).perchCurrent ?? null;
  }
  return settings;
}
async function setPrefs(changes){
  settings={...settings,...changes};
  await local.set({insights:settings});
}
async function setAnchor(next){
  anchor=next;
  if(next) await session.set({perchCurrent:next});
  else await session.remove('perchCurrent');
}
async function purge(now){
  if(trimmed===dateKey(now))return;
  await trimDays(dates(now));
  trimmed=dateKey(now);
}
async function checkpoint(now,stop=false){
  if(!(await prefs()).enabled) return;
  // Jobs run in order, but a time taken before queueing can be older than the
  // anchor a later-started job already set. Never let time run backwards.
  if(anchor && now<anchor.at){
    if(!stop)return;
    now=anchor.at;
  }
  const parts=slices(anchor,now);
  if(parts.length){
    // A checkpoint must not copy synced totals into this device's ledger.
    const data=await loadLocalDays([...new Set(parts.map(p=>p.date))]);
    for(const part of parts)addSlice(data[part.date]??={},part);
    await saveDays(data);
  }
  let host=null,tab=null;
  if(!stop && chrome.idle && await allowed()){
    const [w,state]=await Promise.all([chrome.windows.getLastFocused().catch(()=>null),chrome.idle.queryState(settings.seconds).catch(()=>null)]);
    if(w?.focused && w.type==='normal' && !w.incognito && state && state!=='locked'){
      const [active]=await chrome.tabs.query({windowId:w.id,active:true}).catch(()=>[]);
      if(active && !active.incognito && !active.discarded && (state==='active' || active.audible)){
        tab=active.id;
        host=trackedHost(active.url,settings.blocked);
      }
    }
  }
  if(anchor || host)await setAnchor(nextAnchor(anchor,now,tab,host));
  await purge(now);
  if(now-lastSyncPush>=SYNC_PUSH_INTERVAL){
    await syncActivityPush(now,false).catch(()=>{});
  }
}
function tick(stop=false){
  const now=Date.now();
  queue(()=>checkpoint(now,stop));
}
function bind(){
  if(chrome.idle && !idleListening){
    chrome.idle.onStateChanged.addListener(state=>tick(state==='locked'));
    idleListening=true;
  }
  if(chrome.alarms && !alarmListening){
    chrome.alarms.onAlarm.addListener(event=>{if(event.name===alarm)tick()});
    alarmListening=true;
  }
}
async function setup(){
  await prefs();
  if(settings.enabled && !(await allowed())){
    await setPrefs({enabled:false});
    await setAnchor(null);
  }
  if(settings.enabled){
    bind();
    chrome.idle.setDetectionInterval(settings.seconds);
    if(!(await chrome.alarms.get(alarm)))await chrome.alarms.create(alarm,{periodInMinutes:1});
    await checkpoint(Date.now());
  }else{
    if(anchor)await setAnchor(null);
    if(chrome.alarms)await chrome.alarms.clear(alarm);
    if(settings.since)await purge(Date.now());
  }
}
const reportDays=async keys=>reportScope(await loadDays(keys),settings.blocked);
async function handle({action,value}){
  if(action==='sync-off'){
    await local.set({syncEnabled:false,activityRemovalPending:true});
    return {ok:true,removed:await retryActivityRemoval()};
  }
  if(action==='sync-on'){
    await local.set({syncEnabled:true,activityRemovalPending:false});
    return {ok:true};
  }
  if(action==='sync-status'){
    if(!(await isSyncOn()))return {ok:true,enabled:false};
    const info=await readSyncStatus(await getDeviceId(),Date.now());
    if(!info)return {ok:false,enabled:true};
    return {ok:true,enabled:true,...info};
  }
  await prefs();
  const now=Date.now(),keys=dates(now);
  if(action==='daily'){
    if(!await firstDailyOpen(local,now,value))return null;
    if(!settings.enabled || !settings.since || !(await allowed()))return null;
    const complete=keys.slice(-32,-1).filter(k=>k>=settings.since);
    if(!complete.length)return null;
    await checkpoint(now);
    return {settings,now,data:await reportDays(complete)};
  }
  if(action==='start'){
    if(!await allowed())throw Error('permission');
    await setPrefs({enabled:true,since:settings.since||dateKey(now)});
    await setup();
  }else if(action==='pause'){
    try {await checkpoint(now,true)} finally {
      await setPrefs({enabled:false});
      await setAnchor(null);
      await setup();
    }
  }else if(action==='idle' && intervals.includes(value)){
    await checkpoint(now,true);
    await setPrefs({seconds:value});
    await setup();
  }else if(action==='block'||action==='allow'){
    const host=trackedHost('https://'+value+'/');
    if(!host || host!==value)throw Error('host');
    await checkpoint(now,true);
    const blocked=new Set(settings.blocked);
    if(action==='block')blocked.add(host);else blocked.delete(host);
    await setPrefs({blocked:[...blocked]});
    if(action==='block'){
      const data=await loadLocalDays(keys);
      const dirtyDates={};
      for(const [date,row] of Object.entries(data)){
        let hit=false;
        for(const name of Object.keys(row))if(excluded(name,[host])){delete row[name];hit=true;}
        if(hit)dirtyDates[date]=row;
      }
      if(Object.keys(dirtyDates).length)await saveDays(dirtyDates);
      await scrubRemoteHost(keys,name=>excluded(name,[host]));
    }
    await setup();
    if(action==='block' && await isSyncOn())await syncActivityPush(now,true).catch(()=>{});
  }else if(action==='clear'){
    await setAnchor(null);
    await erase();
    await setPrefs({since:settings.enabled?dateKey(now):null,remoteCutoff:dateKey(now)});
    await setup();
    if(await isSyncOn())await syncActivityPush(now,true).catch(()=>{});
  }else if(action==='export'){
    await checkpoint(now);
    if(settings.since)await purge(now);
    const localData=settings.since?reportScope(await loadLocalDays(keys),settings.blocked):{};
    const rawRemote=settings.since?await loadRemoteDays(keys):{};
    const remoteDays={};
    for(const [date,byDev] of Object.entries(rawRemote)){
      const cleanDevs={};
      for(const [devId,hosts] of Object.entries(byDev)){
        const cleanHosts={};
        for(const [host,pair] of Object.entries(hosts)){
          if(!excluded(host,settings.blocked||[]))cleanHosts[host]=pair;
        }
        if(Object.keys(cleanHosts).length)cleanDevs[devId]=cleanHosts;
      }
      if(Object.keys(cleanDevs).length)remoteDays[date]=cleanDevs;
    }
    return {settings,days:localData,remoteDays,deviceId:await getDeviceId(),now};
  }else if(action==='restore'){
    const incoming=value?.activity;
    if(!incoming||typeof incoming!=='object'||!incoming.days||typeof incoming.days!=='object')throw Error('backup');
    await checkpoint(now,true);
    const keepSet=new Set(keys);
    const blockedNext=new Set([...(settings.blocked||[]),...((incoming.settings?.blocked)||[])]);
    const blockedList=[...blockedNext];
    const validIncomingKeys=Object.keys(incoming.days).filter(d=>keepSet.has(d));
    // Sites the backup excludes are removed from what this device already has.
    const added=blockedList.filter(h=>!(settings.blocked||[]).includes(h));
    if(added.length){
      const all=await loadLocalDays(keys);
      const dirty={};
      for(const [date,row] of Object.entries(all)){
        let hit=false;
        for(const name of Object.keys(row))if(excluded(name,added)){delete row[name];hit=true;}
        if(hit)dirty[date]=row;
      }
      if(Object.keys(dirty).length)await saveDays(dirty);
      await scrubRemoteHost(keys,name=>excluded(name,added));
    }
    // A backup made on another device holds that device's hours. Keep them as
    // that device's totals so sync cannot count them twice.
    const id=await getDeviceId();
    const foreign=typeof incoming.deviceId==='string' && incoming.deviceId!==id ? incoming.deviceId : null;
    const existing=!foreign && validIncomingKeys.length?await loadLocalDays(validIncomingKeys):{};
    const merged={};
    for(const date of validIncomingKeys){
      const target=foreign?{}:{...(existing[date]||{})};
      for(const [host,hours] of Object.entries(incoming.days[date]||{})){
        if(!safeHost(host)||excluded(host,blockedList))continue;
        const dstHours={...(target[host]||{})};
        for(const [hour,[ms,n]] of Object.entries(hours||{})){
          if(!isHourBucket(hour)||ms>hourCap(date)||n>MAX_HOUR_VISITS||!plausibleVisits(ms,n))continue;
          const prev=dstHours[hour]||[0,0];
          dstHours[hour]=[Math.max(prev[0],ms),Math.max(prev[1],n)];
        }
        if(Object.keys(dstHours).length)target[host]=dstHours;
      }
      if(Object.keys(target).length)merged[date]=target;
    }
    const remoteDates=[];
    if(foreign){
      const entries=summarizeLocalDays(merged,foreign);
      if(entries.length)await saveRemoteDays(entries,{reconcile:false,myDeviceId:id});
      remoteDates.push(...entries.map(e=>e.d));
    }else if(Object.keys(merged).length)await saveDays(merged);
    if(incoming.remoteDays && typeof incoming.remoteDays==='object'){
      const remoteEntries=[];
      for(const [date,byDev] of Object.entries(incoming.remoteDays)){
        if(!keepSet.has(date)||!byDev||typeof byDev!=='object')continue;
        for(const [rDevId,hosts] of Object.entries(byDev)){
          if(!rDevId||rDevId===id||!hosts||typeof hosts!=='object')continue;
          const cleanH={};
          for(const [host,pair] of Object.entries(hosts)){
            if(!excluded(host,blockedList)&&Array.isArray(pair)&&pair.length===2)cleanH[host]=pair;
          }
          if(Object.keys(cleanH).length){
            remoteEntries.push({d:date,b:rDevId,h:cleanH});
            remoteDates.push(date);
          }
        }
      }
      if(remoteEntries.length){
        await saveRemoteDays(remoteEntries,{reconcile:false,myDeviceId:id});
      }
    }
    const allDates=[...(settings.since?[settings.since]:[]),...(incoming.settings?.since?[incoming.settings.since]:[]),...(foreign?[]:Object.keys(merged)),...remoteDates].sort();
    const nextSeconds=intervals.includes(incoming.settings?.seconds)?incoming.settings.seconds:settings.seconds;
    await setPrefs({
      seconds:nextSeconds,
      blocked:blockedList,
      since:allDates[0]||settings.since||null
    });
    await setup();
    if(await isSyncOn())await syncActivityPush(now,true).catch(()=>{});
  }else if(action==='sync-now'){
    await checkpoint(now);
    await syncActivityPull(now);
    await syncActivityPush(now,true);
  }else if(action==='read'||action==='today'){
    await checkpoint(now);
  }else throw Error('action');
  if(['clear','block','pause','start','restore'].includes(action)){
    // Send no hostnames or totals. There may be no open report.
    chrome.runtime.sendMessage({type:'perch-report-invalidated',action}).catch(()=>{});
  }
  if(settings.since)await purge(now);
  const data=settings.since?await reportDays(action==='today'?[dateKey(now)]:keys):{};
  return {settings,data,now};
}
bind();
chrome.runtime.onMessage.addListener((msg,sender,send)=>{
  if(msg?.type!=='perch-stats'||sender.id!==chrome.runtime.id||sender.tab?.incognito)return;
  queue(()=>handle(msg)).then(send,e=>{
    console.error('Perch stats action failed:',msg?.action,e);
    send({error:true,detail:String(e?.message||e||'')});
  });
  return true;
});
chrome.runtime.onInstalled.addListener(()=>queue(setup));
chrome.runtime.onStartup.addListener(()=>queue(async()=>{await retryActivityRemoval(); await setup();}));
chrome.permissions.onAdded.addListener(()=>queue(setup));
chrome.permissions.onRemoved.addListener(({permissions:lost=[]})=>{
  if(lost.includes('idle'))idleListening=false;
  if(lost.includes('alarms'))alarmListening=false;
  queue(setup);
});
chrome.tabs.onActivated.addListener(()=>tick());
chrome.tabs.onUpdated.addListener((id,change)=>{
  if('url' in change || 'audible' in change || change.status==='complete' || change.discarded)tick();
});
chrome.tabs.onRemoved.addListener(()=>tick());
chrome.tabs.onReplaced.addListener(()=>tick());
chrome.windows.onFocusChanged.addListener(id=>tick(id===chrome.windows.WINDOW_ID_NONE));
chrome.storage?.onChanged?.addListener((changes,areaName)=>{
  if(areaName!=='sync')return;
  if(Object.keys(changes).some(isActivitySyncKey)){
    queue(()=>syncActivityPull(Date.now()));
  }
});
queue(async()=>{
  await retryActivityRemoval();
  await setup();
  if(await isSyncOn()){
    await syncActivityPush(Date.now(),true).catch(()=>{});
    await syncActivityPull(Date.now()).catch(()=>{});
  }
});
