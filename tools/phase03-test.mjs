import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const read = n=>fs.readFileSync(new URL('../js/'+n+'.js',import.meta.url),'utf8');
const nodes = {};
function $(id){
  return nodes[id] ||= {querySelectorAll:()=>[],hidden:false,contains:()=>false};
}
const panel={panel:()=>'',bind(){}};
const sections={};
let hour=10, tick, fail=false, date='2026-12-21';
class Clock extends Date {
  constructor(...args){super(...(args.length?args:[date+'T'+String(hour).padStart(2,'0')+':00:00']));}
}
const writes=[];
const WK={
  $, user:{id:'user'},section:s=>sections[s.name]=s,store:()=>null,
  timers:panel,focus:panel,routine:{...panel,load:async()=>{}},
  esc:x=>String(x).replaceAll('<','&lt;'),fmtDate:()=>date,isoDate:()=>date,
  parseDate:d=>new Date(d+'T12:00:00'),addDays:(d,i)=>new Date(Date.parse(d)+i*86400000).toISOString().slice(0,10),
  F:{ROUTINE:[{block:'Work',time:'09:00–11:00'}],CONSCIENCE:['One'],CATEGORIES:[]},
  dues:()=>[{text:'Test bill',go:'budget',late:true}],toast(){},
  db:{from:()=>({select:()=>({gte:()=>({lte:()=>({data:[]})})})}),
    rpc:async(name,p)=>{writes.push(p);return fail?{error:Error('offline')}:{data:[{id:'row',plan_revision:p.p_revision+1}]}}}
};
const scope=vm.createContext({WK,window:{addEventListener(){}},document:{addEventListener(){}},Date:Clock,
  navigator:{onLine:true},setInterval:f=>tick=f,setTimeout,clearTimeout,
  sessionStorage:{getItem(){},setItem(){},removeItem(){}}});
vm.runInContext(read('planner'),scope);
vm.runInContext(read('today').replace('  function render(){','  WK.agenda=agenda; function render(){'),scope);
await sections.planner.load();
const draw=()=>{ sections.today.render();return $('section-today').innerHTML; };
const plan=WK.planFor(date);
assert.match(draw(),/What matters most/);
plan.items=[{id:'a',text:'Later',remind:'14:00'},{id:'b',text:'Work now',block:'Work'},
  {id:'c',text:'Reminder',remind:'09:30'},{id:'d',text:'<priority>',frog:true}];
assert.match(draw(),/Good morning.*[\s\S]*&lt;priority>/);
assert.match(draw(),/1 overdue/);
assert.match(draw(),/Now · Work/);
const complete=()=>$('day-complete').onclick({currentTarget:{}});
await complete();
assert.equal(writes[0].p_items[3].done,true);
assert.match(draw(),/25%/);
assert.match(draw(),/<h1>Reminder/);
await complete();
assert.match(draw(),/<h1>Work now/);
fail=true;await complete();assert.match(draw(),/Plan pending/);
assert.match(draw(),/<h1>Later/);
hour=12;tick();assert.match($('section-today').innerHTML,/Good afternoon/);
hour=17;tick();assert.match($('section-today').innerHTML,/Good evening/);
plan.items.forEach(i=>i.done=true);
assert.match(draw(),/All tasks done/);
for(const [time,now,yes] of [['22:00-06:00',60,true],['09:00–11:00',660,false],['2½ hrs',0,false],['Evening',1100,false],['25:00-28:00',100,false]]){
  assert.equal(!!WK.agenda([],[{time}],now).active,yes);
}
console.log('Passed Today rendering and planner integration with simulated clocks, reminders, overnight ranges, late bills, task completion, offline failure and progress.');
