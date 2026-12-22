import {isHourBucket,permissions,summarize} from './clock.mjs';
import {csvFor,windowFor,fixedReportDay,reportSelection} from './report.mjs';
import {mount} from './insights.mjs';
import {faviconURL,readSites,reportHostResolver,siteKeys} from './site-model.mjs';
import {confirmAction} from './confirm-dialog.mjs';

const $=id=>document.getElementById(id);
const t=(k,...args)=>chrome.i18n.getMessage(k,args.map(String))||k;
const lang=t('languageTag');
document.documentElement.lang=lang;
document.title=t('pc_panel_title');
for(const e of document.querySelectorAll('[data-t]'))e.textContent=t(e.dataset.t);
for(const e of document.querySelectorAll('[data-label]'))e.setAttribute('aria-label',t(e.dataset.label));
$('dismiss').setAttribute('aria-label',t('close'));
$('version').textContent='Perch v'+chrome.runtime.getManifest().version;
const num=new Intl.NumberFormat(lang);
const date=new Intl.DateTimeFormat(lang,{day:'numeric',month:'numeric'});
const short=k=>date.format(new Date(k+'T12:00:00'));
const span=keys=>keys.length===1?short(keys[0]):short(keys[0])+' – '+short(keys.at(-1));
const colors=['#5584df','#38a68d','#e5a04c','#9981d3','#db7685','#97a2b4'];
const el=(tag,cls='',txt='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=txt;return n};
function button(label,action,cls=''){
  const b=el('button',cls,label);
  b.type='button';b.onclick=action;return b;
}
const SVG_NS='http://www.w3.org/2000/svg';
const SEG_ICONS={
  cats:'<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
  sites:'<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/>',
  n:'<path d="M5 18v-5M12 18V6M19 18v-8"/>',
  ms:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
};
function segIcon(key){
  if(!SEG_ICONS[key])return null;
  const s=document.createElementNS(SVG_NS,'svg');
  s.setAttribute('class','seg-ico');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');
  s.innerHTML=SEG_ICONS[key];
  return s;
}
function options(id,items,selected,action){
  $(id).replaceChildren(...items.map(([key,label])=>{
    const b=button(t(label),()=>action(key));
    const ico=segIcon(key);
    if(ico)b.prepend(ico);
    b.setAttribute('aria-pressed',String(selected===key));return b;
  }));
}
let snapshot,model,period=['yesterday','last'].find(p=>p===new URLSearchParams(location.search).get('period'))||'seven',device='all',offset=0,dayView=null,dayTrail=null,custom=[],metric='n',group='cats',filter=null,trail=[],output;
let pinnedDay=fixedReportDay(location.search);
let resolveForReport;
const resolve=host=>resolveForReport(host);
const category=id=>model.categories.find(c=>c.id===id)?.label||t('cat_other');
const settings=mount({t,lang,resolve,category,settingsOnly:true});
const duration=settings.duration;
const decimals=new Intl.NumberFormat(lang,{maximumFractionDigits:1});
const value=n=>metric==='ms'?duration(n):num.format(n);
const labeled=(n,frac=false)=>metric==='ms'?duration(n):t(n===1?'visit':'visits',(frac?decimals:num).format(n));
const presets=[['today','pc_today'],['yesterday','ac_yesterday'],['seven','pc_week'],['week','ac_week'],['last','ac_last'],['month','ac_month']];
const extra=[['','ac_dates'],['thirty','period'],['ninety','ac_90d'],['half','ac_180d'],['year','ac_1y'],['all','ac_all'],['custom','ac_custom']];
for(const [v,k] of extra)$('more').add(new Option(t(k),v));
for(const v of ['all','local','others'])$('device').add(new Option(t('ac_dev_'+v),v));
$('device').onchange=e=>{device=e.target.value;filter=null;trail=[];render()};
let editing=false;
function choose(v){
  editing=false;
  if(v){period=v;offset=0;pinnedDay=null;dayView=null;dayTrail=null;}
  render();
}
function shiftDayStr(day,delta){
  const d=new Date(day+'T12:00:00');
  d.setDate(d.getDate()+delta);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function stepPeriod(delta){
  if(dayView){
    dayView=shiftDayStr(dayView,delta);
    render();
    return;
  }
  pinnedDay=null;
  offset=Math.max(0,offset-delta);
  render();
}
$('prev-period').onclick=()=>stepPeriod(-1);
$('next-period').onclick=()=>stepPeriod(1);
function editDates(){
  editing=true;
  dayView=null;
  dayTrail=null;
  $('download').disabled=true;
}
$('custom').oninput=editDates;
$('more').onchange=e=>{
  if(e.target.value==='custom'){
    editDates();
    $('custom').hidden=false;
    $('from').focus();
  }else choose(e.target.value);
};
$('apply').onclick=()=>{
  const a=$('from'),b=$('to');
  if(!a.reportValidity()||!b.reportValidity())return;
  if(a.value>b.value){b.min=a.value;b.reportValidity();b.min=a.min;return}
  custom=[a.value,b.value];choose('custom');
};
$('settings').onclick=()=>{$('options').showModal();settings.openStats()};
$('dismiss').onclick=()=>$('options').close();
$('options').onclose=()=>refresh();
$('download').onclick=async()=>{
  if(editing || !output)return;
  if(!await confirmAction({message:t('ac_warning'),confirmLabel:t('ac_csv'),cancelLabel:t('cancel')}))return;
  const {data,keys,filter:selection}=output;
  const url=URL.createObjectURL(new Blob([csvFor(data,keys,resolve,category,selection)],{type:'text/csv;charset=utf-8'}));
  const link=el('a');link.href=url;link.download='Perch-'+keys[0]+'_'+keys.at(-1)+({local:'-this-device',others:'-other-devices'}[device]||'')+'.csv';
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
function periodTitle(p){
  const item=presets.find(([k])=>k===p)||extra.find(([k])=>k===p);
  return item?t(item[1]):t('pc_week');
}
function backLabel(){
  const prev=trail.at(-1);
  if(prev?.filter?.cat)return '‹ '+category(prev.filter.cat);
  if(prev?.filter?.host)return '‹ '+prev.filter.host;
  const topGroup=prev?prev.group:group;
  return '‹ '+t(topGroup==='sites'?'pc_all_sites':'pc_all_cats');
}
function back(){
  if(trail.length){
    const prev=trail.pop();
    filter=prev.filter;
    group=prev.group;
    render();
    window.scrollTo({top:prev.scrollY,behavior:'instant'});
    requestAnimationFrame(()=>window.scrollTo({top:prev.scrollY,behavior:'instant'}));
  }else if(filter){
    filter=null;
    render();
  }else if(dayTrail){
    const prev=dayTrail;
    dayView=null;dayTrail=null;
    period=prev.period;offset=prev.offset;pinnedDay=prev.pinnedDay;custom=prev.custom;
    render();
    window.scrollTo({top:prev.scrollY,behavior:'instant'});
    requestAnimationFrame(()=>window.scrollTo({top:prev.scrollY,behavior:'instant'}));
  }
}
function renderScope(target){
  if(filter){
    target.hidden=false;
    const label=filter.host?(resolve(filter.host).label||filter.host):category(filter.cat);
    target.replaceChildren(button(backLabel(),back,'scope-back'),el('b','',label));
    return;
  }
  if(dayView && dayTrail && target.id==='scope'){
    target.hidden=false;
    target.replaceChildren(button('‹ '+periodTitle(dayTrail.period),back,'scope-back'),el('b','',short(dayView)));
    return;
  }
  target.hidden=true;
  target.replaceChildren();
}
function drill(item){
  if(filter?.host)return;
  const keepY=window.scrollY;
  trail.push({filter,group,scrollY:keepY});
  filter=item.host?{host:item.host}:{cat:item.cat};
  group='sites';
  render();
  window.scrollTo({top:keepY,behavior:'instant'});
  requestAnimationFrame(()=>window.scrollTo({top:keepY,behavior:'instant'}));
}
const monthFmt=new Intl.DateTimeFormat(lang,{month:'short'});
const yearMonthFmt=new Intl.DateTimeFormat(lang,{year:'numeric',month:'short'});
function bucketChart(bars,keys){
  if(keys.length===1){
    return bars.map((map,i)=>({map,label:i+':00',hintLabel:formatPeriodHour(i)}));
  }
  if(keys.length<=31){
    return bars.map((map,i)=>({map,label:short(keys[i]),hintLabel:short(keys[i])}));
  }
  if(keys.length<=120){
    const out=[];
    for(let i=0;i<keys.length;i+=7){
      const end=Math.min(keys.length-1,i+6);
      const merged=new Map();
      for(let j=i;j<=end;j++){
        for(const [k,v] of bars[j].entries())merged.set(k,(merged.get(k)||0)+v);
      }
      out.push({map:merged,label:short(keys[i]),hintLabel:i===end?short(keys[i]):short(keys[i])+' – '+short(keys[end])});
    }
    return out;
  }
  const byMonth=new Map();
  bars.forEach((bar,i)=>{
    const ym=keys[i].slice(0,7);
    let entry=byMonth.get(ym);
    if(!entry){
      const d=new Date(ym+'-15T12:00:00');
      entry={map:new Map(),label:monthFmt.format(d),hintLabel:yearMonthFmt.format(d)};
      byMonth.set(ym,entry);
    }
    for(const [k,v] of bar.entries())entry.map.set(k,(entry.map.get(k)||0)+v);
  });
  return [...byMonth.values()];
}
function plot(report,keys,ranked){
  const grouped=bucketChart(report.chart,keys);
  const totals=grouped.map(g=>[...g.map.values()].reduce((a,b)=>a+b,0));
  const step=metric==='ms'?60000:1;
  const peak=Math.max(...totals);
  const scale=metric==='ms'&&peak<180000?1000:step;
  const tick=Math.max(1,Math.ceil(peak/3/scale))*scale;
  const top=3*tick;
  const chart=$('plot'),key=$('key'),bars=el('div','bars');
  chart.replaceChildren();key.replaceChildren();
  for(let i=0;i<=3;i++){
    const line=el('div','tick');line.style.bottom=i*100/3+'%';
    line.append(el('span','',value(tick*i)));chart.append(line);
  }
  const positive=ranked.filter(r=>r[metric]>0);
  const leaders=positive.slice(0,5);
  const remaining='+'+num.format(positive.length-leaders.length);
  const ids=leaders.map(x=>x.host||x.cat);
  const avg=t('pc_avg')+' · '+labeled(metric==='n'?report.n/keys.length:report.ms/keys.length,true);
  $('hint').textContent=avg;
  const stride=Math.ceil(totals.length/Math.max(3,Math.floor(chart.clientWidth/60)));
  const canDrillDay=keys.length>1 && keys.length<=31;
  grouped.forEach((g,i)=>{
    const label=g.label;
    const hint=g.hintLabel+' · '+labeled(totals[i]);
    const col=canDrillDay
      ? button('',()=>{
        dayTrail={period,offset,pinnedDay,custom:[...custom],scrollY:window.scrollY};
        dayView=keys[i];
        render();
      },'barcol barcol-link')
      : el('div','barcol');
    if(!canDrillDay)col.tabIndex=0;
    col.title=hint;col.setAttribute('aria-label',hint);
    col.onfocus=col.onmouseenter=()=>$('hint').textContent=hint;
    col.onblur=col.onmouseleave=()=>$('hint').textContent=avg;
    const parts=ids.map(id=>g.map.get(id)||0);
    parts.push(totals[i]-parts.reduce((a,b)=>a+b,0));
    parts.forEach((n,j)=>{
      if(!n)return;
      const block=el('i');block.style.height=n/top*100+'%';block.style.background=colors[j===ids.length?5:j];
      block.title=g.hintLabel+' · '+(j===ids.length?remaining:(leaders[j].label||leaders[j].host||category(ids[j])))+' · '+labeled(n);
      col.append(block);
    });
    if(i%stride===0)col.append(el('span','',label));
    bars.append(col);
  });
  chart.append(bars);
  const labels=leaders.map(r=>r.label||r.host||category(r.cat));
  if(positive.length>5)labels.push(remaining);
  labels.forEach((label,i)=>{
    const n=el('span','',label),dot=el('i','dot');dot.style.background=colors[i];n.prepend(dot);key.append(n);
  });
}
const hourFmt = new Intl.DateTimeFormat(lang, { hour: 'numeric', hour12: true, dayPeriod: 'short' });
function formatPeriodHour(h) {
  if (lang.startsWith('zh')) {
    const h12 = h % 12 || 12;
    const isTW = lang === 'zh-TW';
    const unit = isTW ? '點' : '点';
    const period = h < 5 ? '凌晨'
      : h < 8 ? '清晨'
      : h < 12 ? '上午'
      : h < 14 ? '中午'
      : h < 17 ? '下午'
      : h < 19 ? '傍晚'
      : '晚上';
    return `${period} ${h12} ${unit}`;
  }
  return hourFmt.format(new Date(2026, 0, 1, h, 0));
}
function fillTokens(parent, tpl, values) {
  const parts = tpl.split(/(\{[a-z0-9]+\})/g);
  for (const part of parts) {
    if (!part) continue;
    const m = /^\{([a-z0-9]+)\}$/.exec(part);
    if (m && m[1] in values) {
      const val = values[m[1]];
      if (val && typeof val === 'object' && val.host) {
        const displayName = val.label || val.host;
        const strong = el('strong', 'ins-site');
        strong.title = val.host;
        const ico = el('span', 'ins-ico', displayName.slice(0, 1).toUpperCase());
        const src = faviconURL('https://' + val.host + '/');
        if (src) {
          const img = document.createElement('img');
          img.alt = '';
          img.onload = () => { if (img.naturalWidth > 0) { ico.replaceChildren(img); ico.classList.add('has-img'); } };
          img.src = src;
        }
        strong.append(ico, document.createTextNode(displayName));
        parent.append(strong);
      } else {
        parent.append(el('strong', '', val));
      }
    } else parent.append(document.createTextNode(part));
  }
}
const analogySeed = Math.floor(Math.random() * 3);
function analogyKey(ms) {
  const m = ms / 60000;
  if (m < 15) return 'ac_ana_1';
  if (m < 45) return 'ac_ana_2';
  if (m < 90) return 'ac_ana_3';
  if (m < 180) return 'ac_ana_4';
  if (m < 360) return 'ac_ana_5';
  if (m < 720) return 'ac_ana_6';
  if (m < 1440) return 'ac_ana_7';
  if (m < 3600) return 'ac_ana_8';
  if (m < 10800) return 'ac_ana_9';
  if (m < 36000) return 'ac_ana_10';
  return 'ac_ana_11';
}
function insight(report, data, keys) {
  const box = $('insight');
  box.replaceChildren();
  if (!report.ms || !report.sites.length) return;
  const topCat = [...report.cats].sort((a, b) => b.ms - a.ms || b.n - a.n)[0];
  const topTime = [...report.sites].sort((a, b) => b.ms - a.ms || b.n - a.n)[0];
  const topVisits = [...report.sites].sort((a, b) => b.n - a.n || b.ms - a.ms)[0];
  const pct = n => new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format(n / report.ms);
  const hourTotals = Array(24).fill(0);
  for (const dk of keys) {
    for (const [host, byHour] of Object.entries(data[dk] || {})) {
      if (filter && (filter.host ? filter.host !== host : filter.cat !== resolve(host).cat)) continue;
      for (const [h, [time]] of Object.entries(byHour)) {
        if (isHourBucket(h)) hourTotals[Number(h)] += time;
      }
    }
  }
  const maxHourVal = Math.max(...hourTotals);
  const peakHour = maxHourVal > 0 ? formatPeriodHour(hourTotals.indexOf(maxHourVal)) : '';
  const sep = lang.startsWith('zh') || lang === 'ja' ? '，' : ', ';
  const chunks = [];
  if (!filter && topCat) {
    chunks.push([t('ac_ins_cat'), { cat: category(topCat.cat), share: pct(topCat.ms) }]);
  }
  if (!filter?.host && topTime && report.sites.length > 1) {
    const visitsStr = t(topVisits.n === 1 ? 'visit' : 'visits', num.format(topVisits.n));
    const timeVisitsStr = t(topTime.n === 1 ? 'visit' : 'visits', num.format(topTime.n));
    if (topVisits && topVisits.host !== topTime.host) {
      chunks.push([t('ac_ins_split'), { site1: { host: topTime.host, label: topTime.label }, time: duration(topTime.ms), site2: { host: topVisits.host, label: topVisits.label }, visits: visitsStr }]);
    } else {
      chunks.push([t('ac_ins_same'), { site: { host: topTime.host, label: topTime.label }, time: duration(topTime.ms), visits: timeVisitsStr }]);
    }
  } else if (topTime) {
    const timeVisitsStr = t(topTime.n === 1 ? 'visit' : 'visits', num.format(topTime.n));
    chunks.push([t('ac_ins_host'), { site: { host: topTime.host, label: topTime.label }, time: duration(topTime.ms), visits: timeVisitsStr }]);
  }
  if (peakHour) {
    chunks.push([t('ac_ins_peak'), { hour: peakHour }]);
  }
  const left = el('div', 'ins-body');
  const mainLine = el('div', 'ins-main');
  const mark = el('span', 'ins-mark', '✦');
  mark.setAttribute('aria-hidden', 'true');
  mainLine.append(mark);
  chunks.forEach(([tpl, vals], idx) => {
    if (idx > 0) mainLine.append(document.createTextNode(sep));
    fillTokens(mainLine, tpl, vals);
  });
  const poetic = el('div', 'ins-poetic');
  const pool = t(analogyKey(report.ms)).split('\n').filter(Boolean);
  const chosen = pool[analogySeed % pool.length] || pool[0] || '';
  fillTokens(poetic, chosen, { total: duration(report.ms) });
  left.append(mainLine, poetic);
  box.append(left);
}
const SKY_ICONS={
  0:'<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z"/>',
  6:'<path d="M12 4v2.5M5.6 8.6l1.8 1.8M18.4 8.6l-1.8 1.8M4 17h16M7 17a5 5 0 0 1 10 0"/>',
  12:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  18:'<path d="M4 17h16M7 17a5 5 0 0 1 10 0M12 7v3.5M10 9l2 2 2-2"/>',
};
function skyIcon(h){
  if(!SKY_ICONS[h])return null;
  const s=document.createElementNS(SVG_NS,'svg');
  s.setAttribute('class','sky-ico sky-'+h);s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');
  s.innerHTML=SKY_ICONS[h];
  return s;
}
function hours(data,keys){
  const box=$('hoursbox');
  if(keys.length<2){box.hidden=true;return}
  const totals=Array(24).fill(0);
  for(const date of keys)
    for(const [host,byHour] of Object.entries(data[date]||{})){
      if(filter && (filter.host?filter.host!==host:filter.cat!==resolve(host).cat))continue;
      for(const [hour,[time,visits]] of Object.entries(byHour))if(isHourBucket(hour))totals[Number(hour)]+=metric==='n'?visits:time;
    }
  const peakVal=Math.max(...totals);
  box.hidden=peakVal<=0;
  if(box.hidden)return;
  const peak=Math.max(peakVal,1),peakHour=totals.indexOf(peakVal);
  $('hourhint').textContent=formatPeriodHour(peakHour)+' · '+labeled(totals[peakHour]);
  $('hours').replaceChildren(...totals.map((n,i)=>{
    const col=el('div','hourcol'+(i===peakHour&&peakVal>0?' peak':''));
    const hint=formatPeriodHour(i)+' · '+labeled(n);
    col.tabIndex=0;col.title=hint;col.setAttribute('aria-label',hint);
    col.onfocus=col.onmouseenter=()=>$('hourhint').textContent=hint;
    const bar=el('i');bar.style.height=Math.max(2,n/peak*100)+'%';
    col.append(bar);
    if(i%6===0){
      const tick=el('span','hour-tick');
      const ico=skyIcon(i);
      if(ico)tick.append(ico);
      tick.append(document.createTextNode(i+':00'));
      col.append(tick);
    }
    return col;
  }));
}
function renderOnboard(){
  const box=$('empty-onboard');
  if(!box)return;
  const wrap=el('div','pc-onboard');
  const preview=el('div','pc-preview');
  preview.setAttribute('aria-hidden','true');
  const heights=[[26,18,12],[34,20,14],[22,16,10],[42,24,14],[30,22,12],[38,18,16],[28,16,10]];
  for(const segs of heights){
    const col=el('span','pc-preview-col');
    segs.forEach((h,i)=>{
      const bit=el('i');bit.style.height=h+'px';bit.style.background=colors[i];col.append(bit);
    });
    preview.append(col);
  }
  const cta=button(t('pc_start'),async()=>{
    cta.disabled=true;
    try{
      if(!await chrome.permissions.request({permissions})){$('error').textContent=t('pc_denied');return}
      const r=await chrome.runtime.sendMessage({type:'perch-stats',action:'start'});
      if(!r||r.error)throw Error();
      $('error').textContent='';
      await refresh();
    }catch{$('error').textContent=t('pc_error')}
    finally{cta.disabled=false}
  },'pc-primary pc-onboard-cta');
  const details=el('details','pc-onboard-more');
  details.append(el('summary','',t('pc_rules')));
  const ul=el('ul','pc-notice');
  for(const rule of t('pc_info').split('\n'))ul.append(el('li','',rule));
  details.append(ul);
  wrap.append(preview,el('h3','pc-onboard-title',t('pc_onboard_title')),el('p','pc-onboard-desc',t('pc_onboard_desc')),cta,el('small','pc-onboard-note',t('pc_onboard_note')),details);
  box.replaceChildren(wrap);
}
function render(){
  if(!snapshot)return;
  const {now,settings:s,devices}=snapshot;
  // Shown only when some records came from another device.
  if(!devices)device='all';
  $('device').hidden=!devices;
  $('device').value=device;
  $('device').classList.toggle('active',device!=='all');
  const data=device==='all'?snapshot.data:devices[device];
  const selection=dayView?{period:'custom',custom:[dayView,dayView]}:reportSelection(now,period,custom,pinnedDay);
  const {period:selectedPeriod}=selection;
  const win=windowFor(now,s.since,selectedPeriod,selection.custom,dayView?0:offset);
  const {keys,previous,available,partial,priorMaxHour}=win;
  const todayKey=available.at(-1)||'';
  const prevAllowed=dayView?(available.length>0 && shiftDayStr(dayView,-1)>=available[0]):win.canPrev;
  const nextAllowed=dayView?(todayKey && dayView<todayKey):win.canNext;
  const showNav=!!s.since && (dayView || ['today','yesterday','seven','week','last','month'].includes(selectedPeriod));
  $('prev-period').hidden=!showNav;
  $('next-period').hidden=!showNav;
  $('prev-period').disabled=!prevAllowed;
  $('next-period').disabled=!nextAllowed;
  const summary=(list,cutoff=null)=>summarize(data,list,resolve,filter,metric,group,cutoff);
  const report=summary(keys);
  let prior=null;
  if(previous.length){
    const cutoff=priorMaxHour!==null?{day:previous.at(-1),maxHour:priorMaxHour}:null;
    const candidate=summary(previous,cutoff);
    if(!candidate.unslicable)prior=candidate;
  }
  output=report.sites.length?{keys,data,filter}:null;
  $('download').disabled=editing || !output;
  $('status').textContent=s.enabled?'':t('pc_paused');
  $('range').textContent=keys.length?(span(keys)+(previous.length&&prior?' '+t('ac_vs')+' '+span(previous):'')):'';
  $('notice').textContent=!s.since?'':!output?t('pc_empty'):partial?t('ac_partial')+' · '+span(keys):'';
  $('empty-onboard').hidden=!!s.since;
  if(!s.since)renderOnboard();
  $('content').hidden=!output;
  $('custom').hidden=!editing && (Boolean(dayView) || selectedPeriod!=='custom');
  $('more').value=dayView?'':editing?'custom':extra.some(([v])=>v===selectedPeriod)?selectedPeriod:'';
  $('more').classList.toggle('active',!!$('more').value);
  for(const [i,id] of ['from','to'].entries()){
    const input=$(id);input.required=true;input.min=available[0]||'';input.max=available.at(-1)||'';
    if(!editing)input.value=(i?keys.at(-1):keys[0])||available.at(-1)||'';
  }
  const activePreset=dayView
    ?(todayKey&&dayView===todayKey?'today':todayKey&&dayView===shiftDayStr(todayKey,-1)?'yesterday':'')
    :(offset>0?'':selectedPeriod);
  options('presets',presets,activePreset,choose);
  renderScope($('scope'));
  renderScope($('rank-scope'));
  if(!output){
    $('rank-scope').hidden=true;$('rank-scope').replaceChildren();
    $('rows').replaceChildren();$('plot').replaceChildren();$('totals').replaceChildren();$('key').replaceChildren();
    $('insight').replaceChildren();$('hours').replaceChildren();$('hoursbox').hidden=true;
    return;
  }
  options('metric',[['n','pc_visits'],['ms','pc_time']],metric,v=>{metric=v;render()});
  options('group',[['cats','pc_cats'],['sites','pc_sites']],group,v=>{group=v;filter=null;trail=[];render()});
  const isOther=item=>group==='cats'&&item.cat==='other';
  const ranked=report[group].sort((a,b)=>(isOther(a)-isOther(b))||b[metric]-a[metric]||b.ms-a.ms||b.n-a.n);
  $('totals').replaceChildren();
  for(const [id,label] of [['ms','pc_time'],['n','pc_visits'],['sites','pc_sites']]){
    const card=el('div','stat'),n=id==='sites'?report.sites.length:report[id];
    const old=prior && (id==='sites'?prior.sites.length:prior[id]);
    card.append(el('span','sub',t(label)),el('strong','',id==='ms'?duration(n):num.format(n)));
    if(old){
      const delta=new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:1,signDisplay:'exceptZero'}).format((n-old)/old);
      card.append(el('small','',delta));
    }
    $('totals').append(card);
  }
  insight(report,data,keys);
  hours(data,keys);
  plot(report,keys,ranked);
  const rows=$('rows'),drillableList=!filter?.host,head=el('div','row sub'+(drillableList?' row-link':''));
  head.append(el('span','',filter?.host?t('ac_date'):t(group==='sites'?'pc_sites':'pc_cats')),el('span'),el('span','',t('pc_visits')),el('span','',t('pc_time')),el('span','','%'));
  if(drillableList)head.append(el('span'));
  rows.replaceChildren(head);
  const list=filter?.host?keys.slice().reverse().map(day=>({...summary([day]),day})):ranked;
  const largest=Math.max(1,...list.map(r=>r[metric]));
  list.forEach((r,i)=>{
    const shade=colors[r.day?0:Math.min(i,5)];
    const drillable=!r.day;
    const row=drillable?button('',()=>drill(r),'row row-link'):el('div','row');
    const nameWrap=el('span','row-name');
    if(r.host){
      const pic=el('span','row-ico',(r.label||r.host).slice(0,1).toUpperCase());
      pic.style.background=shade;
      const src=faviconURL('https://'+r.host+'/');
      if(src){
        const img=document.createElement('img');img.alt='';
        img.onload=()=>{if(img.naturalWidth>0){pic.replaceChildren(img);pic.style.background='transparent'}};
        img.src=src;
      }
      const textWrap=el('span','row-text',r.label||r.host);
      textWrap.append(el('small','',r.host+' · '+category(r.cat)));
      nameWrap.append(pic,textWrap);
    }else if(!r.day){
      const dot=el('i','row-dot');dot.style.background=shade;
      nameWrap.append(dot,el('span','row-text',category(r.cat)));
    }else{
      nameWrap.textContent=r.day;
    }
    const track=el('span','track'),fill=el('i');
    fill.style.width=100*r[metric]/largest+'%';fill.style.background=shade;track.append(fill);
    row.append(nameWrap,track,el(metric==='n'?'b':'span','',num.format(r.n)),el(metric==='ms'?'b':'span','',duration(r.ms)),el('small','',report[metric]?Math.round(100*r[metric]/report[metric])+'%':'–'));
    if(drillable){
      const arrow=el('span','row-chevron','›');
      arrow.setAttribute('aria-hidden','true');
      row.append(arrow);
    }
    rows.append(row);
  });
}
let revision=0;
async function refresh(){
  const token=++revision;
  output=null;
  $('download').disabled=true;
  try{
    const [sites,response]=await Promise.all([chrome.storage.local.get([...siteKeys,'theme']),chrome.runtime.sendMessage({type:'perch-stats',action:'read',value:'devices'})]);
    if(token!==revision)return;
    const th=sites.theme==='light'||sites.theme==='dark'?sites.theme:'system';
    if(th==='system')delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme=th;
    try{localStorage.setItem('perchTheme',th)}catch{}
    if(!response?.settings)throw Error();
    model=readSites(sites,t);resolveForReport=reportHostResolver(model);snapshot=response;$('error').textContent='';render();
  }catch{
    if(token!==revision)return;
    snapshot=output=null;$('content').hidden=true;$('download').disabled=true;$('error').textContent=t('pc_error');
  }
}
// Another popup, new tab or report can remove the records currently on screen.
chrome.runtime.onMessage?.addListener(message=>{
  if(message?.type!=='perch-report-invalidated')return;
  if(message.action==='clear'||message.action==='block'){
    filter=null;
    trail=[];
    editing=false;
    snapshot=null;
    $('content').hidden=true;
    $('scope').replaceChildren();
    $('rank-scope').hidden=true;
    $('rank-scope').replaceChildren();
    for(const id of ['rows','key','plot','totals','hint','insight','hours'])$(id).replaceChildren();
  }
  void refresh();
});
let resizeTimer=0;
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('options').open)refresh()});
window.addEventListener('resize',()=>{
  clearTimeout(resizeTimer);
  resizeTimer=setTimeout(()=>{if(snapshot&&!$('content').hidden)render()},120);
});
await refresh();
