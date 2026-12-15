import { test } from 'node:test';
import assert from 'node:assert/strict';
import {dates,trackedHost,slices,nextAnchor,addSlice,summarize} from './clock.mjs';
const at=new Date(2026,11,12,23,59,59,500).getTime(),host='github.com';
const init=nextAnchor(null,at,1,host);
test('host canonicalization and excluded subdomains, no credentials or path',()=>{
  assert.equal(trackedHost('https://www.github.com/a/b?q=hello#foo'),host);
  for(const url of ['http://localhost/','http://10.0.1.1','file:///home','chrome://history','https://accounts.google.com','https://u:p@github.com','https://admin.site.com','http://private.lan','https://docs.github.com/path'])assert.equal(trackedHost(url,[host]),null);
  assert.equal(trackedHost('https://notgithub.com',[host]),'notgithub.com');
});
test('brief stays discarded even across multiple state changes',()=>{
  const a=nextAnchor(init,at+300,1,host);
  assert.equal(a.at,at);assert.deepEqual(slices(a,at+999),[]);
  assert.equal(slices(a,at+1000).reduce((n,v)=>n+v.ms,0),1000);
});
test('midnight split counts only one visit',()=>{
  const rows=slices(init,at+2000);
  assert.deepEqual(rows.map(r=>[r.date,r.hour,r.ms,r.n]),[['2026-12-12',23,500,1],['2026-12-13',0,1500,0]]);
});
test('same tab stays once, new tab or focus break counts again',()=>{
 const a=nextAnchor(init,at+2000,1,host);
 assert.equal(slices(a,at+3000)[0].n,0);
 assert.ok(nextAnchor(a,at+4000,2,host).fresh);
 assert.ok(nextAnchor(a,at+4000,1,'notion.so').fresh);
 assert.equal(nextAnchor(a,at+4000,1,null),null);
});
test('suspend, backwards clock and long event gaps never backfill',()=>{
 for(const ms of [-1,0,90001,86400000])assert.deepEqual(slices(init,at+ms),[]);
 assert.ok(nextAnchor(init,at+90001,1,host).fresh);
});
test('retention follows local dates',()=>{
 const d=dates(at);assert.equal(d[0],'2025-12-13');assert.equal(d.at(-1),'2026-12-12');assert.equal(d.length,365);
});
test('totals agree at site, category and chart levels; no page identifiers',()=>{
 const day={};const rows=[[host,3000],['linear.app',2000],['notion.so',1200]];
 for (const [h,ms] of rows)addSlice(day,{host:h,hour:15,n:1,ms});
 const cat=h=>({label:h,cat:h==='notion.so'?'work':'dev'});
 const r=f=>summarize({today:day},['today'],cat,f);
 assert.equal(r().ms,6200);assert.equal(r().n,3);assert.equal(r().sites.length,3);assert.equal(r().cats.length,2);
 assert.equal(r().chart.length,24);assert.equal(r().chart[15].get('dev'),5000);
 assert.equal(r({cat:'dev'}).ms,5000);assert.equal(r({host}).ms,3000);
});

test('hourly and daily chart metrics match filtered visits, including continued sessions',()=>{
 const data={a:{one:{8:[60000,1],9:[90000,0]},two:{8:[10000,3]}},b:{one:{9:[9000,2]}}};
 const resolve=host=>({cat:host==='one'?'dev':'news'});
 const day=summarize(data,['a'],resolve,null,'n');
 assert.equal(day.chart[8].get('news'),3);
 assert.equal(day.chart[9].get('dev'),0);
 assert.equal(day.n,4);
 for(const filter of [{host:'one'},{cat:'dev'}]){
   const visits=summarize(data,['a','b'],resolve,filter,'n');
   assert.deepEqual(visits.chart.map(x=>x.get('dev')),[1,2]);
   assert.equal(visits.n,3);
   assert.equal(summarize(data,['a','b'],resolve,filter).chart[0].get('dev'),150000);
 }
});

test('domains sharing a category stay distinct by hour and day for both metrics',()=>{
 const data={a:{one:{8:[3000,1]},two:{8:[1000,4]}},b:{one:{9:[2000,2]}}};
 const resolve=()=>({cat:'dev'});
 for(const [metric,x,y] of [['ms',3000,1000],['n',1,4]]){
  for(const days of [['a'],['a','b']]){
   const bar=mode=>summarize(data,days,resolve,null,metric,mode).chart[days.length===1?8:0];
   assert.deepEqual([...bar('sites')],[['one',x],['two',y]]);
   assert.deepEqual([...bar('cats')],[['dev',x+y]]);
  }
 }
});
