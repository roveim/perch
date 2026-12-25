import {dates,dateKey,intervals,permissions,summarize,trackedHost} from './clock.mjs';
import {confirmAction} from './confirm-dialog.mjs';
const palette=['#5183eb','#39ac93','#e99b42','#a18adc','#e1647a','#469dbb','#c48754','#969da8'];
const node=(tag,cls,text)=>{
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(text!==undefined)n.textContent=text;
  return n;
};
function button(text,click,cls='',pressed){
  const b=node('button',cls,text);
  b.type='button';
  b.onclick=click;
  if(pressed!==undefined)b.setAttribute('aria-pressed',String(pressed));
  return b;
}
function group(...nodes){
  const n=node('div','pc-line');
  n.append(...nodes);
  return n;
}
const SVG_NS='http://www.w3.org/2000/svg';
const SEG_ICONS={
  cats:'<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
  sites:'<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/>',
  n:'<path d="M5 18v-5M12 18V6M19 18v-8"/>',
  ms:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
};
function segment(options,selected,select) {
  const wrap=node('div','pc-seg');
  for(const [id,label] of options){
    const b=button(label,()=>select(id),'',selected===id);
    if(SEG_ICONS[id]){
      const s=document.createElementNS(SVG_NS,'svg');
      s.setAttribute('class','pc-seg-ico');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');
      s.innerHTML=SEG_ICONS[id];
      b.prepend(s);
    }
    wrap.append(b);
  }
  return wrap;
}
const request=async(action,value)=>{
  if(action==='start' && !await chrome.permissions.request({permissions}))return {denied:true};
  return chrome.runtime.sendMessage({type:'perch-stats',action,value});
};
export function mount({t,lang,resolve,category,icon,api=request,onUpdate=()=>{},demo=false,version,settingsOnly=false}){
  const panel=document.getElementById('pc-panel');
  const editor=panel.closest('dialog');
  const head=node('header'),body=node('section','pc-body'),foot=node('footer'),err=node('div','pc-error');
  err.setAttribute('role','alert');
  const undoBar=node('div','pc-undo');
  undoBar.setAttribute('role','status');
  let undoTimer=0;
  panel.append(head,err,undoBar,body,foot);
  let versionLabel;
  const brand=node('div','pc-brand');
  if(!editor && !settingsOnly){
    const logo=node('img');
    logo.src='./icons/perch.svg';
    logo.alt='';
    brand.append(logo,node('h2','',t('pc_panel_title')));
    if(version){
      const home=node('a','','Perch');
      home.href='https://perch.rove.im';
      home.target='_blank';
      home.rel='noopener noreferrer';
      versionLabel=node('small','pc-version');
      versionLabel.dir='ltr';
      versionLabel.append(home,' v'+version);
    }
    head.append(brand);
  }
  const unit=Object.fromEntries(['hour','minute','second'].map(u=>[u,new Intl.NumberFormat(lang,{style:'unit',unit:u,unitDisplay:'narrow'})]));
  const num=new Intl.NumberFormat(lang);
  const md=new Intl.DateTimeFormat(lang,{month:'numeric',day:'numeric'});
  const short=d=>md.format(new Date(d+'T12:00:00'));
  function duration(ms){
    const m=Math.floor(ms/60000),h=Math.floor(m/60);
    if(!m)return (ms?Math.max(1,Math.floor(ms/1000)):0)+'s';
    return [h?h+'h':'',m%60?(m%60)+'m':''].filter(Boolean).join(' ');
  }
  let snap,range=1,offset=0,mode,metric,filter=null,trail=[],all=false,settings=false,busy=false;
  const text=k=>t('pc_'+k);
  const close=()=>window.close();
  async function send(action='read',value){
    if(busy)return;
    busy=true;
    err.textContent='';
    try{
      const r=await api(action,value);
      if(r?.denied){err.textContent=text('denied');return}
      if(!r||r.error)throw Error();
      snap=r;
      if(['start','clear','undo','block'].includes(action)){reset();settings=false}
      onUpdate(r,duration);
      draw();
    }catch{
      err.textContent=text('error');
    }finally{busy=false}
  }
  function reset(){filter=null;trail=[];all=false}
  function openStats(host=null){
    reset(); settings=false;offset=0;
    mode='cats';
    metric='n';
    if(host)filter={host};
    head.replaceChildren(...(editor?[]:[brand]));
    undoBar.replaceChildren();
    body.replaceChildren();foot.replaceChildren();

    void send();
  }
  const refresh=()=>{if(!document.hidden && !panel.hidden && (!editor || editor.open) && !settings)void send()};
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('focus',refresh);
  const idleLabel=text('idle');
  const [idleBefore,idleAfter]=idleLabel.split('{minutes}');
  const idleMinutes=seconds=>{
    const value=num.format(seconds/60);
    if(lang==='zh-CN')return value+' 分钟';
    if(lang==='en')return value+' min';
    return unit.minute.format(seconds/60);
  };
  const idleSummary=seconds=>idleAfter===undefined
    ? idleLabel+' · '+idleMinutes(seconds)
    : idleBefore+idleMinutes(seconds)+idleAfter;
  function onboard(){
    const wrap=node('div','pc-onboard');
    // Subtle purely decorative mini bar chart preview (no real data)
    const preview=node('div','pc-preview');
    preview.setAttribute('aria-hidden','true');
    const heights=[
      [26,18,12],[34,20,14],[22,16,10],[42,24,14],[30,22,12],[38,18,16],[28,16,10]
    ];
    for(const segs of heights){
      const col=node('span','pc-preview-col');
      segs.forEach((h,i)=>{
        const bit=node('i');
        bit.style.height=h+'px';
        bit.style.background=palette[i];
        col.append(bit);
      });
      preview.append(col);
    }
    wrap.append(preview);
    wrap.append(node('h3','pc-onboard-title',text('onboard_title')));
    wrap.append(node('p','pc-onboard-desc',text('onboard_desc')));
    const cta=button(text('start'),()=>send('start'),'pc-primary pc-onboard-cta');
    wrap.append(cta);
    wrap.append(node('small','pc-onboard-note',text('onboard_note')));
    const details=node('details','pc-onboard-more');
    const sum=node('summary','',text('rules'));
    const rules=text('info').split('\n');
    const ul=node('ul','pc-notice');
    for(const rule of rules)ul.append(node('li','',rule));
    details.append(sum,ul);
    wrap.append(details);
    return wrap;
  }
  function controls(s){
    const p=node('div','pc-controls');
    const rules=text('info').split('\n');
    const notice=node(rules.length>1?'ul':'p','pc-notice');
    if(rules.length>1){
      for(const rule of rules)notice.append(node('li','',rule));
    }else notice.textContent=rules[0];
    p.append(node('h3','',text('rules')),notice);
    const start=button(s.enabled?text('pause'):text('start'),()=>send(s.enabled?'pause':'start'),s.enabled?'':'pc-primary');
    const sel=node('select');
    sel.setAttribute('aria-label',idleSummary(s.seconds));
    for(const x of intervals)sel.add(new Option(idleMinutes(x),x,false,s.seconds===x));
    sel.onchange=()=>send('idle',+sel.value);
    const idle=group(node('span','',idleBefore.trim()),sel);
    if(idleAfter)idle.append(node('span','',idleAfter.trim()));
    p.append(group(start,idle));
    p.append(node('h3','',text('exclude')));
    const form=node('form','pc-line');
    const input=node('input');
    input.placeholder='example.com';input.required=true;
    input.setAttribute('aria-label',text('exclude'));
    const add=node('button','',t('add'));add.type='submit';form.append(input,add);
    form.onsubmit=async e=>{
      e.preventDefault();
      const raw=input.value.trim();
      const host=trackedHost(/^https?:\/\//i.test(raw)?raw:'https://'+raw);
      if(!host){err.textContent=t('invalidUrl');return}
      if(await confirmAction({message:host+' · '+text('forget'),confirmLabel:text('exclude'),cancelLabel:t('cancel'),danger:true}))void send('block',host);
    };
    p.append(form);
    for(const host of s.blocked){
      const b=button('×',()=>send('allow',host));
      b.setAttribute('aria-label',t('deleteSite',host));
      p.append(group(node('span','pc-host',host),b));
    }
    if(s.since)p.append(button(text('clear'),async()=>{if(await confirmAction({message:text('confirm'),confirmLabel:text('clear'),cancelLabel:t('cancel'),danger:true}))void send('clear')},'pc-danger'));
    return p;
  }
  function drawUndo(){
    clearTimeout(undoTimer);
    const left=(snap.undoUntil||0)-Date.now();
    undoBar.replaceChildren(...(left>0?[node('span','',text('cleared')),button(t('undo'),()=>send('undo'),'pc-link')]:[]));
    if(left>0)undoTimer=setTimeout(drawUndo,left);
  }
  function draw(){
    const {settings:s,data,now}=snap;
    drawUndo();
    const keys=dates(now,30);
    const today=keys.at(-1);
    const list=range===1
      ? [keys[29-offset]]
      : range===7
        ? keys.slice(Math.max(0,30-offset-7),30-offset)
        : keys.slice(-range);
    const x=button('×',close,'pc-x');x.setAttribute('aria-label',t('close'));
    const config=button(settings?'‹ '+text('title'):text('config'),()=>{settings=!settings;draw()},'pc-link');
    if(!s.since || settingsOnly)settings=true;
    const full=node('a','pc-full',t('ac_open'));
    full.href='./activity.html';
    full.target='_blank';
    full.rel='noopener noreferrer';
    if(settingsOnly)head.replaceChildren(node('h2','',text('config')));
    else if(editor)head.replaceChildren();
    else {
      if(lang==='zh-CN')full.textContent='完整报告';
      if(lang==='zh-TW')full.textContent='完整報告';
      head.replaceChildren(brand,s.since?group(full,x):x);
    }
    if(versionLabel){
      foot.replaceChildren(...(s.since?[config]:[]));
      if(s.since&&!s.enabled)foot.append(node('span','pc-muted',text('paused')));
      foot.append(versionLabel);
    }else if(editor && !settingsOnly){
      foot.replaceChildren(...(s.since?[config]:[]));
      if(s.since && !s.enabled)foot.append(node('span','pc-muted',text('paused')));
      if(s.since && !settings)foot.append(full);
    }else{
      foot.replaceChildren(...(demo?[node('span','','模拟数据 · 未读取浏览记录')]:!s.enabled?[node('span','',text('paused'))]:[]));
    }
    body.replaceChildren();
    if(!s.since && !settingsOnly){body.append(onboard());return}
    if(settings){body.append(controls(s));return}
    const period=segment([[1,text('today')],[7,text('week')],[30,t('period')]],range,n=>{range=n;offset=0;draw()});
    const nav=group();
    if(range===1){
      const prev=button('‹',()=>{offset++;draw()}),next=button('›',()=>{offset--;draw()});
      prev.disabled=offset===29;next.disabled=!offset;
      nav.append(prev,node('span','',short(list[0])),next);
      if(offset)period.firstChild.setAttribute('aria-pressed','false');
    }else if(range===7){
      const maxWeekOffset=23;
      const prev=button('‹',()=>{offset=Math.min(maxWeekOffset,offset+7);draw()});
      const next=button('›',()=>{offset=Math.max(0,offset-7);draw()});
      prev.disabled=offset>=maxWeekOffset;next.disabled=!offset;
      nav.append(prev,node('span','pc-muted',short(list[0])+' – '+short(list.at(-1))),next);
      if(offset)period.children[1].setAttribute('aria-pressed','false');
    }else nav.append(node('span','pc-muted',short(list[0])+' – '+short(today)));
    body.append(group(period,nav));
    if(!s.enabled)body.append(group(node('small','',text('paused')),button(text('start'),()=>send('start'),'pc-link')));
    const backLabel=()=>{
      const prev=trail.at(-1);
      if(prev?.filter?.cat)return '‹ '+category(prev.filter.cat);
      if(prev?.filter?.host)return '‹ '+prev.filter.host;
      const topMode=prev?prev.mode:mode;
      return '‹ '+(topMode==='sites'?text('all_sites'):text('all_cats'));
    };
    const back=()=>{
      if(trail.length){
        const prev=trail.pop();
        filter=prev.filter;
        mode=prev.mode;
        all=prev.all;
        draw();
        body.scrollTop=prev.scrollTop;
        requestAnimationFrame(()=>{body.scrollTop=prev.scrollTop});
      }else{
        filter=null;
        all=false;
        draw();
      }
    };
    const scopeBar=cls=>{
      const bar=group(button(backLabel(),back,'pc-link pc-back'),node('strong','pc-host',filter.host||category(filter.cat)));
      if(cls)bar.classList.add(cls);
      return bar;
    };
    const groupBy=filter?'sites':mode;
    const a=summarize(data,list,resolve,filter,metric,groupBy);
    const isOther=item=>groupBy==='cats'&&item.cat==='other';
    const rows=a[groupBy].sort((a,b)=>(isOther(a)-isOther(b))||b[metric]-a[metric]||b.ms-a.ms);
    const keyOf=item=>item.host||item.cat;
    const nameOf=item=>item.host?item.label:category(item.cat);
    const drill=item=>{
      if(filter?.host)return;
      const keepScroll=body.scrollTop;
      trail.push({filter,mode,all,scrollTop:keepScroll});
      filter=item.host?{host:item.host}:{cat:item.cat};
      all=false;
      draw();
      body.scrollTop=keepScroll;
      requestAnimationFrame(()=>{body.scrollTop=keepScroll});
    };
    // Limit the legend, but keep every domain in the totals and ranking.
    const active=rows.filter(item=>item[metric]>0);
    const leading=active.slice(0,4);
    const colors=new Map(leading.map((item,i)=>[keyOf(item),palette[i]]));
    const remainder=palette.at(-1);
    const color=item=>colors.get(keyOf(item))||remainder;
    const totals=node('div','pc-totals');
    const span=list.filter(d=>d>=s.since).length;
    for(const [k,val] of [['time',duration(a.ms)],['visits',num.format(a.n)],['sites',num.format(a.sites.length)]]){
      const wrap=node('div'),number=node('strong','',val);
      wrap.append(node('small','',text(k)),number);totals.append(wrap);
    }
    body.append(totals);
    if(range>1 && span<range)body.append(node('small','pc-muted',text('since')+' '+short(s.since)));
    const total=a[metric];
    const avg=total/Math.max(1,span);
    const decimals=new Intl.NumberFormat(lang,{maximumFractionDigits:1});
    const formatValue=value=>metric==='ms'?duration(value):t(value===1?'visit':'visits',decimals.format(value));
    const caption=node('span','pc-muted',range>1?text('avg')+' · '+formatValue(avg):'');
    if(range>1)caption.classList.add('pc-avg-label');
    const toggle=segment([['n',text('visits')],['ms',text('time')]],metric,id=>{
      if(metric===id)return;
      metric=id;
      draw();
      body.querySelector('.pc-unit [aria-pressed=true]').focus({preventScroll:true});
    });
    toggle.classList.add('pc-unit');
    const choose=segment([['cats',text('cats')],['sites',text('sites')]],mode,id=>{
      if(mode===id)return;
      mode=id;all=false;draw();
      body.querySelector('.pc-grouping [aria-pressed=true]').focus({preventScroll:true});
    });
    choose.classList.add('pc-grouping');
    const tools=group(...(filter?[]:[choose]),toggle);
    tools.classList.add('pc-metric');
    body.append(tools);
    const chart=node('div','pc-chart'),axis=node('div','pc-axis');
    const values=a.chart.map(bar=>[...bar.values()].reduce((x,y)=>x+y,0));
    const rawPeak=Math.max(0,...values);
    const step=metric==='ms'?60000:1;
    const scale=metric==='ms'&&rawPeak<180000?1000:step;
    const tickStep=Math.max(1,Math.ceil(rawPeak/2/scale))*scale;
    const peak=rawPeak?2*tickStep:1;
    const tickLabel=v=>metric==='ms'?duration(v):num.format(v);
    for(let i=0;i<=2;i++){
      const tk=node('div','pc-tick');
      tk.style.bottom=(i*50)+'%';
      tk.append(node('span','',rawPeak?tickLabel(tickStep*i):'0'));
      chart.append(tk);
    }
    const summary=caption.textContent;
    const average=node('div','pc-average');
    average.style.bottom=Math.min(100,avg/peak*100)+'%';
    if(range>1&&total)chart.append(average);
    a.chart.forEach((b,i)=>{
      const label=range===1?i+':00':short(list[i]);
      const headline=label+' · '+formatValue(values[i]);
      const bar=button('',()=>{if(range>1){const idx=keys.indexOf(list[i]);offset=idx>=0?29-idx:list.length-1-i;range=1;draw()}else caption.textContent=headline},'pc-bar');
      const showValue=hover=>{
        caption.textContent=hover?headline:summary;
        caption.classList.toggle('pc-avg-label',!hover&&range>1);
      };
      bar.onmouseenter=bar.onfocus=()=>showValue(true);
      bar.onmouseleave=bar.onblur=()=>showValue(false);
      const pile=node('span','pc-pile');
      pile.style.height=(values[i]?Math.max(2,values[i]/peak*100):0)+'%';
      const detail=[headline];
      function stack(label,value,shade){
        if(!value)return;
        const bit=node('span');
        bit.style.background=shade;
        bit.style.flex=String(value);
        pile.append(bit);
        detail.push(label+' · '+formatValue(value));
      }
      let rest=values[i];
      for(const item of leading){
        const value=b.get(keyOf(item))||0;
        stack(item.host||nameOf(item),value,color(item));
        rest-=value;
      }
      stack('+'+(active.length-leading.length),rest,remainder);
      bar.title=filter?.host?headline:detail.join('\n');
      bar.setAttribute('aria-label',bar.title);
      bar.append(pile);chart.append(bar);
      const mark=range===7||(range===1?i%4===0:i%6===0||i===29);
      axis.append(node('span','',mark?label:''));
    });
    body.append(chart,axis);
    const legend=node('div','pc-legend');
    if(!filter?.host){
      for(const item of leading){
        const line=button('',()=>drill(item),'pc-chip');
        line.title=item.host||nameOf(item);
        const dot=node('i');dot.style.background=color(item);
        line.append(dot,node('span','',nameOf(item)));legend.append(line);
      }
      if(active.length>leading.length){
        const extra=node('span','pc-chip','+'+(active.length-leading.length));
        const dot=node('i');dot.style.background=remainder;extra.prepend(dot);legend.append(extra);
      }
    }
    legend.append(caption);body.append(legend);
    if(filter)body.append(scopeBar('pc-scope'));
    if(!a.ms && !a.n){
      body.append(node('p','pc-empty',text('empty')));
      return;
    }
    const table=node('div','pc-table');
    const limit=groupBy==='cats'?Infinity:10;
    for(const item of (all||rows.length<=limit?rows:rows.slice(0,limit))){
      const label=nameOf(item);
      const drillable=!filter?.host;
      const row=drillable?button('',()=>drill(item),'pc-row pc-row-link'):node('div','pc-row');
      const pic=node('span','pc-pic',label.slice(0,1));pic.style.background=color(item);
      if(item.host){
        const img=node('img');img.alt='';img.onload=()=>{pic.replaceChildren(img);pic.style.background='transparent'};
        img.src=icon(item.host);
      }
      const name=node('div','pc-name');
      name.append(node('b','',label));
      if(item.host)name.append(node('small','',item.host));
      const track=node('div','pc-track'),fill=node('span');
      fill.style.background=color(item);fill.style.width=item[metric]/Math.max(1,rows[0][metric])*100+'%';track.append(fill);
      const time=node('span','',duration(item.ms));
      const visits=node('span','',t(item.n===1?'visit':'visits',num.format(item.n)));
      (metric==='ms'?time:visits).className='pc-bold';
      const pct=node('small','',total?Math.round(item[metric]*100/total)+'%':'–');
      row.append(pic,name,track,time,visits,pct);
      if(drillable){
        const arrow=node('span','pc-chevron','›');
        arrow.setAttribute('aria-hidden','true');
        row.append(arrow);
      }
      table.append(row);
    }
    body.append(table);
    if(rows.length>limit)body.append(button(all?'⌃ '+text('less'):text('more')+' ('+rows.length+')',()=>{const keep=body.scrollTop;all=!all;draw();body.scrollTop=keep},'pc-more'));
    if(filter?.host){
      const bottomBar=group(button(text('exclude'),async()=>{if(await confirmAction({message:filter.host+' · '+text('forget'),confirmLabel:text('exclude'),cancelLabel:t('cancel'),danger:true}))void send('block',filter.host)},'pc-danger'));
      bottomBar.classList.add('pc-table-foot');
      body.append(bottomBar);
    }
  }
  return {duration,openStats,refresh};
}
