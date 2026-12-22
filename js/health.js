(function(){
  const {esc}=WK;
  const title='Daily health log', fields=['Training (min)','Sleep (h)','Water (L)','Energy (kcal)','Protein (g)','Weight (kg)'];
  function number(i,raw){
    const s=String(raw??'').trim().replace(',','.');
    if(!/^\d{1,7}(\.\d{1,2})?$/.test(s))return null;
    const n=Number(s);
    return (i===0&&n>1440)||(i===1&&n>24)||(i===5&&n===0)?null:n;
  }
  function parse(body){
    const lines=(body||'').split(/\r?\n/);
    return fields.map((label,i)=>{
      const prefix=label+' = ';
      const line=lines.find(l=>l.startsWith(prefix));
      return number(i,line?.slice(prefix.length));
    });
  }
  function draft(day,activity,values){
    return {entry_date:day,title,areas:['Health & Appearance'],
      body:['Activity = '+(activity.trim()||'—'),...fields.map((f,i)=>f+' = '+(values[i]??'—')),'','Meals, sets, reps and recovery',''].join('\n')};
  }
  function week(entries,today){
    const dates=Array.from({length:7},(_,i)=>WK.addDays(today,-i));
    const rows=dates.map(d=>entries.filter(e=>e.kind==='journal'&&e.entry_date===d&&e.title===title)
      .sort((a,b)=>(b.updated_at||'').localeCompare(a.updated_at||'')));
    const logs=rows.filter(r=>r.length).map(r=>parse(r[0].body));
    const stats=fields.map((label,i)=>{
      const nums=logs.map(v=>v[i]).filter(n=>n!=null);
      const sum=nums.reduce((a,b)=>a+b,0);
      return {count:nums.length,value:!nums.length?null:i===5?nums[0]:Math.round(100*sum/(i?nums.length:1))/100};
    });
    return {dates,rows,stats};
  }
  function render(){
    if(!WK.journalReady())return '<p class="empty">Journal unavailable or still loading. Open Journal to check the connection.</p>';
    const {dates,rows,stats}=week(WK.entries(),WK.isoDate());
    return `<section class="panel"><h2>Last 7 days · ${rows.filter(r=>r.length).length} logged</h2>
      <div class="health-grid">${fields.map((f,i)=>`<div><small>${i===0?'Total':i===5?'Latest':'Average'} · ${f}</small><b>${stats[i].value??'—'}</b><small>${stats[i].count} days recorded</small></div>`).join('')}</div>
      <p class="muted small">Blank values are excluded. If a day has multiple logs, only the most recently updated one counts.</p></section>
      <section class="panel"><h2>Daily health log</h2>
      <label>Day<select id="health-date">${dates.map((d,i)=>`<option value="${i}">${i?'':'Today · '}${d}${rows[i].length?' · saved':''}</option>`).join('')}</select></label>
      <div id="health-saved"></div>
      <form id="health-form"><label>Activity<input name="activity" list="health-activities" placeholder="Workout, walk or rest"></label>
      <datalist id="health-activities">${[...WK.F.TRAINING.map(t=>t.routine),'Walk','Rest'].map(a=>`<option value="${esc(a)}"></option>`).join('')}</datalist>
      <div class="health-inputs">${fields.map((f,i)=>`<label>${f}<input name="v${i}" inputmode="decimal" placeholder="Optional"></label>`).join('')}</div>
      <p role="alert" id="health-error"></p><button class="btn primary" type="submit">Review in Journal</button></form>
      <p class="muted small">Save in Journal. Keep the title and field labels for tracking. Add notes below the numbers. This log does not change your Food settings.</p></section>`;
  }
  function bind(){
    const select=WK.$('health-date');
    if(!select)return;
    const {dates,rows}=week(WK.entries(),WK.isoDate()),form=WK.$('health-form'),saved=WK.$('health-saved');
    const drafts=new Map(),inputs=[...form.querySelectorAll('input')];
    let previous=select.value;
    select.onchange=()=>{
      drafts.set(previous,inputs.map(input=>input.value));
      previous=select.value;
      inputs.forEach((input,i)=>input.value=drafts.get(previous)?.[i]||'');
      WK.$('health-error').textContent='';
      const logs=rows[+select.value];
      form.hidden=!!logs.length;
      saved.innerHTML=logs.map((e,i)=>`<p>${esc((e.body||'').split('\n')[0])}</p><button type="button" class="btn" data-log="${i}">Open log${logs.length>1?' '+(i+1):''}</button>`).join('');
      saved.querySelectorAll('[data-log]').forEach(b=>b.onclick=()=>WK.openEntry(logs[b.dataset.log]));
    };
    select.onchange();
    form.onsubmit=e=>{
      e.preventDefault();
      const raw=fields.map((_,i)=>form.elements['v'+i].value.trim()),activity=form.elements.activity.value.trim();
      const values=raw.map((v,i)=>number(i,v)),bad=raw.findIndex((v,i)=>v&&values[i]==null);
      const error=WK.$('health-error');
      if(bad>=0||(!activity&&!raw.some(Boolean))){
        error.textContent=bad<0?'Add an activity or a measurement.':'Check '+fields[bad]+'. Use a nonnegative number with up to two decimals. Sleep cannot exceed 24 hours, training cannot exceed 1440 minutes and weight must be positive.';
        return;
      }
      error.textContent='';
      WK.openNewEntry(draft(dates[+select.value],activity,values));
    };
  }
  WK.health={number,parse,draft,week,render,bind};
})();
