import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
let now=Date.parse('2026-12-21T23:30:00Z'),tick;
const cache=new Map(),fields={};
class Clock extends Date {
  constructor(...args){super(...(args.length?args:[now]));}
  static now(){return now;}
}
const WK={user:{id:'a'},refresh(){},toast(){},store(k,v){if(v===undefined)return cache.get(k);cache.set(k,v);},
  isoDate:(d=new Clock())=>d.toISOString().slice(0,10),fmtDate:x=>x,
  addDays:(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10),
  esc:s=>String(s).replaceAll('<','&lt;'),planFor:()=>({items:[{id:'x',text:'<read>'},{id:'y',text:'Done',done:true}]})};
function boot(){
  const ctx=vm.createContext({WK,Date:Clock,window:{addEventListener(){}},document:{getElementById(){}},setInterval:f=>tick=f});
  vm.runInContext(fs.readFileSync(new URL('../js/focus.js',import.meta.url),'utf8'),ctx);
  WK.focus.panel();
  WK.focus.bind({querySelectorAll:()=>[],querySelector:id=>fields[id]??={}});
}
const get=()=>JSON.parse(cache.get('wk_focus9_'+WK.user.id));
const click=name=>fields['#focus-'+name].onclick();
cache.set('wk_focus_rounds',JSON.stringify({date:'2026-12-21',n:3}));
boot();
assert.match(WK.focus.panel(),/75 of 100/);
assert.doesNotMatch(WK.focus.panel(),/<read>|Done/);
fields['#ft-task'].onchange({target:{value:'x'}});
fields['#ft-target'].onchange({target:{value:'6'}});
click('go');now+=60000;click('go');
assert.equal(get().left,1440000);
now+=60000;click('go');boot();
assert.equal(get().task,'x');assert.equal(get().target,6);
now+=3600000;tick();tick();
assert.equal(get().history['2026-12-21'],4);
assert.equal(get().mode,'long');
assert.match(WK.focus.panel(),/Last 7 days · 100 min/);
click('go');now+=900000;tick();
assert.equal(get().mode,'focus');
click('go');click('reset');click('skip');
assert.equal(get().history['2026-12-22'],undefined);
click('skip');click('go');now+=1500000;tick();
assert.equal(get().mode,'short');
assert.equal(get().history['2026-12-22'],1);
WK.user={id:'b'};boot();assert.deepEqual(get().history,{});assert.equal(get().task,'');
WK.user={id:'a'};boot();assert.match(WK.focus.panel(),/125 min/);
console.log('Passed pause, reload, end date, break cycle, skip, reset, task, daily target and account separation.');
