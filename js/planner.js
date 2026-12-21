/* Planner: one page per day, laid out in the time blocks of the working
   day from the Career notes. A day starts blank or from the routine;
   tasks can come from goals (the next steps in Necessity and Personal
   Leadership) or from a step in Systems. The 1-3-5 rule: mark a task
   big, medium or small, and one task as the frog to eat first. The
   evening review can be carried into the Journal. Below
   the day: Covey's time quadrant (the picture from the 2018 site) and the
   training mega-cycle. */
(function(){
  const { $, esc } = WK;
  const F = WK.F;

  const plans = {};           // 'YYYY-MM-DD' -> plan row (or a blank one)
  let day = WK.isoDate();
  let monthOpen = false, agendaOpen = false, calendarRequest = 0;
  const monthStart = iso => iso.slice(0,7) + '-01';
  function shiftMonth(iso, delta){
    const first = WK.parseDate(monthStart(iso));
    first.setMonth(first.getMonth()+delta);
    const last = new Date(first.getFullYear(),first.getMonth()+1,0).getDate();
    return WK.addDays(WK.isoDate(first), Math.min(last,Number(iso.slice(-2)))-1);
  }
  function monthDays(iso){
    const start = monthStart(iso), end = shiftMonth(start,1);
    const days = [];
    for(let d=start; d<end; d=WK.addDays(d,1)) days.push(d);
    return days;
  }
  const validTime = t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t || '');
  function ordered(items){
    const time = x => validTime(x.remind) ? x.remind : '99:99';
    return items.slice().sort((x,y)=>time(x).localeCompare(time(y)));
  }
  function carry(items){
    return items.filter(i=>!i.done).map(({remind,...i})=>({...i,id:newId(),done:false}));
  }
  const timers = new Map(), pending = new Map(), chains = new Map();
  let generation = 0;
  const prefix = () => 'wkab:plan:' + WK.user.id + ':';
  const draftKey = d => prefix() + d;
  function resetQueue(){
    generation++; calendarRequest++; monthOpen = agendaOpen = false;
    timers.forEach(t => clearTimeout(t));
    timers.clear(); pending.clear(); chains.clear();
  }

  // Read by Today.
  WK.planFor = iso => plans[iso] || null;
  // Read by Search: the days already loaded (their tasks are searched too).
  WK.loadedPlans = () => Object.values(plans).filter(p => !p._new);

  // Today's "Have a clear conscience" ticks: the texts of the points done.
  // Saved on their own, so the plan and the ticks never overwrite each other.
  // Saves go one after another, so quick ticks land in order.
  let habitQueue = Promise.resolve();
  WK.saveHabits = (iso, habits) => {
    const p = plans[iso] || (plans[iso] = blank(iso));
    p.habits = habits;
    const run = habitQueue.then(async () => {
      const { data, error } = await WK.db.from('day_plans')
        .upsert([{ owner_id: WK.user.id, plan_date: iso, habits, updated_at: new Date().toISOString() }], { onConflict: 'owner_id,plan_date' })
        .select('id').single();
      if (error) throw error;
      p.id = data.id; p._new = false;
    });
    habitQueue = run.catch(() => {});
    return run;
  };

  // Today shares the planner's date-specific draft and revision queue.
  WK.planPending = iso => pending.has(iso);
  WK.completeToday = async (iso, item) => {
    const p = plans[iso];
    if (iso !== WK.isoDate() || !p?.items.includes(item) || item.done) return;
    item.done = true;
    await save(p);
  };

  // From Systems: put a step in today's plan, once. From Review: next
  // week's big rock on Monday, with extra { frog, size }.
  WK.addToPlan = async (text, iso, extra) => {
    iso = iso || WK.isoDate();
    if (!plans[iso]) await fetchWeek(iso);
    const p = plans[iso];
    if (p.items.some(i => i.text === text)) return;
    if (extra && extra.frog) p.items.forEach(x => { delete x.frog; });
    p.items.push(Object.assign({ id: newId(), block: F.OTHER_BLOCK, text, done: false }, extra));
    await save(p, true);
  };
  // From Review: open the Planner on a day (shown next).
  WK.planGo = iso => { day = iso; if (!plans[iso]) fetchWeek(iso).then(() => WK.refresh(), err => WK.toast('Could not load: ' + err.message)); };

  WK.section({ name: 'planner', label: 'Planner', load, render, reset(){ resetQueue(); Object.keys(plans).forEach(k => delete plans[k]); day = WK.isoDate(); } });

  async function load(){
    const epoch = generation;
    await fetchWeek(WK.isoDate());
    if (epoch !== generation || !WK.user) return;
    try {
      for (const key of Object.keys(sessionStorage).filter(k => k.startsWith(prefix()))){
        const draft = JSON.parse(sessionStorage.getItem(key));
        const d = draft.plan_date;
        if (pending.has(d) || key !== draftKey(d)) continue;
        plans[d] = Object.assign(plans[d] || blank(d), draft);
        save(plans[d]);
      }
    } catch { WK.toast('Could not check this tab for planner drafts.'); }
  }

  // Monday of the week of `iso`.
  function weekStart(iso){
    const d = WK.parseDate(iso);
    return WK.addDays(iso, -((d.getDay() + 6) % 7));
  }
  async function fetchWeek(iso){
    const from = weekStart(iso);
    return fetchRange(from,WK.addDays(from,6));
  }
  async function fetchRange(from,to){
    const epoch = generation;
    const { data, error } = await WK.db.from('day_plans').select('*').gte('plan_date', from).lte('plan_date', to);
    if (error) throw error;
    if (epoch !== generation) return;
    for (let d = from; d <= to; d = WK.addDays(d, 1)) if (!plans[d]) plans[d] = blank(d);
    (data || []).forEach(p => { if (!pending.has(p.plan_date) && (plans[p.plan_date]?.plan_revision || 0) <= (p.plan_revision || 0)){
      plans[p.plan_date] = p;
    } });
  }
  const blank = iso => ({ plan_date: iso, intention: '', items: [], review: '', habits: [], _new: true });
  const newId = () => Math.random().toString(36).slice(2, 10);

  const status = t => { const el = $('plan-status'); if (el) el.textContent = t; };
  function remember(p){
    const d = p.plan_date;
    clearTimeout(timers.get(d)); timers.delete(d);
    pending.set(d, p);
    try {
      const { plan_date, intention, items, review, plan_revision } = p;
      sessionStorage.setItem(draftKey(d), JSON.stringify({plan_date, intention, items, review, plan_revision}));
    } catch { WK.toast('Draft only in memory. Keep this page open until saved.'); }
  }
  function saveSoon(p){
    remember(p);
    status('Saving…');
    timers.set(p.plan_date, setTimeout(() => save(p), 600));
  }
  function flush(){
    if (!WK.user) return;
    for (const [d,p] of pending) if (timers.has(d) || !chains.has(d)) save(p);
  }
  window.addEventListener('online', flush);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  // Before sql/26 is run there is no wkab_save_plan: the day is saved the old way (last
  // save wins). A saved day loaded before sql/26 has no revision: the current one is
  // looked up, so the first save after the change isn't taken for a conflict.
  async function send(p, user, args){
    let revision = p.plan_revision;
    if (revision == null && !p._new){
      const { data } = await WK.db.from('day_plans').select('plan_revision').eq('owner_id', user).eq('plan_date', args.p_date).maybeSingle();
      if (data) revision = data.plan_revision;
    }
    const res = await WK.db.rpc('wkab_save_plan', { ...args, p_revision: revision || 0 });
    if (res.error?.code !== 'PGRST202') return res;
    return WK.db.from('day_plans').upsert([{ owner_id: user, plan_date: args.p_date, intention: args.p_intention,
      items: args.p_items, review: args.p_review, updated_at: new Date().toISOString() }], { onConflict: 'owner_id,plan_date' }).select('*');
  }
  function save(p, strict = false){
    remember(p);
    const d = p.plan_date, epoch = generation, user = WK.user.id;
    const active = () => generation === epoch && WK.user?.id === user;
    const task = (chains.get(d) || Promise.resolve()).then(async () => {
      if (!active() || pending.get(d) !== p) return;
      const snapshot = () => JSON.stringify([p.intention,p.items,p.review]);
      const sent = snapshot();
      const [p_intention,p_items,p_review] = JSON.parse(sent);
      const {data,error} = await send(p, user, {p_date:d,p_intention,p_items,p_review});
      if (!active()) return;
      if (error || !data?.[0]) throw error || Error('Missing plan response');
      const row = data[0];
      if (row.conflicted){
        WK.toast('Plan changed elsewhere. Your copy is in Journal under Planner recovery · ' + d);
        if (sent !== snapshot()) return;
        Object.assign(p,row);
      } else {
        if (row.plan_revision == null) delete p.plan_revision; else p.plan_revision = row.plan_revision;
        p.id = row.id; p._new = false;
        if (sent !== snapshot()){
          saveSoon(p);
          return;
        }
      }
      pending.delete(d);
      try { sessionStorage.removeItem(draftKey(d)); } catch {}
      if (day === d){
        if (row.conflicted) render();
        status(row.conflicted ? 'Conflict · copy in Journal' : countText(p) + ' · Saved');
      }
      drawWeek();
    });
    const settled = task.catch(err => {
      if (!active()) return;
      if (day === d) status('Pending · ' + err.message);
      WK.toast('Plan pending for ' + d + '. Keep this tab open and retry.');
    }).finally(() => { if (chains.get(d) === settled) chains.delete(d); });
    chains.set(d, settled);
    return strict ? task : settled;
  }

  function blocksOf(p){
    const names = F.ROUTINE.map(r => r.block);
    p.items.forEach(it => { if (!names.includes(it.block)) names.push(it.block); });
    if (!names.includes(F.OTHER_BLOCK)) names.push(F.OTHER_BLOCK);
    return names;
  }

  async function go(iso){
    const previous = day, epoch = generation;
    flush(); day = iso;
    if (!plans[iso] || !plans[weekStart(iso)] || !plans[WK.addDays(weekStart(iso),6)]){
      $('section-planner').classList.add('loading');
      try { await fetchWeek(iso); } catch (err){
        if (epoch===generation && day===iso){
          if (!plans[iso]) day=previous;
          WK.toast('Could not load: ' + err.message);
        }
      }
      $('section-planner').classList.remove('loading');
      if (epoch!==generation || (day!==iso && day!==previous)) return;
    }
    render();
  }

  async function loadMonth(){
    const token = ++calendarRequest;
    const days = monthDays(day);
    const missing = days.filter(d=>!plans[d]);
    if (!missing.length) return;
    const note = $('month-note');
    if (note) note.textContent = 'Loading month…';
    try {
      // Fetch only unknown dates. Never replace a row that an open form is editing.
      const {data,error} = await WK.db.from('day_plans').select('*').gte('plan_date',days[0]).lte('plan_date',days.at(-1));
      if (error) throw error;
      if (token !== calendarRequest || !monthOpen || monthStart(day)!==days[0]) return;
      const byDate = new Map((data || []).map(p=>[p.plan_date,p]));
      for (const d of missing) if (!plans[d]) plans[d] = byDate.get(d) || blank(d);
      drawWeek();
    } catch {
      if (token===calendarRequest && note) note.textContent = 'Month unavailable · ? means not loaded. Select a date to retry.';
    }
  }

  function render(){
    const el = $('section-planner');
    const p = plans[day] || (plans[day] = blank(day));
    const today = WK.isoDate();
    const label = day === today ? 'Today' : day === WK.addDays(today, 1) ? 'Tomorrow' : day === WK.addDays(today, -1) ? 'Yesterday' : '';
    el.innerHTML = `
      <div class="day-bar">
        <button type="button" class="btn ghost" id="plan-prev" aria-label="Previous day">‹</button>
        <div class="day-title">
          <h1>${label ? esc(label) + ' · ' : ''}${esc(WK.fmtDate(day, { weekday: 'long', day: 'numeric', month: 'long' }))}</h1>
          <span class="muted" id="plan-status">${pending.has(day) ? 'Pending' : countText(p)}</span><button type="button" class="btn small ghost" id="retry-plan">Sync</button>
        </div>
        <button type="button" class="btn ghost" id="plan-next" aria-label="Next day">›</button>
        <input type="date" id="plan-date" value="${day}" aria-label="Go to date">
        ${day !== today ? '<button type="button" class="btn small" id="plan-today">Today</button>' : ''}
      </div>
      <div class="plan-tools">
        <div class="subtabs" aria-label="Calendar period">
          <button type="button" id="week-view" aria-pressed="${!monthOpen}">Week</button>
          <button type="button" id="month-view" aria-pressed="${monthOpen}">Month</button>
        </div>
        <div class="plan-period">
          <button type="button" class="btn ghost" id="period-prev" aria-label="Previous ${monthOpen?'month':'week'}">‹</button>
          <strong>${esc(WK.fmtDate(day,{month:'long',year:'numeric'}))}</strong>
          <button type="button" class="btn ghost" id="period-next" aria-label="Next ${monthOpen?'month':'week'}">›</button>
        </div>
      </div>
      <div class="week" id="plan-week"></div>
      <p class="muted small" role="status" id="month-note"></p>
      <div class="plan-tools">
        <div class="subtabs" aria-label="Task view">
          <button type="button" id="block-view" aria-pressed="${!agendaOpen}">Blocks</button>
          <button type="button" id="agenda-view" aria-pressed="${agendaOpen}">Agenda</button>
        </div>
        <button type="button" class="btn primary" id="plan-create">+ Task</button>
      </div>
      <dialog class="task-editor" id="task-editor" aria-labelledby="task-title">
        <form id="task-form">
          <h2 id="task-title">Schedule task</h2>
          <p class="muted">${esc(WK.fmtDate(day,{weekday:'long',day:'numeric',month:'long'}))}</p>
          <label>Task<input name="titleText" required autocomplete="off" autofocus></label>
          <label>Block<select name="blockName"></select></label>
          <label>Reminder time (optional)<input type="time" name="reminder"></label>
          <p class="muted small">Local time. Android schedules alerts after syncing this date. The website shows the time in your agenda.</p>
          <div class="plan-tools"><button type="button" class="btn ghost" id="task-cancel">Cancel</button><button type="submit" class="btn primary">Save task</button></div>
        </form>
      </dialog>

      <label class="intention">The one thing that would make this day a success
        <input id="plan-intention" value="${esc(p.intention)}" placeholder="e.g. Finish the sales deck">
      </label>
      <div class="one35" id="plan-135"></div>

      <div class="planner-grid">
        <div class="plan-blocks" id="plan-blocks"></div>
        <div class="plan-side">
          <div class="panel">
            <h2>From your goals</h2>
            <p class="muted small">Next steps from Necessity and Personal Leadership. Add one to the day.</p>
            <div id="plan-goals"></div>
          </div>
          <div class="panel">
            <h2>Review the day</h2>
            <p class="muted small">Leadership & Management: what went well, what to change, what's first tomorrow.</p>
            <textarea id="plan-review" rows="6" placeholder="Tonight's review">${esc(p.review)}</textarea>
            <button type="button" class="btn small" id="plan-to-journal">🌙 Evening review in the Journal →</button>
          </div>
        </div>
      </div>

      <details class="panel training quadrant-img">
        <summary><h2>Stephen Covey's Time Quadrant</h2><span class="muted small">From the original wang'kalamagokbuk.org, 2018</span></summary>
        <a href="img/covey-quadrant.jpg" target="_blank" rel="noopener" title="Open full size">
          <img src="img/covey-quadrant.jpg" alt="Stephen Covey's Time Quadrant: Necessity (manage), Personal Leadership (focus), Deception/Distraction (avoid or delegate), Waste (delete)" loading="lazy">
        </a>
      </details>

      <details class="panel training">
        <summary><h2>Training mega-cycle</h2><span class="muted small">Periodisation: six weeks, then a deload week (6+1)</span></summary>
        <div class="table-wrap"><table>
          <thead><tr><th>Routine</th><th>Details</th><th>Where</th><th>Per week</th><th>Weeks</th></tr></thead>
          <tbody>${F.TRAINING.map(t => `<tr><td><b>${esc(t.routine)}</b></td><td>${esc(t.details)}</td><td>${esc(t.where)}</td><td>${esc(t.per)}</td><td>${esc(t.weeks || '—')}</td></tr>`).join('')}</tbody>
        </table></div>
      </details>`;

    const period = delta => go(monthOpen ? shiftMonth(day,delta) : WK.addDays(day,delta*7));
    $('period-prev').onclick = () => period(-1);
    $('period-next').onclick = () => period(1);
    $('week-view').onclick = () => { monthOpen = false; render(); };
    $('month-view').onclick = () => { monthOpen = true; render(); };
    $('block-view').onclick = () => { agendaOpen = false; render(); };
    $('agenda-view').onclick = () => { agendaOpen = true; render(); };
    $('plan-create').onclick = () => editTask(p);
    $('plan-prev').onclick = () => go(WK.addDays(day, -1));
    $('plan-next').onclick = () => go(WK.addDays(day, 1));
    $('retry-plan').onclick = () => pending.size ? flush() : status('No pending edits');
    $('plan-date').onchange = e => { if (e.target.value) go(e.target.value); };
    if ($('plan-today')) $('plan-today').onclick = () => go(today);
    $('plan-intention').oninput = e => { p.intention = e.target.value; saveSoon(p); };
    $('plan-review').oninput = e => { p.review = e.target.value; saveSoon(p); };
    // Carry the day's notes into a Stoic evening review in the Journal.
    $('plan-to-journal').onclick = () => {
      const lead = [p.intention ? 'Intention: ' + p.intention : '', (p.review || '').trim()].filter(Boolean).join('\n\n');
      WK.startStoic && WK.startStoic('evening', day, lead);
    };
    drawWeek();
    if (monthOpen) loadMonth();
    drawBlocks(p);
    draw135(p);
    drawGoals(p);
  }

  // Mon–Sun strip: how much of each day's plan got done.
  function drawWeek(){
    const el = $('plan-week');
    if (!el) return;
    const from = weekStart(day), today = WK.isoDate();
    if (monthOpen){
      const days = monthDays(day);
      let total=0, done=0;
      const offset = (WK.parseDate(days[0]).getDay()+6)%7;
      el.innerHTML = ['Mo','Tu','We','Th','Fr','Sa','Su'].map(l=>`<span class="cal-label">${l}</span>`).join('') +
        days.map((d,i)=>{
          const p = plans[d], count = p?.items.length || 0, n = p?.items.filter(t=>t.done).length || 0;
          total+=count; done+=n;
          const info = !p ? '?' : count ? n+'/'+count : '·';
          return `<button type="button" data-d="${d}" aria-pressed="${d===day}" aria-label="${d}, ${!p?'not loaded':n+' of '+count+' complete'}"
            class="wk-day${d===day?' on':''}${d===today?' today':''}" ${!i?'style="grid-column:'+(offset+1)+'"':''}>
            <b>${i+1}</b><small>${info}</small></button>`;
        }).join('');
      const note = $('month-note');
      if (note) note.textContent = days.some(d=>!plans[d]) ? 'Partial month · ? means not loaded' : done+' of '+total+' tasks completed this month';
      el.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{ monthOpen=false; go(b.dataset.d); });
      return;
    }
    let html = '';
    for (let i = 0; i < 7; i++){
      const d = WK.addDays(from, i);
      const p = plans[d];
      const n = p ? p.items.length : 0, k = p ? p.items.filter(x => x.done).length : 0;
      html += `<button type="button" class="wk-day${d === day ? ' on' : ''}${d === today ? ' today' : ''}" data-d="${d}">
        <span>${esc(WK.fmtDate(d, { weekday: 'short' }))}</span><b>${WK.parseDate(d).getDate()}</b>
        <i style="--p:${n ? Math.round(k / n * 100) : 0}%" title="${n ? k + ' of ' + n + ' done' : 'Nothing planned'}"></i></button>`;
    }
    el.innerHTML = html;
    el.querySelectorAll('[data-d]').forEach(b => { b.onclick = () => go(b.dataset.d); });
  }

  function editTask(p, item=null, block=F.OTHER_BLOCK){
    const dlg=$('task-editor'), form=$('task-form'), fields=form.elements;
    $('task-title').textContent = item ? 'Edit task' : 'New task';
    fields.titleText.value=item?.text || '';
    fields.blockName.innerHTML=blocksOf(p).map(b=>`<option>${esc(b)}</option>`).join('');
    fields.blockName.value=item?.block || block;
    fields.reminder.value=validTime(item?.remind) ? item.remind : '';
    $('task-cancel').onclick=()=>dlg.close();
    form.onsubmit=e=>{
      e.preventDefault();
      if (!fields.titleText.value.trim()){ fields.titleText.focus(); return; }
      if (plans[day]!==p || (item && !p.items.includes(item))){ dlg.close(); render(); WK.toast('Plan changed. Please reopen the task.'); return; }
      const task=item || {id:newId(),done:false};
      task.text=fields.titleText.value.trim();
      task.block=fields.blockName.value;
      if (fields.reminder.value) task.remind=fields.reminder.value; else delete task.remind;
      if (!item) p.items.push(task);
      dlg.close(); saveSoon(p); render();
      const row = [...$('plan-blocks').querySelectorAll('[data-item]')].find(li=>li.dataset.item===task.id);
      row?.querySelector('.task-text')?.focus({preventScroll:true});
    };
    dlg.showModal();
  }

  function drawBlocks(p){
    const el = $('plan-blocks');
    if (!p.items.length){
      el.innerHTML = `
        <div class="panel empty-day">
          <p>Nothing planned yet.</p>
          <button type="button" class="btn primary" id="plan-routine">Start from my routine</button>
          <button type="button" class="btn ghost" id="plan-copy">Copy yesterday's unfinished</button>
        </div>`;
      $('plan-routine').onclick = () => {
        F.ROUTINE.forEach(r => r.items.forEach(text => p.items.push({ id: newId(), block: r.block, text, done: false })));
        saveSoon(p); render();
      };
      $('plan-copy').onclick = async () => {
        const prev = WK.addDays(day, -1);
        const epoch = generation;
        if (!plans[prev]) try { await fetchRange(prev,prev); } catch { WK.toast('Could not load yesterday.'); return; }
        if (generation!==epoch || plans[day]!==p || p.items.length) return;
        const left = (plans[prev] && plans[prev].items || []).filter(i => !i.done);
        if (!left.length){ WK.toast('Nothing left over from yesterday.'); return; }
        p.items.push(...carry(left)); WK.toast('Copied without reminder times.');
        saveSoon(p); render();
      };
      return;
    }
    const goals = WK.goals ? WK.goals() : [];
    el.innerHTML = (agendaOpen ? ['Agenda'] : blocksOf(p)).map(b => {
      const r = !agendaOpen && F.ROUTINE.find(x => x.block === b);
      const mine = agendaOpen ? ordered(p.items) : p.items.filter(i => i.block === b);
      return `
        <div class="panel plan-block" data-block="${esc(b)}">
          <div class="plan-block-head"><h2>${esc(b)}</h2>${r ? `<span class="muted small">${esc(r.time)}</span>` : ''}
            <span class="count">${mine.filter(i => i.done).length}/${mine.length}</span></div>
          <ul class="tasks">${mine.map(i => {
            const g = i.goal_id && goals.find(x => x.id === i.goal_id);
            return `<li data-item="${esc(i.id)}" class="${i.done ? 'done' : ''}">
              <input type="checkbox" ${i.done ? 'checked' : ''} aria-label="Done">
              <input class="task-text" value="${esc(i.text)}" aria-label="Task">
              <button type="button" class="size-btn${i.size ? ' on' : ''}" data-size title="1-3-5: ${esc(SIZES[i.size || ''].title)}">${SIZES[i.size || ''].label}</button>
              <button type="button" class="frog-btn" data-frog aria-pressed="${!!i.frog}" title="${i.frog ? 'The frog: eat it first' : 'Make this the frog'}">🐸</button>
              ${g ? `<span class="chip goal-chip" title="${esc(g.title)}">${F.catOf(g.category).icon}</span>` : ''}
              <button type="button" class="task-when" data-schedule aria-label="Schedule ${esc(i.text)}">${validTime(i.remind) ? esc(i.remind) : 'Schedule'}${agendaOpen ? ' · '+esc(i.block) : ''}</button>
              <button type="button" class="x" aria-label="Remove task">✕</button></li>`;
          }).join('')}</ul>
          <button type="button" class="btn ghost small add-task">+ Task</button>
        </div>`;
    }).join('');
    el.querySelectorAll('.plan-block').forEach(blockEl => {
      const b = blockEl.dataset.block;
      blockEl.querySelector('.add-task').onclick = () => editTask(p,null,agendaOpen ? F.OTHER_BLOCK : b);
      blockEl.querySelectorAll('[data-item]').forEach(li => {
        const it = p.items.find(x => x.id === li.dataset.item);
        li.querySelector('[data-schedule]').onclick=()=>editTask(p,it);
        li.querySelector('input[type=checkbox]').onchange = e => {
          it.done = e.target.checked; li.classList.toggle('done', it.done);
          saveSoon(p); updateCounts(p);
        };
        const txt = li.querySelector('.task-text');
        txt.oninput = () => { it.text = txt.value; saveSoon(p); };
        li.querySelector('[data-size]').onclick = () => {
          const order = ['', 'big', 'medium', 'small'];
          it.size = order[(order.indexOf(it.size || '') + 1) % order.length] || undefined;
          saveSoon(p); drawBlocks(p); draw135(p);
        };
        // One frog a day: marking a task takes the frog off the others.
        li.querySelector('[data-frog]').onclick = () => {
          const was = !!it.frog;
          p.items.forEach(x => { delete x.frog; });
          if (!was) it.frog = true;
          saveSoon(p); drawBlocks(p); draw135(p);
        };
        txt.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); blockEl.querySelector('.add-task').click(); } };
        li.querySelector('.x').onclick = () => { if (it.text && !confirm('Remove “'+it.text+'” from this day?')) return; p.items = p.items.filter(x => x !== it); saveSoon(p); drawBlocks(p); drawGoals(p); updateCounts(p); };
      });
    });
  }
  // The 1-3-5 rule: 1 big task, 3 medium, 5 small.
  const SIZES = {
    '':     { label: '·', title: 'not sized (tap to size)' },
    big:    { label: '1', title: 'big', max: 1 },
    medium: { label: '3', title: 'medium', max: 3 },
    small:  { label: '5', title: 'small', max: 5 }
  };
  function draw135(p){
    const el = $('plan-135');
    if (!el) return;
    const frog = p.items.find(i => i.frog);
    const sized = ['big', 'medium', 'small'].map(k => {
      const n = p.items.filter(i => i.size === k).length;
      return `<span class="${n > SIZES[k].max ? 'over' : ''}"><b>${n}/${SIZES[k].max}</b> ${SIZES[k].title}</span>`;
    }).join('');
    el.innerHTML = `
      <span class="one35-frog">${frog ? `🐸 <b>Eat the frog:</b> <span class="${frog.done ? 'done' : ''}">${esc(frog.text || '(blank)')}</span>` : '<span class="muted">🐸 No frog yet. Tap 🐸 on the hardest task and do it first.</span>'}</span>
      <span class="one35-counts" title="Tap the · next to a task to size it">1-3-5 ${sized}</span>`;
  }

  const countText = p => p.items.length ? p.items.filter(i => i.done).length + ' of ' + p.items.length + ' done' : '';
  function updateCounts(p){
    status(countText(p));
    draw135(p);
    document.querySelectorAll('.plan-block').forEach(el => {
      const mine = agendaOpen ? p.items : p.items.filter(i => i.block === el.dataset.block);
      el.querySelector('.count').textContent = mine.filter(i => i.done).length + '/' + mine.length;
    });
  }

  function drawGoals(p){
    const goals = (WK.goals ? WK.goals() : []).filter(g => !g.done && g.important);
    const el = $('plan-goals');
    if (!goals.length){ el.innerHTML = '<p class="empty">No open important goals yet. Add them in Vision.</p>'; return; }
    const order = g => (g.urgent ? 0 : 1);
    el.innerHTML = '<ul class="goal-picks">' + goals.slice().sort((a, b) => order(a) - order(b)).slice(0, 8).map(g => {
      const q = F.quadOf(g);
      const added = p.items.some(i => i.goal_id === g.id);
      return `<li><span class="dot q-${q.key}" title="${esc(q.name)}"></span>
        <span class="gp-text">${F.catOf(g.category).icon} ${esc(g.next_step || g.title)}${g.next_step ? `<small>${esc(g.title)}</small>` : ''}</span>
        <button type="button" class="btn small" data-goal="${g.id}"${added ? ' disabled' : ''}>${added ? 'Added' : '+ Add'}</button></li>`;
    }).join('') + '</ul>';
    el.querySelectorAll('[data-goal]').forEach(b => {
      b.onclick = () => {
        const g = goals.find(x => x.id === b.dataset.goal);
        p.items.push({ id: newId(), block: F.OTHER_BLOCK, text: g.next_step || g.title, done: false, goal_id: g.id });
        saveSoon(p); drawBlocks(p); drawGoals(p); updateCounts(p);
      };
    });
  }
})();
