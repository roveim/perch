import {summarize} from './clock.mjs';
import {csvFor,windowFor} from './report.mjs';
import {mount} from './insights.mjs';
import {readSites,resolveHost,siteKeys} from './site-model.mjs';

const $=id=>document.getElementById(id);
const t=k=>chrome.i18n.getMessage(k)||k;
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
function options(id,items,selected,action){
  $(id).replaceChildren(...items.map(([key,label])=>{
    const b=button(t(label),()=>action(key));
    b.setAttribute('aria-pressed',String(selected===key));return b;
  }));
}
let snapshot,model,period='seven',custom=[],metric='n',group='cats',filter=null,output;
const resolve=host=>resolveHost(host,model);
const category=id=>model.categories.find(c=>c.id===id)?.label||t('cat_other');
const settings=mount({t,lang,resolve,category,settingsOnly:true});
const duration=settings.duration;
const value=n=>metric==='ms'?duration(n):num.format(n);
const presets=[['seven','pc_week'],['today','pc_today'],['yesterday','ac_yesterday'],['week','ac_week'],['last','ac_last'],['month','ac_month']];
const extra=[['','ac_dates'],['thirty','period'],['all','ac_all'],['custom','ac_custom']];
for(const [v,k] of extra)$('more').add(new Option(t(k),v));
let editing=false;
function choose(v){
  editing=false;
  if(v)period=v;
  render();
}
function editDates(){
  editing=true;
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
$('download').onclick=()=>{
  if(editing || !output || !confirm(t('ac_warning')))return;
  const {data,keys,filter:selection}=output;
  const url=URL.createObjectURL(new Blob([csvFor(data,keys,resolve,category,selection)],{type:'text/csv;charset=utf-8'}));
  const link=el('a');link.href=url;link.download='Perch-'+keys[0]+'_'+keys.at(-1)+'.csv';
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
function drill(item){
  filter=item.host?{host:item.host}:{cat:item.cat};
  group='sites';render();
  $('scope').scrollIntoView({block:'nearest'});
}
function plot(report,keys,ranked){
  const totals=report.chart.map(bar=>[...bar.values()].reduce((a,b)=>a+b,0));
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
  const avg=t('pc_avg')+' · '+(metric==='n' ? new Intl.NumberFormat(lang,{maximumFractionDigits:1}).format(report.n/keys.length) : duration(report.ms/keys.length));
  $('hint').textContent=avg;
  const stride=Math.ceil(totals.length/Math.max(3,Math.floor(chart.clientWidth/60)));
  report.chart.forEach((bar,i)=>{
    const label=keys.length===1?i+':00':short(keys[i]);
    const hint=label+' · '+value(totals[i]);
    const col=el('div','barcol');col.tabIndex=0;col.title=hint;col.setAttribute('aria-label',hint);
    col.onfocus=col.onmouseenter=()=>$('hint').textContent=hint;
    col.onblur=col.onmouseleave=()=>$('hint').textContent=avg;
    const parts=ids.map(id=>bar.get(id)||0);
    parts.push(totals[i]-parts.reduce((a,b)=>a+b,0));
    parts.forEach((n,j)=>{
      if(!n)return;
      const block=el('i');block.style.height=n/top*100+'%';block.style.background=colors[j===ids.length?5:j];
      block.title=label+' · '+(j===ids.length?remaining:(leaders[j].host||category(ids[j])))+' · '+value(n);
      col.append(block);
    });
    if(i%stride===0)col.append(el('span','',label));
    bars.append(col);
  });
  chart.append(bars);
  const labels=leaders.map(r=>r.host||category(r.cat));
  if(positive.length>5)labels.push(remaining);
  labels.forEach((label,i)=>{
    const n=el('span','',label),dot=el('i','dot');dot.style.background=colors[i];n.prepend(dot);key.append(n);
  });
}
function render(){
  if(!snapshot)return;
  const {now,settings:s,data}=snapshot;
  const {keys,previous,available,partial}=windowFor(now,s.since,period,custom);
  const summary=list=>summarize(data,list,resolve,filter,metric,group);
  const report=summary(keys);
  const prior=previous.length?summary(previous):null;
  output=report.sites.length?{keys,data,filter}:null;
  $('download').disabled=editing || !output;
  $('status').textContent=t('pc_local')+(s.enabled?'':' · '+t('pc_paused'));
  $('range').textContent=keys.length?span(keys):'';
  $('notice').textContent=!s.since?t('pc_info').split('\n')[0]:!output?t('pc_empty'):partial?t('ac_partial')+' · '+span(keys):'';
  $('content').hidden=!output;
  $('custom').hidden=!editing && period!=='custom';
  $('more').value=editing?'custom':extra.some(([v])=>v===period)?period:'';
  $('more').classList.toggle('active',!!$('more').value);
  for(const [i,id] of ['from','to'].entries()){
    const input=$(id);input.required=true;input.min=available[0]||'';input.max=available.at(-1)||'';
    if(!editing)input.value=(i?keys.at(-1):keys[0])||available.at(-1)||'';
  }
  options('presets',presets,period,choose);
  $('scope').hidden=!filter;
  if(filter)$('scope').replaceChildren(button('‹ '+t('cat_all'),()=>{filter=null;render()}),el('b','',filter.host||category(filter.cat)));
  if(!output){
    $('rows').replaceChildren();$('plot').replaceChildren();$('totals').replaceChildren();$('key').replaceChildren();
    if(!s.since)$('notice').append(' ',button(t('pc_config'),()=>$('settings').click()));
    return;
  }
  options('metric',[['n','pc_visits'],['ms','pc_time']],metric,v=>{metric=v;render()});
  options('group',[['cats','pc_cats'],['sites','pc_sites']],group,v=>{group=v;filter=null;render()});
  const ranked=report[group].sort((a,b)=>b[metric]-a[metric]||b.ms-a.ms||b.n-a.n);
  $('totals').replaceChildren();
  for(const [id,label] of [['ms','pc_time'],['n','pc_visits'],['sites','pc_sites']]){
    const card=el('div','stat'),n=id==='sites'?report.sites.length:report[id];
    const old=prior && (id==='sites'?prior.sites.length:prior[id]);
    card.append(el('span','sub',t(label)),el('strong','',id==='ms'?duration(n):num.format(n)));
    if(old){
      const delta=new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:1,signDisplay:'exceptZero'}).format((n-old)/old);
      card.append(el('small','',delta+' · '+t('ac_vs')+' '+span(previous)));
    }
    $('totals').append(card);
  }
  plot(report,keys,ranked);
  const rows=$('rows'),head=el('div','row sub');
  head.append(el('span','',filter?.host?t('ac_date'):t(group==='sites'?'pc_sites':'pc_cats')),el('span'),el('span','',t('pc_visits')),el('span','',t('pc_time')),el('span','','%'));
  rows.replaceChildren(head);
  const list=filter?.host?keys.slice().reverse().map(day=>({...summary([day]),day})):ranked;
  const largest=Math.max(1,...list.map(r=>r[metric]));
  list.forEach((r,i)=>{
    const row=r.day?el('div','row'):button('',()=>drill(r),'row');
    const name=el('span','',r.day||r.host||category(r.cat));
    if(r.host)name.append(el('small','',category(r.cat)));
    const track=el('span','track'),fill=el('i');
    fill.style.width=100*r[metric]/largest+'%';fill.style.background=colors[r.day?0:Math.min(i,5)];track.append(fill);
    row.append(name,track,el(metric==='n'?'b':'span','',num.format(r.n)),el(metric==='ms'?'b':'span','',duration(r.ms)),el('small','',report[metric]?Math.round(100*r[metric]/report[metric])+'%':'–'));
    rows.append(row);
  });
}
let revision=0;
async function refresh(){
  const token=++revision;
  output=null;
  $('download').disabled=true;
  try{
    const [sites,response]=await Promise.all([chrome.storage.local.get(siteKeys),chrome.runtime.sendMessage({type:'perch-stats',action:'read'})]);
    if(token!==revision)return;
    if(!response?.settings)throw Error();
    model=readSites(sites,t);snapshot=response;$('error').textContent='';render();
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
    editing=false;
    snapshot=null;
    $('content').hidden=true;
    $('scope').replaceChildren();
    for(const id of ['rows','key','plot','totals','hint'])$(id).replaceChildren();
  }
  void refresh();
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('options').open)refresh()});
window.addEventListener('resize',()=>{if(snapshot&&!$('content').hidden)render()});
await refresh();
