import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = name => fs.readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8');
const delay = ms => new Promise(r=>setTimeout(r,ms));
const monday = '2026-12-21', tuesday = '2026-12-22';
const calls = [], messages = [], events = {};
let section, fail = false, conflict = false;
const storage = Object.create({
  getItem(k){return this[k]}, setItem(k,v){this[k]=v}, removeItem(k){delete this[k]}
});
const WK = {
  user:{id:'one'}, section:s=>section=s, isoDate:()=>monday,
  parseDate:d=>new Date(d+'T12:00:00'), addDays:(d,i)=>new Date(Date.parse(d)+86400000*i).toISOString().slice(0,10),
  $:()=>null, F:{}, toast:t=>messages.push(t),
  db:{
    from:()=>({select:()=>({gte:()=>({lte:()=>({data:[]})})})}),
    async rpc(name,p){
      assert.equal(name,'wkab_save_plan');
      calls.push(p);
      await delay(20);
      if(fail) return {error:Error('offline')};
      return {data:[{id:'row',plan_date:p.p_date,items:p.p_items,intention:conflict?'remote':p.p_intention,
        review:p.p_review,plan_revision:p.p_revision+1,conflicted:conflict}]};
    }
  }
};
const target={addEventListener:(e,f)=>events[e]=f};
const context = {WK,sessionStorage:storage,window:target,document:target,setTimeout,clearTimeout};
vm.runInNewContext(read('planner').replace('  function saveSoon(p){','  WK.edit = saveSoon; function saveSoon(p){'),context);
await section.load();
function edit(d,text){const p=WK.planFor(d); p.intention=text; WK.edit(p)}
edit(monday,'m');await delay(100);edit(tuesday,'t');await delay(700);
assert.deepEqual(calls.map(p=>p.p_date),[monday,tuesday]);
assert.equal(Object.keys(storage).length,0);
edit(monday,'one'); events.pagehide(); await delay(5); edit(monday,'two'); events.pagehide(); await delay(100);
assert.deepEqual(calls.slice(-2).map(p=>p.p_revision),[1,2]);
assert.equal(calls.at(-1).p_intention,'two');
fail=true;edit(tuesday,'pending');events.online();await delay(60);
assert.equal(Object.keys(storage).length,1);
section.reset(); WK.user.id='two';await section.load();
assert.equal(WK.planFor(tuesday).intention,'');
section.reset(); WK.user.id='one';fail=false;await section.load();await delay(60);
assert.equal(WK.planFor(tuesday).intention,'pending');assert.equal(Object.keys(storage).length,0);
conflict=true;edit(tuesday,'mine');events.online();await delay(60);
assert.equal(WK.planFor(tuesday).intention,'remote');assert.match(messages.at(-1),/Planner recovery/);
const goals=[{id:'a',saving_account_id:'s',target_amount:40000},{id:'b',saving_account_id:'s',target_amount:50000}];
WK.moneyAccounts=()=>[{id:'s',balance:50000}];
vm.runInNewContext(read("finance"),{WK});
const saving=vm.runInNewContext('('+read('vision').match(/function savingHtml[^]*?\n  }/)[0]+')',{WK,goals,paces:{}});
for(const g of goals) assert.doesNotMatch(saving(g),/reached|100%/);
goals.pop();assert.match(saving(goals[0]),/reached/);
console.log('Passed: independent days, save order, pending drafts, user separation, reload, conflict response, shared and single savings.');
