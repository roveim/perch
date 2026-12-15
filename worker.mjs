import {permissions,intervals,trackedHost,excluded,dateKey,dates,slices,nextAnchor,addSlice} from './clock.mjs';
import {loadDays,saveDays,trimDays,erase} from './days.mjs';
const alarm='perch-minute';
const {local,session}=chrome.storage;
const allowed=()=>chrome.permissions.contains({permissions});
let tail=Promise.resolve(), settings, anchor, trimmed, idleListening=false, alarmListening=false;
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
  const parts=slices(anchor,now);
  if(parts.length){
    const data=await loadDays([...new Set(parts.map(p=>p.date))]);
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
async function handle({action,value}){
  await prefs();
  const now=Date.now(),keys=dates(now);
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
      const data=await loadDays(keys);
      for(const row of Object.values(data))for(const name of Object.keys(row))if(excluded(name,[host]))delete row[name];
      await saveDays(data);
    }
    await setup();
  }else if(action==='clear'){
    await setAnchor(null);
    await erase();
    await setPrefs({since:settings.enabled?dateKey(now):null});
    await setup();
  }else if(action==='read'||action==='today'){
    await checkpoint(now);
  }else throw Error('action');
  if(['clear','block','pause','start'].includes(action)){
    // Send no hostnames or totals. There may be no open report.
    chrome.runtime.sendMessage({type:'perch-report-invalidated',action}).catch(()=>{});
  }
  if(settings.since)await purge(now);
  const data=settings.since?await loadDays(action==='today'?[dateKey(now)]:keys):{};
  return {settings,data,now};
}
bind();
chrome.runtime.onMessage.addListener((msg,sender,send)=>{
  if(msg?.type!=='perch-stats'||sender.id!==chrome.runtime.id||sender.tab?.incognito)return;
  queue(()=>handle(msg)).then(send,()=>send({error:true}));
  return true;
});
chrome.runtime.onInstalled.addListener(()=>queue(setup));
chrome.runtime.onStartup.addListener(()=>queue(setup));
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
queue(setup);
