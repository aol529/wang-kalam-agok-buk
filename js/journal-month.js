/* Calendar dates are stored as ISO days. Day arithmetic stays in local time. */
(function(){
  const shift=(m,n)=>{
    const d=WK.parseDate(m+'-01');
    d.setMonth(d.getMonth()+n);
    return WK.isoDate(d).slice(0,7);
  };
  const end=m=>WK.addDays(shift(m,1)+'-01',-1);
  const isWriting=e=>e.kind==='journal' && !/^(?:Planner recovery · \d{4}-\d\d-\d\d|Daily health log|Progress report · \d{4}-\d\d-\d\d)$/.test(e.title||'');
  function summary(entries,month,today){
    const last=end(month);
    const cutoff=last<today ? last : today;
    const records=entries.filter(e=>isWriting(e) && e.entry_date?.startsWith(month+'-') && e.entry_date<=cutoff);
    const dates=new Set(records.map(e=>e.entry_date));
    const moods=[0,0,0,0,0],areas=new Map();
    let thanks=0,best=0,run=0,previous;
    for(const d of [...dates].sort()){
      run=previous && WK.addDays(previous,1)===d ? run+1 : 1;
      best=Math.max(run,best);previous=d;
    }
    for(const e of records){
      if(Number.isInteger(e.mood)&&e.mood>=1&&e.mood<=5) moods[e.mood-1]++;
      if(e.gratitude?.trim()) thanks++;
      for(const a of new Set(e.areas||[])) if(a.trim()) areas.set(a,(areas.get(a)||0)+1);
    }
    const lastMonth=shift(month,-1);
    const through=month===today.slice(0,7) ? Math.min(+today.slice(-2),+end(lastMonth).slice(-2)) : +end(lastMonth).slice(-2);
    const prior=new Set(entries.filter(e=>isWriting(e)&&e.entry_date?.startsWith(lastMonth+'-')&&+e.entry_date.slice(-2)<=through).map(e=>e.entry_date)).size;
    return {count:records.length,days:dates.size,best,thanks,moods,areas:[...areas].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])),prior,through};
  }
  const title=m=>'Monthly reflection · '+m;
  function draft(m,s,today){
    const area=s.areas[0]?.[0];
    const questions=[
      'Which moment from this month do I want to remember?',
      area ? 'What did I learn about '+area+'?' : 'Which part of my life deserves more attention?',
      'What was within my control, and how did I respond?',
      'Who or what am I grateful for?',
      'What one action will I carry into next month?'
    ];
    return {kind:'journal',entry_date:end(m)<today?end(m):today,title:title(m),
      body:[s.count+' entries · '+s.days+' writing days · '+s.thanks+' gratitude notes',...questions].join('\n\n')+'\n\n'};
  }
  WK.journalMonth={shift,end,summary,title,draft};
})();
