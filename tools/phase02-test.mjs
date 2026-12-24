import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = file => fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
const html=read('index.html');
const ids=[...html.matchAll(/id="section-([\w-]+)"/g)].map(m=>m[1]);
const registrations=[...html.matchAll(/src="(js\/[\w-]+\.js)/g)].flatMap(m =>
  [...read(m[1]).matchAll(/WK\.section\(\{\s*name: '([\w-]+)', label: '([^']+)'/g)]
    .map(([,name,label])=>({name,label})));
assert.deepEqual(registrations.map(r=>r.name).sort(),ids.sort());
const stub = () => ({classList:{remove(){}},querySelector:()=>({style:{}}),querySelectorAll:()=>[],setAttribute(){},style:{}});
const elements = Object.fromEntries(['nav','nav-sheet','dock','family-tabs','sections-open','explore-life',...ids.map(n=>'section-'+n)].map(n=>[n,stub()]));
const WK={icon:()=>''};
const context={WK,window:{addEventListener(){},scrollTo(){}},document:{
  getElementById:id=>elements[id],addEventListener(){},querySelectorAll:()=>[]
},setTimeout(){}};
vm.runInNewContext(read('js/core.js'),context);
registrations.forEach(s=>WK.section(s));
WK.setMenu(null);
const buttons = id => [...elements[id].innerHTML.matchAll(/data-section="([^"]+)"/g)].map(m=>m[1]);
const roots=['today','planner','money','journal','home'];
for (const id of ['nav','dock']) assert.deepEqual(buttons(id),roots);
assert.deepEqual(buttons('nav-sheet').sort(),ids);
for (const id of ids){
  WK.show(id);
  assert.deepEqual(ids.filter(n=>!elements['section-'+n].hidden),[id]);
}
for (const [key,expected] of Object.entries({vision:['planner','vision','review','systems'],food:['home','food','legacy','hunt','links'],shopping:['money','budget','wishlist','shopping']})){
  WK.show(key);
  assert.deepEqual([...elements['family-tabs'].innerHTML.matchAll(/data-tab="(\w+)"/g)].map(m=>m[1]),expected);
}
WK.setMenu({groups:[{name:'Old',items:['today','planner','journal','vision','planner']}],hidden:['planner','home','today','cms']});
assert.deepEqual(buttons('dock'),['today','vision','money','journal','food']);
assert.deepEqual(buttons('nav-sheet').sort(),ids.filter(n=>!['planner','home'].includes(n)));
assert.equal(WK.menuGroups(true)[0].items.length,ids.length);
WK.setMenu(null);
assert.deepEqual(buttons('dock'),roots);
console.log('Passed navigation model for '+ids.length+' sections, both menus, subpages, saved menu visibility and reset.');
