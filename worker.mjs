import {permissions,intervals,trackedHost,excluded,dateKey,dates,slices,nextAnchor,addSlice,isHourBucket,MAX_HOUR_VISITS,safeHost,plausibleVisits,hourCap,zoneOffsets,offsetOn} from './clock.mjs';
import {loadDays,loadDaysByDevice,mergeDays,loadLocalDays,loadRemoteDays,loadRemoteHourlyDays,saveDays,saveRemoteDays,saveRemoteHourlyDays,scrubRemoteHost,trimDays,storedDates,hasStore,stashDays,dropStash,restoreStash} from './days.mjs';
import {pushActivitySync,pullActivitySyncState,removeActivityLane,isActivitySyncKey,summarizeLocalDays,readSyncStatus} from './sync.mjs';
import {firstDailyOpen,weekStart} from './daily.mjs';
import {forgetEdits} from './settings-sync.mjs';
import {reportScope} from './report.mjs';
const alarm='perch-minute';
const {local,session}=chrome.storage;
const allowed=()=>chrome.permissions.contains({permissions});
let tail=Promise.resolve(), settings, anchor, trimmed, idleListening=false, alarmListening=false, devId=null;
const SYNC_PUSH_INTERVAL=15*60*1000;
const undoAlarm='perch-undo', UNDO_MS=5*60*1000;
let cleared; // what "Clear statistics" set aside: {until,since,remoteCutoff,blocked}
async function getDeviceId(){
  if(devId)return devId;
  const got=(await local.get('perchDeviceId')).perchDeviceId;
  if(typeof got==='string' && got.length>=4){devId=got;return devId;}
  return newDeviceId();
}
async function newDeviceId(also={}){
  const bytes=crypto.getRandomValues(new Uint8Array(12));
  devId=Array.from(bytes,b=>(b%36).toString(36)).join('');
  await local.set({perchDeviceId:devId,...also});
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
// Copying a browser profile to another computer copies its ID too. The one that
// notices takes a new ID. Both hold the same records up to the last upload
// before the copy, so those days stay with the old ID and are not sent again.
async function splitDevice(written){
  const old=await getDeviceId(), {perchSplits=[]}=await local.get('perchSplits');
  await newDeviceId({perchSplits:[...perchSplits,{id:old,until:dateKey(written.t)}].slice(-5),statsWritten:null});
  await forgetEdits(written.t);
}
// Chrome can drop the whole database when the disk is nearly full. Going on
// under the same ID would tell the other devices that these days are gone. As
// a new device, this one reads its own earlier totals back from the cloud.
async function checkStore(){
  const {statsStored}=await local.get('statsStored'), there=await hasStore();
  if(there===Boolean(statsStored))return;
  if(!there){
    const old=await getDeviceId();
    const {perch_sync_meta:meta}=await chrome.storage.sync.get('perch_sync_meta').catch(()=>({}));
    await newDeviceId({perchSplits:[],statsWritten:null,statsStored:false});
    await forgetEdits(meta?.s?.[old]||0);
    await session.remove(['statsPushedAt','statsPulled']);
  }else await local.set({statsStored:true});
}
// A clock that is suddenly far ahead must not make everything look expired.
// Believe a jump of over a month once it has lasted three days.
async function clockSettled(now){
  const {perchClock:c}=await local.get('perchClock'), day=86400000;
  if(c && now>c.at+30*day && !(c.odd<=now-3*day)){
    if(!(c.odd<=now))await local.set({perchClock:{at:c.at,odd:now}});
    return false;
  }
  if(!c || c.odd || now>c.at+day/4)await local.set({perchClock:{at:Math.max(now,c?.at||0)}});
  return true;
}
// Hours only make sense in the zone they were recorded in. Remember each day's,
// so a trip does not relabel earlier days. null: the zone changed that day.
async function dayZones(now){
  const {perchZones={}}=await local.get('perchZones');
  const today=dateKey(now), offset=offsetOn(today);
  const next=!(today in perchZones)?offset:perchZones[today]===offset?offset:null;
  if(next!==perchZones[today]){
    perchZones[today]=next;
    await local.set({perchZones:Object.fromEntries(Object.entries(perchZones).sort().slice(-10))});
  }
  return date=>date in perchZones?perchZones[date]:offsetOn(date);
}
async function syncActivityPull(now){
  if(!(await isSyncOn()))return false;
  await prefs();
  const id=await getDeviceId();
  const snap=await pullActivitySyncState(id);
  if(!snap.ok)return false;
  const first=dates(now)[0];
  // After "Clear statistics", other devices' totals up to that day stay out.
  const cutoff=settings.remoteCutoff||null;
  const {perchSplits=[]}=await local.get('perchSplits');
  const skip=e=>e.d<first||(cutoff&&e.d<=cutoff)||perchSplits.some(s=>s.id===e.b&&e.d<=s.until);
  const filtered=[];
  for(const e of snap.entries){
    if(skip(e))continue;
    const cleanH={};
    for(const [host,pair] of Object.entries(e.h||{})){
      if(!excluded(host,settings.blocked||[]))cleanH[host]=pair;
    }
    if(Object.keys(cleanH).length)filtered.push({d:e.d,b:e.b,h:cleanH});
  }
  const changedDaily=await saveRemoteDays(filtered,{reconcile:true,lanes:snap.lanes,ignoreUntil:cutoff,myDeviceId:id});
  const hourlyFiltered=[];
  for(const e of snap.hourlyEntries||[]){
    if(skip(e))continue;
    const cleanH={};
    for(const [host,hours] of Object.entries(e.h||{})){
      if(!excluded(host,settings.blocked||[]))cleanH[host]=hours;
    }
    if(Object.keys(cleanH).length)hourlyFiltered.push({d:e.d,b:e.b,tz:e.tz,partial:e.partial,h:cleanH});
  }
  const hourlyReconcile=new Set([...(snap.lanes?.keys()||[]),...(snap.hourlyLanes?.keys()||[])]);
  const changedHourly=await saveRemoteHourlyDays(hourlyFiltered,{reconcile:true,lanes:hourlyReconcile,ignoreUntil:cutoff,myDeviceId:id});
  const changed=changedDaily||changedHourly;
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
  // Kept for the browser session: Chrome restarts this worker very often.
  const {statsPushedAt=0}=await session.get('statsPushedAt');
  if(!force && now>=statsPushedAt && now-statsPushedAt<SYNC_PUSH_INTERVAL)return;
  await prefs();
  // Other devices drop their copies once ours goes, so wait out the undo.
  if(cleared)return;
  await session.set({statsPushedAt:now});
  const zone=await dayZones(now);
  for(let tries=0;tries<2;tries++){
    const {perchSplits=[],statsWritten=null}=await local.get(['perchSplits','statsWritten']);
    const shared=perchSplits.map(s=>s.until).sort().at(-1)||'';
    // Excluded sites never leave the device, even if a scrub was missed.
    const localData=reportScope(await loadLocalDays((await storedDates()).filter(d=>d>shared)),settings.blocked||[]);
    const res=await pushActivitySync(await getDeviceId(),localData,now,{zone,written:statsWritten,tidy:await clockSettled(now),
      remember:w=>local.set({statsWritten:w})});
    if(res.reason!=='copied')return;
    await splitDevice(statsWritten);
  }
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
    const saved=await local.get(['insights','clearedStats']);
    cleared=saved.clearedStats??null;
    settings={enabled:false, seconds:180, blocked:[], since:null,...saved.insights};
    anchor=(await session.get('perchCurrent')).perchCurrent ?? null;
    await checkStore();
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
  if(trimmed===dateKey(now)||!await clockSettled(now))return;
  await trimDays(dates(now));
  trimmed=dateKey(now);
}
async function endUndo(){
  cleared=null;
  await local.remove('clearedStats');
  if(chrome.alarms)await chrome.alarms.clear(undoAlarm);
}
// Deletes cleared statistics for good once they can no longer be restored.
async function finishClear(now,force=false){
  await prefs();
  if(!cleared)return;
  const left=cleared.until-now;
  if(!force && left>0 && left<=UNDO_MS)return;
  await dropStash();
  await endUndo();
  await syncActivityPush(now,true).catch(()=>{});
}
async function undoClear(){
  const {since,remoteCutoff,blocked}=cleared;
  await restoreStash();
  await setPrefs({since:[since,settings.since].filter(Boolean).sort()[0]||null,remoteCutoff});
  await scrubSites(settings.blocked.filter(h=>!blocked.includes(h)));
  await endUndo();
}
async function scrubSites(hosts){
  if(!hosts.length)return;
  const keys=await storedDates(), dirty={};
  for(const [date,row] of Object.entries(await loadLocalDays(keys))){
    let hit=false;
    for(const name of Object.keys(row))if(excluded(name,hosts)){delete row[name];hit=true;}
    if(hit)dirty[date]=row;
  }
  if(Object.keys(dirty).length)await saveDays(dirty);
  await scrubRemoteHost(keys,name=>excluded(name,hosts));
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
  await syncActivityPush(now).catch(()=>{});
}
function tick(stop=false){
  const now=Date.now();
  queue(async()=>{await finishClear(now);await checkpoint(now,stop)});
}
function bind(){
  if(chrome.idle && !idleListening){
    chrome.idle.onStateChanged.addListener(state=>tick(state==='locked'));
    idleListening=true;
  }
  if(chrome.alarms && !alarmListening){
    chrome.alarms.onAlarm.addListener(event=>{if(event.name===alarm||event.name===undoAlarm)tick()});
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
const reportDays=async(keys,now=Date.now())=>reportScope(await loadDays(keys,now),settings.blocked);
async function handle({action,value}){
  if(action==='sync-off'){
    await local.set({syncEnabled:false,activityRemovalPending:true});
    return {ok:true,removed:await retryActivityRemoval()};
  }
  if(action==='sync-on'){
    await getDeviceId();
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
  await finishClear(now);
  if(action==='daily'){
    const {perchDailyDate:lastOpen}=await local.get('perchDailyDate');
    if(!await firstDailyOpen(local,now,value))return null;
    if(!settings.enabled || !settings.since || !(await allowed()))return null;
    const complete=keys.slice(-32,-1).filter(k=>k>=settings.since);
    if(!complete.length)return null;
    await checkpoint(now);
    return {settings,now,weekly:!lastOpen||lastOpen<weekStart(now),data:await reportDays(complete,now)};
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
    if(action==='block')await scrubSites([host]);
    await setup();
    if(action==='block' && await isSyncOn())await syncActivityPush(now,true).catch(()=>{});
  }else if(action==='clear'){
    await checkpoint(now,true);
    await setAnchor(null);
    // Clearing again within the undo period keeps the earlier records undoable.
    if(cleared)await undoClear();
    cleared={until:now+UNDO_MS,since:settings.since,remoteCutoff:settings.remoteCutoff??null,blocked:settings.blocked};
    // Written first: if Chrome quits here, the next start still finishes it.
    await local.set({clearedStats:cleared});
    await stashDays();
    await setPrefs({since:settings.enabled?dateKey(now):null,remoteCutoff:dateKey(now)});
    if(chrome.alarms)await chrome.alarms.create(undoAlarm,{when:cleared.until});
    await setup();
  }else if(action==='undo'){
    // Too late is not an error: the reply simply no longer offers it.
    if(cleared){
      await checkpoint(now,true);
      await undoClear();
      await setup();
      await syncActivityPush(now,true).catch(()=>{});
      await syncActivityPull(now).catch(()=>{});
    }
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
    const remoteHours={};
    for(const [date,byDev] of Object.entries(settings.since?await loadRemoteHourlyDays(keys):{})){
      for(const [devId,{tz,h}] of Object.entries(byDev)){
        const hosts=Object.fromEntries(Object.entries(h).filter(([host])=>!excluded(host,settings.blocked||[])));
        if(Object.keys(hosts).length)(remoteHours[date]??={})[devId]={tz,h:hosts};
      }
    }
    return {settings,days:localData,remoteDays,remoteHours,deviceId:await getDeviceId(),
      timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,now};
  }else if(action==='restore'){
    const incoming=value?.activity;
    if(!incoming||typeof incoming!=='object'||!incoming.days||typeof incoming.days!=='object')throw Error('backup');
    await finishClear(now,true); // a backup replaces the undo
    await checkpoint(now,true);
    const keepSet=new Set(keys);
    const blockedNext=new Set([...(settings.blocked||[]),...((incoming.settings?.blocked)||[])]);
    const blockedList=[...blockedNext];
    const validIncomingKeys=Object.keys(incoming.days).filter(d=>keepSet.has(d));
    // Sites the backup excludes are removed from what this device already has.
    const added=blockedList.filter(h=>!(settings.blocked||[]).includes(h));
    await scrubSites(added);
    // A backup made on another device holds that device's hours. Keep them as
    // that device's so sync cannot count them twice.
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
      const offset=zoneOffsets(incoming.timeZone);
      await saveRemoteHourlyDays(Object.entries(merged).map(([d,h])=>({d,b:foreign,tz:offset(d),partial:false,h})),{myDeviceId:id});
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
    const hourEntries=[];
    for(const [date,byDev] of Object.entries(incoming.remoteHours||{})){
      if(!keepSet.has(date))continue;
      for(const [devId,rec] of Object.entries(byDev||{})){
        const h=Object.fromEntries(Object.entries(rec?.h||{}).filter(([host])=>!excluded(host,blockedList)));
        hourEntries.push({d:date,b:devId,tz:rec?.tz,partial:false,h});
      }
    }
    await saveRemoteHourlyDays(hourEntries,{myDeviceId:id});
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
    // 'open': a new tab. Reading is cheap; uploading keeps its interval.
    await syncActivityPull(now);
    await syncActivityPush(now,value!=='open');
  }else if(action==='read'||action==='today'){
    await checkpoint(now);
  }else throw Error('action');
  if(['clear','undo','block','pause','start','restore'].includes(action)){
    // Send no hostnames or totals. There may be no open report.
    chrome.runtime.sendMessage({type:'perch-report-invalidated',action}).catch(()=>{});
  }
  if(settings.since)await purge(now);
  const undo=cleared?{undoUntil:cleared.until}:{};
  if(action==='read' && value==='devices' && settings.since){
    // Only the full report asks for this. `devices` is absent when every
    // record comes from this device.
    const split=await loadDaysByDevice(keys,now);
    const mine=reportScope(split.local,settings.blocked), others=reportScope(split.others,settings.blocked);
    const any=Object.values(others).some(hosts=>Object.keys(hosts).length);
    return {settings,data:mergeDays(mine,others),now,...undo,...(any?{devices:{local:mine,others}}:{})};
  }
  const data=settings.since?await reportDays(action==='today'?[dateKey(now)]:keys,now):{};
  return {settings,data,now,...undo};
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
  await finishClear(Date.now());
  await setup();
  // Later changes wake the worker, so one read per browser session is enough.
  if(await isSyncOn() && !(await session.get('statsPulled')).statsPulled){
    await syncActivityPush(Date.now()).catch(()=>{});
    await syncActivityPull(Date.now()).then(()=>session.set({statsPulled:true})).catch(()=>{});
  }
});
