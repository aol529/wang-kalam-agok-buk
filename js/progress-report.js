(function(){
  const labels=['Tasks completed (%)','Habit check-ins','Writing days','Training (min)','Sleep (h/day)','Protein (g/day)'];
  const show=n=>n==null?'—':String(n);
  const fixed=[100,null,7,null,null,null];
  function build(days,plans,ticks,entries,personal,home){
    const groups=Array.from({length:4},(_,i)=>{
      const dates=days.slice(i*7,i*7+7),start=dates[0],end=dates[6];
      const rows=plans.filter(p=>dates.includes(p.plan_date)),tasks=rows.flatMap(p=>p.items||[]);
      const completed=tasks.filter(t=>t.done).length;
      const hits=rows.reduce((n,p)=>n+personal.filter(h=>p.habits?.includes(h)).length,0)+
        dates.reduce((n,d)=>n+home.filter(h=>ticks.has('day:'+d+'|'+h)).length,0);
      const writing=new Set(entries.filter(e=>dates.includes(e.entry_date)&&e.kind==='journal'&&
        !/^(?:Planner recovery · \d{4}-\d\d-\d\d|Daily health log|Progress report · \d{4}-\d\d-\d\d)$/.test(e.title||'')).map(e=>e.entry_date)).size;
      const health=WK.health.week(entries,end).stats;
      return {start,end,values:[tasks.length?Math.round(100*completed/tasks.length):null,hits,writing,...[0,1,4].map(k=>health[k].value)],
        notes:[completed+'/'+tasks.length+' tasks','recorded','of 7 days',...[0,1,4].map(k=>health[k].count+' logged days')]};
    });
    return groups;
  }
  function change(groups,i){
    const a=groups[2].values[i],b=groups[3].values[i];
    if(a==null||b==null)return 'No comparison';
    const diff=Math.round((b-a)*100)/100;
    return diff===0?'Unchanged':(diff>0?'+':'')+diff+(i===0?' percentage points':'');
  }
  function draft(groups){
    return {title:'Progress report · '+groups[3].end,body:[
      groups[0].start+' to '+groups[3].end+' · oldest to newest',
      ...groups.map(g=>g.start+' – '+g.end+'\n'+labels.map((label,i)=>label+' · '+show(g.values[i])+' ('+g.notes[i]+')').join('\n')),
      'Which change matters most to me?', 'What will I do differently next week?'
    ].join('\n\n')};
  }
  async function load(days){
    if(!WK.journalReady())throw Error('Journal unavailable');
    const [plans,ticks]=await Promise.all([
      WK.db.from('day_plans').select('plan_date,items,habits').gte('plan_date',days[0]).lte('plan_date',days[27]),
      WK.db.from('routine_ticks').select('period,item').in('period',days.map(d=>'day:'+d))
    ]);
    if(plans.error||ticks.error)throw plans.error||ticks.error;
    return build(days,plans.data,new Set(ticks.data.map(t=>t.period+'|'+t.item)),WK.entries(),WK.F.CONSCIENCE,WK.SYS.HOME[0].items);
  }
  function bind(root,week,today){
    const days=WK.consistency.dates(week,today),toggle=root.querySelector('button'),body=root.querySelector('div');
    let groups,index=0;
    function chart(){
      const max=fixed[index]||Math.max(1,...groups.map(g=>g.values[index]||0));
      const display=root.querySelector('.pr-chart');
      display.innerHTML='<h3>'+labels[index]+'</h3>'+groups.map(g=>{
        const value=g.values[index];
        return `<div class="pr-row"><span>${g.start} – ${g.end}</span><b>${show(value)} · ${g.notes[index]}</b>
          ${value==null?'':`<progress aria-label="${labels[index]} ending ${g.end}" max="${max}" value="${value}"></progress>`}</div>`;
      }).join('');
    }
    function draw(){
      body.innerHTML=`<p>${days[0]} – ${days[27]} · 28 completed days</p>
        <p class="muted small">Latest seven days compared with the previous seven. Choose a measure for its four-week chart.</p>
        <div class="pr-metrics">${labels.map((l,i)=>`<button type="button" data-metric="${i}" aria-pressed="${index===i}"><span>${l}</span><b>${show(groups[3].values[i])}</b><small>${change(groups,i)}</small></button>`).join('')}</div>
        <div class="pr-chart" aria-live="polite"></div>
        <p class="muted small">A dash means no measurement or no planned tasks. Writing days leave out health logs and saved reports. Habit totals include daily home and clear conscience check-ins.</p>
        <button class="btn" type="button" data-report>Draft report in Journal</button>`;
      const buttons=body.querySelectorAll('[data-metric]');
      buttons.forEach(b=>b.onclick=()=>{index=+b.dataset.metric;buttons.forEach(t=>t.setAttribute('aria-pressed',t===b));chart();});
      body.querySelector('[data-report]').onclick=()=>WK.openNewEntry(draft(groups));
      chart();
    }
    toggle.onclick=async()=>{
      if(groups&&!body.hidden){body.hidden=true;toggle.textContent='Show progress';toggle.setAttribute('aria-expanded','false');return;}
      body.hidden=false;toggle.disabled=true;toggle.setAttribute('aria-expanded','true');
      body.textContent='Loading progress…';
      try{
        groups=await load(days);
        if(!root.isConnected)return;
        draw();toggle.textContent='Hide progress';
      }catch{groups=null;body.textContent='Could not load the report. Check Journal, routine setup and your connection.';toggle.textContent='Retry';}
      finally{toggle.disabled=false;}
    };
  }
  WK.progressReport={build,change,draft,bind,load};
})();
