/* A separate, read-only history request keeps the weekly review available offline or on old schemas. */
(function(){
  const {esc}=WK;
  function dates(week,today){
    const sunday=WK.addDays(week,6);
    const end=sunday<today?sunday:WK.addDays(today,-1);
    return Array.from({length:28},(_,i)=>WK.addDays(end,i-27));
  }
  function stats(marks){
    let current=0,best=0;
    for(const hit of marks){current=hit?current+1:0;best=Math.max(best,current);}
    const before=marks.slice(0,14).filter(Boolean).length,recent=marks.slice(14).filter(Boolean).length;
    return {current,best,before,recent,total:before+recent,restart:!marks[26]&&!marks[27]};
  }
  function draft(h){
    return {title:'Habit review · '+h.name,body:[
      h.start+' – '+h.end+' · '+h.total+'/28 check-ins',
      'What made this habit easier or harder?',
      'After I __________, I will __________.',
      'What is the smallest version I can repeat tomorrow?'
    ].join('\n\n')};
  }
  async function load(days){
    const [plans,ticks]=await Promise.all([
      WK.db.from('day_plans').select('plan_date,habits').gte('plan_date',days[0]).lte('plan_date',days[27]),
      WK.db.from('routine_ticks').select('period,item').in('period',days.map(d=>'day:'+d))
    ]);
    if(plans.error||ticks.error) throw plans.error||ticks.error;
    const habits=new Map(plans.data.map(p=>[p.plan_date,new Set(p.habits||[])]));
    const home=new Set(ticks.data.map(t=>t.period+'|'+t.item));
    return [WK.F.CONSCIENCE,WK.SYS.HOME[0].items].flatMap((names,i)=>names.map(name=>{
      const marks=days.map(d=>i?home.has('day:'+d+'|'+name):!!habits.get(d)?.has(name));
      return {name,group:i?'Home':'Clear conscience',start:days[0],end:days[27],...stats(marks)};
    }));
  }
  function bind(root,week,today){
    const days=dates(week,today);
    const button=root.querySelector('button'),body=root.querySelector('div');
    let rows,filter='All';
    function draw(){
      const list=rows.filter(h=>filter==='All'||h.group===filter||(filter==='Restart'&&h.restart));
      body.innerHTML=`<p>${days[0]} – ${days[27]}</p>
        <p class="muted small">Only recorded daily check-ins count. Streaks stop at 28 days. Restart shows two days without a check-in at the end of this period.</p>
        <div class="cons-filters">${['All','Clear conscience','Home','Restart'].map(f=>`<button type="button" class="btn small" data-filter="${f}" aria-pressed="${filter===f}">${f}</button>`).join('')}</div>
        <p role="status">${list.length?list.filter(h=>h.restart).length+' of '+list.length+' habits without a check-in on the last two days.':'No habits in this selection.'}</p>
        <div class="cons-list">${list.map((h,i)=>`<article><small>${h.group} · ${h.total}/28</small>
          <h3>${esc(h.name)}</h3><progress value="${h.total}" max="28" aria-label="Days checked"></progress>
          <p>Latest 14 days · ${h.recent}/14<br>Previous 14 days · ${h.before}/14</p>
          <p>Ending streak · ${h.current} days<br>Best streak · ${h.best} days</p>
          <button type="button" class="btn small" data-draft="${i}">Plan a habit</button></article>`).join('')}</div>`;
      body.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;draw();});
      body.querySelectorAll('[data-draft]').forEach(b=>b.onclick=()=>WK.openNewEntry(draft(list[b.dataset.draft])));
    }
    button.onclick=async()=>{
      if(!body.hidden&&rows){body.hidden=true;button.textContent='Show 28 days';button.setAttribute('aria-expanded','false');return;}
      body.hidden=false;button.setAttribute('aria-expanded','true');button.textContent='Hide history';
      if(!rows){
        button.disabled=true;body.textContent='Loading check-ins…';
        try{rows=await load(days);}
        catch{body.textContent='Could not load history. Check your connection and routine setup.';button.textContent='Retry';return;}
        finally{button.disabled=false;}
      }
      draw();
    };
  }
  WK.consistency={dates,stats,draft,load,bind};
})();
