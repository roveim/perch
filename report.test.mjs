import test from 'node:test';
import assert from 'node:assert/strict';
import {windowFor,csvFor} from './report.mjs';
test('local week starts Monday; previous week crosses year',()=>{
 const now=new Date(2027,0,4,15);
 assert.deepEqual(windowFor(now,'2026-12-23','week').keys,['2027-01-04']);
 assert.equal(windowFor(now,'2026-12-23','last').keys[0],'2026-12-28');
 assert.deepEqual(windowFor(now,'2027-01-03','today').previous,['2027-01-03']);
});
test('month and comparison stay within 365 days and tracking start',()=>{
 const now=new Date(2026,11,31,16);
 const m=windowFor(now,'2026-10-01','month');
 assert.equal(m.keys.length,31);assert(!m.partial);
 // The 31st compares with the whole previous calendar month, which here has 30 days.
 assert.equal(m.previous.length,30);assert.equal(m.previous[0],'2026-11-01');assert.equal(m.previous.at(-1),'2026-11-30');
 const limited=windowFor(now,"2026-12-02","month");
 assert.equal(limited.keys.length,30);assert(limited.partial);assert.equal(limited.previous.length,0);
 assert.equal(windowFor(now,'2026-12-29','seven').keys.length,3);
 assert.equal(windowFor(now,'2026-12-31','yesterday').keys.length,0);
 assert.equal(windowFor(now,null,'all').keys.length,0);
});
test('filtered CSV preserves precision, escapes categories and protects spreadsheet formulas',()=>{
 const csv=csvFor({day:{a:{0:[1450,1],1:[1000,0]},b:{0:[8000,2]}}},['day'],()=>({cat:'id'}),()=>' =X,"Y"',{host:'a'});
 assert(csv.startsWith('\uFEFF'));assert(csv.includes("' =X,"));assert(csv.includes('""Y""'));assert(csv.includes(',1,2.45'));assert(!csv.includes('"b"'));
});
