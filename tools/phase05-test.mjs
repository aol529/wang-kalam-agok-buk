import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const read = n => fs.readFileSync(new URL('../js/'+n+'.js',import.meta.url),'utf8');
const WK={};
vm.runInNewContext(read('finance'),{WK});
const {pool,cashflow}=WK.finance;
const account={id:'bank',name:'M-Shwari',balance:50000};
const goals=[{id:'a',title:'Laptop',target_amount:40000,saving_account_id:'bank'},
  {id:'b',title:'Bike',target_amount:50000,saving_account_id:'bank'}];
assert.equal(pool(account,goals).reserved,0);
assert.equal(pool(account,[goals[0]]).reserved,40000);
goals[0].allocated_amount=30000;goals[1].allocated_amount=15000;
const summary=pool(account,goals);
assert.equal(summary.reserved,45000);
assert.equal(summary.free,5000);
assert.equal(pool({...account,balance:35000},goals).short,10000);
assert.equal(pool({...account,balance:-5},goals).free,0);
assert.equal(pool(account,[goals[0],{...goals[1],done:true}]).reserved,30000);
assert.equal(pool(account,[{...goals[0],allocated_amount:0}]).reserved,0);
assert.equal(pool({...account,id:'x'},goals).shares.length,0);
const month='2026-12';
const bills=[{id:'rent',monthly:true,amount:20000},{id:'gas',monthly:true,amount:1000,paid:[month]},
  {id:'unknown',monthly:true,amount:null},{id:'one',monthly:false,amount:4500}];
const lines=[{kind:'income',amount:60000,fee:20},{kind:'expense',budget_item_id:'rent',amount:5000,fee:15},
  {kind:'transfer',amount:10000,fee:25},{kind:'income',amount:65000,fee:30,source:'adjust'}];
assert.deepEqual({...cashflow(lines,bills,month)},{net:54940,remaining:15000,after:39940,unknown:1});
assert.equal(cashflow([...lines,{kind:'expense',budget_item_id:'rent',amount:15000}],bills,month).remaining,0);
assert.equal(cashflow([{kind:'expense',amount:20.25,fee:0.1}],[],month).after,-20.35);
const context={WK,goals,paces:{},esc:String};
WK.moneyAccounts=()=>[account];
const saving=vm.runInNewContext('('+read('vision').match(/function savingHtml[^]*?\n  }/)[0]+')',context);
assert.match(saving(goals[0]),/75%/);assert.match(saving(goals[1]),/30%/);
WK.moneyAccounts=()=>[{...account,balance:100}];
assert.match(saving(goals[0]),/exceed/);
WK.isoDate=()=>month+'-01';WK.goals=()=>goals;WK.budgetItems=()=>bills;
const dashboard=vm.runInNewContext('('+read('money').match(/function financePanels[^]*?\n  }/)[0]+')',
  {...context,month,loadedMonth:month,book:'all',txs:lines,inBook:()=>true,balances:{bank:{}},
   monthName:String,kes:x=>'KES '+x,liveAccounts:()=>[account],balanceOf:a=>a.balance});
assert.match(dashboard(),/KES 39940/);assert.match(dashboard(),/KES 5000 unallocated/);
console.log('Passed savings, shared balances, zero, release, shortfall, fee and transfer treatment, split bills, dashboard and Vision rendering.');
