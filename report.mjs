import {dateKey,dates,excluded} from './clock.mjs';

function shift(key,days){
  const d=new Date(key+'T12:00:00');
  d.setDate(d.getDate()+days);
  return dateKey(d);
}
function shiftMonthBounds(today, monthsBack){
  const [y,m,day] = today.split('-').map(Number);
  const target = new Date(y, m - 1 - monthsBack, 1, 12);
  const ty = target.getFullYear(), tm = target.getMonth();
  const first = dateKey(new Date(ty, tm, 1, 12));
  const lastDay = new Date(ty, tm + 1, 0, 12).getDate();
  const end = monthsBack === 0 ? today : dateKey(new Date(ty, tm, lastDay, 12));
  return [first, end, lastDay, day];
}
export function windowFor(now,since,preset,custom=[],offset=0){
  const available=dates(now).filter(k=>since && k>=since);
  const today=dateKey(now);
  const curHour=new Date(now).getHours();
  const monday=shift(today,-((new Date(now).getDay()+6)%7));
  const step=Math.max(0,Math.floor(Number(offset)||0));
  let from,to,previous=[],priorMaxHour=null,canPrev=false,canNext=false;

  if(preset==='today'){
    const target=shift(today,-step);
    [from,to]=[target,target];
    canNext=step>0;
    canPrev=available.length>0 && shift(target,-1)>=available[0];
    if(step===0) priorMaxHour=curHour;
  }else if(preset==='yesterday'){
    const target=shift(today,-1-step);
    [from,to]=[target,target];
    canNext=step>0;
    canPrev=available.length>0 && shift(target,-1)>=available[0];
  }else if(preset==='seven'){
    to=shift(today,-step*7);
    from=shift(to,-6);
    canNext=step>0;
    canPrev=available.length>0 && shift(from,-1)>=available[0];
    if(step===0) priorMaxHour=curHour;
  }else if(preset==='week'){
    if(step===0){
      from=monday; to=today; priorMaxHour=curHour;
    }else{
      from=shift(monday,-step*7);
      to=shift(from,6);
    }
    canNext=step>0;
    canPrev=available.length>0 && shift(from,-1)>=available[0];
  }else if(preset==='last'){
    from=shift(monday,-(step+1)*7);
    to=shift(from,6);
    canNext=step>0;
    canPrev=available.length>0 && shift(from,-1)>=available[0];
  }else if(preset==='month'){
    const [mFrom,mTo]=shiftMonthBounds(today,step);
    from=mFrom; to=mTo;
    canNext=step>0;
    canPrev=available.length>0 && shift(from,-1)>=available[0];
  }else{
    [from,to]=({
      thirty:[shift(today,-29),today], ninety:[shift(today,-89),today],
      half:[shift(today,-179),today], year:[shift(today,-364),today],
      all:[available[0],today], custom
    })[preset];
    if(preset==='custom' && from===today && to===today) priorMaxHour=curHour;
  }

  const keys=available.filter(k=>k>=from && k<=to);
  const partial=!from || !to || keys[0]!==from || keys.at(-1)!==to;

  if(!partial && keys.length){
    if(preset==='week' && step===0){
      const pFrom=shift(monday,-7), pTo=shift(today,-7);
      const pKeys=available.filter(k=>k>=pFrom && k<=pTo);
      if(pKeys.length===keys.length && pKeys[0]===pFrom && pKeys.at(-1)===pTo) previous=pKeys;
    }else if(preset==='month' && step===0){
      const [pFrom,,prevLast,curDay]=shiftMonthBounds(today,1);
      const [py,pm]=pFrom.split('-').map(Number);
      const pTo=dateKey(new Date(py,pm-1,Math.min(curDay,prevLast),12));
      const pKeys=available.filter(k=>k>=pFrom && k<=pTo);
      if(pKeys.length && pKeys[0]===pFrom && pKeys.at(-1)===pTo){
        previous=pKeys;
        if(curDay<=prevLast) priorMaxHour=curHour;
      }
    }else if(preset==='month' && step>0){
      const [pFrom,pTo]=shiftMonthBounds(today,step+1);
      const pKeys=available.filter(k=>k>=pFrom && k<=pTo);
      if(pKeys.length && pKeys[0]===pFrom && pKeys.at(-1)===pTo) previous=pKeys;
    }else{
      const start=available.indexOf(from);
      if(start>=keys.length) previous=available.slice(start-keys.length,start);
    }
  }
  return {available,keys,previous,partial,canPrev,canNext,priorMaxHour:previous.length?priorMaxHour:null};
}
// Saved sync data can predate a block. Apply the same exclusion when
// serving reports and daily insights without changing navigation hiding.
export function reportScope(data,blocked=[]){
  return blocked.length ? Object.fromEntries(Object.entries(data).map(([day,hosts])=>[
    day,Object.fromEntries(Object.entries(hosts).filter(([host])=>!excluded(host,blocked)))
  ])) : data;
}
export function fixedReportDay(search){
  const p=new URLSearchParams(search), day=p.get('date');
  if(p.get('period')!=='yesterday'||!/^\d{4}-\d{2}-\d{2}$/.test(day||''))return null;
  const stamp=+new Date(day+'T12:00:00');
  return Number.isFinite(stamp)&&dateKey(stamp)===day?day:null;
}
export function reportSelection(now,period,custom,pinnedDay){
  if(!pinnedDay)return {period,custom};
  return {period:pinnedDay===dates(now,2)[0]?'yesterday':'custom',custom:[pinnedDay,pinnedDay]};
}
export function csvFor(data,keys,resolve,category,filter){
  const lines=['Date,Domain,Category,Visits,Seconds'];
  function quote(value){
    let s=String(value);
    if (/^[\s\u0000-\u001f]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  }
  for(const k of keys)for(const [domain,hours] of Object.entries(data[k]||{})){
    const {cat}=resolve(domain);
    if(filter && (filter.host ? domain!==filter.host : cat!==filter.cat))continue;
    let ms=0,n=0;
    for(const [duration,count] of Object.values(hours)){ms+=duration;n+=count}
    lines.push([k,quote(domain),quote(category(cat)),n,ms/1000].join(','));
  }
  return '\uFEFF'+lines.join('\r\n')+'\r\n';
}
