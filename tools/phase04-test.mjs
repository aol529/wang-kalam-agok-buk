import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const raw=fs.readFileSync(new URL('../js/planner.js',import.meta.url),'utf8');
const nodes={}, events={}, writes=[];
const $=id=>nodes[id] ||= {querySelectorAll:()=>[],classList:{add(){},remove(){}},showModal(){this.open=true},close(){this.open=false}};
$('task-form').elements={titleText:{},blockName:{},reminder:{}};
const pad=n=>String(n).padStart(2,'0');
const isoDate=(d=new Date(2028,1,10))=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
const parseDate=d=>new Date(d+'T00:00:00');
const addDays=(s,n)=>{const d=parseDate(s);d.setDate(d.getDate()+n);return isoDate(d)};
let section;
const WK={$,esc:s=>String(s).replaceAll('<','&lt;'),isoDate,parseDate,addDays,fmtDate:d=>d,user:{id:'user'},
  F:{ROUTINE:[{block:'Work',time:'09:00–12:00'}],OTHER_BLOCK:'Other',TRAINING:[]},
  section:s=>section=s,toast:()=>{},db:{
    from:()=>({select:()=>({gte:()=>({lte:()=>({data:[]})})})}),
    rpc:async(name,p)=>{writes.push(p);return {data:[{id:'r',plan_revision:p.p_revision+1}]}}
  }};
const target={addEventListener:(k,f)=>events[k]=f,querySelectorAll:()=>[]};
const context={WK,window:target,document:target,setTimeout,clearTimeout,sessionStorage:{},Date};
vm.runInNewContext(raw.replace('  function render(){','  WK.test={shiftMonth,monthDays,ordered,carry,editTask,go}; function render(){'),context);
const {shiftMonth,monthDays,ordered,carry,editTask,go}=WK.test;
assert.equal(shiftMonth('2028-01-31',1),'2028-02-29');
assert.equal(shiftMonth('2027-03-31',-1),'2027-02-28');
assert.equal(shiftMonth('2026-12-30',1),'2027-01-30');
assert.equal(monthDays('2028-02-22').length,29);
assert.equal(monthDays('2027-03-22').length,31);
const tasks=[{id:'a',done:true},{id:'b',remind:'20:30'},{id:'c',remind:'08:00',frog:true,goal_id:'goal'},{id:'d',remind:'08:00'}];
assert.equal(ordered(tasks).map(i=>i.id).join(''),'cdba');
assert.equal(tasks[0].id,'a');
const copied=carry(tasks);
assert.equal(copied.length,3);
assert.ok(copied.every(i=>!i.remind&&!i.done&&!tasks.some(t=>t.id===i.id)));
assert.equal(copied[1].goal_id,'goal');
await section.load();section.render();
$('month-view').onclick();
await new Promise(r=>setTimeout(r,0));
assert.equal($('plan-week').innerHTML.match(/data-d=/g).length,29);
assert.match($('month-note').textContent,/0 of 0/);
$('plan-create').onclick();
const form=$('task-form'), fields=form.elements;
fields.titleText.value='First task';fields.blockName.value='Work';fields.reminder.value='10:30';
form.onsubmit({preventDefault(){}});
const p=WK.planFor(isoDate()), task=p.items[0];
assert.equal(task.remind,'10:30');
assert.match($('month-note').textContent,/0 of 1/);
task.goal_id='goal';task.frog=true;
$('agenda-view').onclick();
assert.match($('plan-blocks').innerHTML,/10:30 · Work/);
editTask(p,task);
fields.blockName.value='Other';fields.reminder.value='';
form.onsubmit({preventDefault(){}});
assert.equal(task.block,'Other');assert.equal(task.remind,undefined);
assert.ok(task.frog && task.goal_id==='goal');
await go('2028-03-10');
await new Promise(r=>setTimeout(r,10));
assert.equal(writes.at(-1).p_date,'2028-02-10');
assert.equal(writes.at(-1).p_items[0].block,'Other');
console.log('Passed month boundaries, leap years, agenda sorting, carry-over, task creation, scheduling, clearing, metadata and date-specific save.');
