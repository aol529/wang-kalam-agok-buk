import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const WK={},ctx=vm.createContext({WK,window:{WK},document:{addEventListener(){}},setTimeout(){},console});
for(const name of ['core','framework','systems-data','consistency']){
  vm.runInContext(fs.readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),ctx);
}
const c=WK.consistency;
const days=c.dates('2024-03-04','2024-03-04');
assert.equal(days.length,28);
assert.equal(days[0],'2024-02-05');
assert.equal(days[27],'2024-03-03');
assert.ok(days.includes('2024-02-29'));
assert.equal(c.dates('2024-02-12','2024-03-07').at(-1),'2024-02-18');
assert.equal(c.dates('2024-03-04','2024-03-07').at(-1),'2024-03-06');
assert.equal(c.stats(days.map(()=>true)).current,28);
assert.equal(c.stats(days.map(()=>false)).restart,true);
const s=c.stats(days.map((_,i)=>i<5||i>=25));
assert.deepEqual({...s},{current:3,best:5,before:5,recent:3,total:8,restart:false});
let offline=true;
const item=WK.SYS.HOME[0].items[0],name=WK.F.CONSCIENCE[0];
WK.db={from:()=>({select(){return this},gte(){return this},lte(){return {data:[{plan_date:days[27],habits:[name,name]}]}},
  in(_,periods){assert.equal(periods.length,28);return offline?{error:Error('offline')}:{data:[{period:'day:'+days[4],item},{period:'day:'+days[4],item}]}}})};
await assert.rejects(c.load(days),/offline/);
const button={setAttribute(){}},body={hidden:true,querySelectorAll(){return []}};
c.bind({querySelector:q=>q==='button'?button:body},'2024-03-04','2024-03-04');
await button.onclick();
assert.equal(button.textContent,'Retry');
offline=false;
await button.onclick();
assert.match(body.innerHTML,/Plan a habit/);
const rows=await c.load(days);
assert.equal(rows.find(h=>h.name===name).current,1);
assert.equal(rows.find(h=>h.name===item).total,1);
assert.match(c.draft(rows[0]).body,/1\/28 check-ins/);
console.log('Passed 28-day dates, streaks, split periods, duplicate ticks, retry and habit drafts.');
