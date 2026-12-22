import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const WK={},ctx=vm.createContext({WK,window:{WK},document:{addEventListener(){}},setTimeout(){},console});
for(const f of ['core','framework','systems-data','consistency','health','progress-report']){
  vm.runInContext(fs.readFileSync(new URL('../js/'+f+'.js',import.meta.url),'utf8'),ctx);
}
const r=WK.progressReport,days=WK.consistency.dates('2024-03-04','2024-03-04');
const plans=[
  {plan_date:days[20],items:[{done:true},{done:false}]},
  {plan_date:days[21],items:[{done:true}],habits:['A','A']},
  {plan_date:days[27],items:[{done:true},{done:false}],habits:[]}
];
const row=(i,title,body='')=>({kind:'journal',entry_date:days[i],title,body});
const entries=[row(21,'Notes'),row(21,'More'),row(22,'Planner recovery · 2024-02-27'),
  {...row(23,'Dear'),kind:'letter'},row(27,'Daily health log','Training (min) = 0\nSleep (h) = 7'),
  row(20,'Daily health log','Training (min) = 60\nSleep (h) = 7.5')];
const groups=r.build(days,plans,new Set(['day:'+days[27]+'|B']),entries,['A'],['B']);
assert.equal(groups[0].start,'2024-02-05');
assert.equal(groups[3].end,'2024-03-03');
assert.deepEqual([...groups[3].values],[67,2,1,0,7,null]);
assert.equal(groups[0].values[0],null);
assert.equal(groups[3].notes[0],'2/3 tasks');
assert.equal(r.change(groups,0),'+17 percentage points');
assert.equal(r.change(groups,3),'-60');
assert.equal(r.change(groups,4),'-0.5');
assert.equal(r.change(groups,5),'No comparison');
assert.equal(r.draft(groups).title,'Progress report · 2024-03-03');
assert.doesNotMatch(r.draft(groups).body,/NaN|undefined|Dear/);
WK.journalReady=()=>false;
await assert.rejects(r.load(days));
WK.journalReady=()=>true;WK.entries=()=>entries;
let offline=true,draft;
WK.db={from:()=>({select(){return this},gte(){return this},lte:()=>({data:plans}),in:()=>offline?{error:Error('offline')}:{data:[]}})};
const toggle={setAttribute(){}},chart={},save={},tab={dataset:{metric:'4'},setAttribute(){}};
const body={hidden:true,querySelectorAll:()=>[tab],querySelector:()=>save};
const root={isConnected:true,querySelector:s=>s==='button'?toggle:s==='div'?body:chart};
WK.openNewEntry=d=>draft=d;
r.bind(root,'2024-03-04','2024-03-04');
await toggle.onclick();assert.equal(toggle.textContent,'Retry');
offline=false;await toggle.onclick();assert.match(chart.innerHTML,/2\/3 tasks/);
tab.onclick();assert.match(chart.innerHTML,/Sleep/);
assert.equal((chart.innerHTML.match(/<progress/g)||[]).length,2);
save.onclick();assert.match(draft.body,/2024-02-05/);
console.log('Passed progress windows, task weighting, check-ins, writing dates, missing values, chart switching, retry and report draft.');
