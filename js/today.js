/* Today: the front page, as a "now" screen. The day's plan comes first,
   with the next task (the frog until it's eaten); then the panels in the
   order that suits the time of day: mornings lead with today's Stoic
   exercise (practice.js), the journal (with the morning preparation) and
   Necessity; afternoons with the focus timer (focus.js) and goals;
   evenings with the "Have a clear conscience" checklist, the journal
   (with the evening review) and the home routine (routine.js). The first
   four show in full and the rest fold into a row each with a short
   status; whatever you open or hide stays that way. Also: Goals
   (Necessity, Personal Leadership and the balance across life areas in
   one panel), Days without (timers.js), entries from this day in past
   years, and on Sundays the weekly review
   (review.js), and the day's food from your diet plan (food.js). */
(function(){
  const { $, esc } = WK;
  const F = WK.F;

  WK.section({ name: 'today', label: 'Today', render,
    load: () => Promise.all([WK.timers.load(), WK.routine.load()]),
    reset(){ archiveCache=null; shownDay = ''; last = ''; WK.timers.reset(); WK.routine.reset(); } });

  // Which panels you've opened or hidden: { key: 'open' | 'closed' }.
  const compactMode=()=>WK.store('wk_today_layout')==='compact';
  const foldKey=()=>compactMode()?'wk_today_compact_folds':'wk_today_folds';
  function foldPrefs(){ try { return JSON.parse(WK.store(foldKey()) || '{}') || {}; } catch (e){ return {}; } }
  function saveFold(key, state){ const p = foldPrefs(); p[key] = state; WK.store(foldKey(), JSON.stringify(p)); }

  function greeting(){
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }

  // Reuse one date summary across clock, task and checklist refreshes.
  let archiveCache=null;
  function archive(entries,today){
    if(archiveCache?.entries===entries && archiveCache.today===today)return archiveCache;
    const days=new Set(),onThisDay=[],year=today.slice(0,4),md=today.slice(5);
    let count=0,letters=0,streak=0;
    for(const entry of entries){
      if(entry.kind==='letter'){letters++;continue;}
      const d=entry.entry_date;
      if(entry.kind!=='journal'||!d)continue;
      days.add(d);
      if(d.startsWith(year))count++;
      if(d<today && d.slice(5)===md)onThisDay.push(entry);
    }
    const wroteToday=days.has(today);
    let d=wroteToday?today:WK.addDays(today,-1);
    while(days.has(d)){streak++;d=WK.addDays(d,-1);}
    return archiveCache={entries,today,onThisDay,wroteToday,year,count,letters,streak};
  }
  function stats({year,count,letters,streak}){
    const all = WK.goals ? WK.goals() : [];
    const tiles = [
      { n: all.filter(g => !g.done).length, label: 'Active goals', go: 'vision' },
      { n: all.filter(g => g.done).length, label: 'Goals reached', go: 'vision' },
      { n: count, label: 'Entries in ' + year, go: 'journal' },
      { n: streak, label: 'Days in a row', go: 'journal' },
      { n: letters, label: 'Letters to the future', go: 'legacy' }
    ];
    return `<div class="today-stats">${tiles.map(t => `<button type="button" class="today-stat" data-go="${t.go}"><b>${t.n}</b><span>${esc(t.label)}</span></button>`).join('')}</div>`;
  }

  function clockMinutes(value){
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
    return m && +m[1]<24 && +m[2]<60 ? +m[1]*60 + +m[2] : null;
  }
  function agenda(items, routine, now){
    const active = routine.find(r=>{
      const bounds = r.time?.split(/[-–—]/).map(clockMinutes);
      if (bounds?.length !== 2 || bounds.includes(null)) return false;
      const [start,end] = bounds;
      return start <= end ? now >= start && now < end : now >= start || now < end;
    });
    const open = items.filter(i=>!i.done);
    const timed = open.filter(i=>clockMinutes(i.remind) !== null)
      .sort((a,b)=>clockMinutes(a.remind)-clockMinutes(b.remind));
    const next = open.find(i=>i.frog) || timed.find(i=>clockMinutes(i.remind)<=now)
      || open.find(i=>active && i.block === active.block) || open.find(i=>clockMinutes(i.remind)===null) || timed[0];
    return {active,next,following:timed.find(i=>i!==next) || open.find(i=>i!==next)};
  }

  let last = '', shownDay = '';
  function signature(){
    const t = new Date(), d = WK.isoDate();
    const items = WK.planFor?.(d)?.items || [];
    const a = agenda(items,F.ROUTINE,t.getHours()*60+t.getMinutes());
    return JSON.stringify([d,greeting(),a.active?.block,a.next?.id,WK.planPending?.(d),navigator.onLine]);
  }
  function updateClock(){
    const el = $('section-today');
    if (!WK.user || !el || el.hidden || document.hidden || last === signature()) return;
    if (el.contains(document.activeElement) && document.activeElement.matches('input,textarea,select')) return;
    render();
  }
  setInterval(updateClock,30000);
  document.addEventListener('visibilitychange',updateClock);
  window.addEventListener('online',updateClock);
  window.addEventListener('offline',updateClock);

  function render(){
    const el = $('section-today');
    const today = WK.isoDate();
    if (shownDay && shownDay !== today && WK.user){
      WK.planGo(today);
      WK.routine.load().then(()=>{ if (WK.user && !el.hidden) WK.refresh(); })
        .catch(()=>WK.toast('Refresh to update routines.'));
    }
    shownDay = today;
    const goals = (WK.goals ? WK.goals() : []).filter(g => !g.done);
    const entries = WK.entries ? WK.entries() : [];
    const plan = WK.planFor ? WK.planFor(today) : null;
    const items = plan ? plan.items : [];
    const habits = F.CONSCIENCE.filter(c=>plan?.habits?.includes(c));
    const done = items.filter(i => i.done).length;

    const necessity = goals.filter(g => g.urgent && g.important);
    const leadership = goals.filter(g => !g.urgent && g.important);
    const summary=archive(entries,today);
    const {wroteToday,onThisDay}=summary;
    const prompt = WK.promptOfDay ? WK.promptOfDay() : '';

    const hour = new Date().getHours();
    const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
    last = signature();
    const {active,next,following} = agenda(items,F.ROUTINE,hour*60+new Date().getMinutes());
    const dues = WK.dues?.() || [];
    const late = dues.filter(x=>x.late).length;
    const checks = habits.length;
    const context = i => [i.block,clockMinutes(i.remind)!==null ? i.remind : ''].filter(Boolean).join(' · ');
    const pending = WK.planPending?.(today);
    const reflection = part==='morning' ? 'Morning preparation' : part==='evening' ? 'Evening review' : 'Write an entry';

    // Every panel, by key. Each: its title for the folded row, a short
    // status for that row, and its html.
    const P = {
      plan: { html: `
        <section class="today-head day-focus" aria-label="Today's priorities">
          <div class="day-main">
            <p class="day-label">${esc(greeting())} · ${esc(WK.fmtDate(today,{weekday:'long',day:'numeric',month:'long'}))}</p>
            ${active ? `<p class="day-block">Now · ${esc(active.block)} · ${esc(active.time)}</p>` : ''}
            ${plan?.intention ? `<p class="day-intent">“${esc(plan.intention)}”</p>` : ''}
            <p class="day-label">${next?.frog ? '🐸 Top priority' : next ? 'Next task' : items.length ? 'Plan complete' : 'Today'}</p>
            <h1>${next ? esc(next.text || 'Untitled task') : items.length ? 'All tasks done' : 'What matters most today?'}</h1>
            ${next ? `<p class="day-block">${esc(context(next))}</p>` : ''}
            <div class="daily-links">
              ${next ? '<button type="button" class="btn small" id="day-complete">✓ Mark done</button>' : ''}
              <button type="button" class="btn small" data-go="planner">${items.length ? 'Open planner' : 'Plan the day'}</button>
              <button type="button" class="btn small" id="day-reflect">${reflection}</button>
            </div>
            ${following ? `<p class="day-follow">Then · ${esc(following.text || 'Untitled task')} ${clockMinutes(following.remind)!==null ? '· '+esc(following.remind) : ''}</p>` : ''}
          </div>
          <aside class="day-meter" aria-label="Daily progress">
            <strong>${items.length ? Math.round(done/items.length*100)+'%' : '—'}</strong>
            <span>${done} of ${items.length} tasks complete</span>
            <progress aria-label="Tasks complete" max="${items.length || 1}" value="${done}"></progress>
            <button type="button" id="day-checks">Daily checks <b id="day-check-count">${checks} / ${F.CONSCIENCE.length}</b></button>
            <button type="button" data-go="journal">Journal <b>${wroteToday ? 'Written ✓' : 'Not yet'}</b></button>
            ${dues.length ? `<button type="button" id="day-bills">Due soon <b>${late ? late+' overdue' : dues.length}</b></button>` : ''}
            <small role="status">${pending ? 'Plan pending · keep this tab open' : !navigator.onLine ? 'Offline' : ''}</small>
          </aside>
        </section>` },
      weekly: new Date().getDay() !== 0 ? null : { title: 'Weekly review', hint: 'Sunday', html: `
        <section class="panel">
          <h2>Weekly review <span class="muted small">Sunday</span></h2>
          <p class="small">Look back on the week, find what you missed twice, and set next week’s big rock.</p>
          <button type="button" class="btn small primary" data-go="review">Review the week</button>
        </section>` },
      focus: { title: 'Focus timer', hint: WK.focus.hint?.() || '25 minutes', html: WK.focus.panel() },
      timers: { title: 'Days without', hint: '', html: WK.timers.panel() },
      // Goals from the Vision board in one panel: Necessity (urgent and
      // important) first, then Personal Leadership (important, not urgent),
      // then how the open goals spread across the life areas.
      goals: { title: 'Goals', hint: necessity.length ? necessity.length + ' urgent' : leadership.length ? leadership.length + ' to focus on' : 'nothing urgent', html: `
        <section class="panel today-goals">
          <h2>Goals</h2>
          <h3 class="goal-head"><span class="dot q-do"></span>Necessity <span class="muted small">Manage</span></h3>
          ${necessity.length ? `<ul class="mini-list">${necessity.map(g => `<li><button type="button" class="link" data-goal="${g.id}">${F.catOf(g.category).icon} ${esc(g.title)}</button>${g.next_step ? `<span class="muted small">→ ${esc(g.next_step)}</span>` : ''}</li>`).join('')}</ul>`
            : '<p class="empty">Nothing urgent. Spend the day in Personal Leadership.</p>'}
          <h3 class="goal-head"><span class="dot q-schedule"></span>Personal Leadership <span class="muted small">Focus</span></h3>
          ${leadership.length ? `<ul class="mini-list">${leadership.slice(0, 6).map(g => `<li><button type="button" class="link" data-goal="${g.id}">${F.catOf(g.category).icon} ${esc(g.next_step || g.title)}</button>${g.next_step ? `<span class="muted small">${esc(g.title)}</span>` : ''}</li>`).join('')}</ul>`
            : '<p class="empty">No goals here yet.</p>'}
          <details class="goal-balance balance"><summary class="muted small">Balance: open goals in each life area</summary>
          <ul class="bars">${F.CATEGORIES.map(c => {
            const n = goals.filter(g => g.category === c.name).length;
            const max = Math.max(1, ...F.CATEGORIES.map(x => goals.filter(g => g.category === x.name).length));
            return `<li class="${n ? '' : 'none'}"><span>${c.icon} ${esc(c.name)}</span><i style="--w:${Math.round(n / max * 100)}%"></i><b>${n}</b></li>`;
          }).join('')}</ul></details>
          <button type="button" class="btn small" data-go="vision">Vision board</button>
        </section>` },
      journal: { title: 'Journal', hint: wroteToday ? 'written ✓' : 'not yet today', html: `
        <section class="panel prompt-panel">
          <h2>Journal</h2>
          <p class="prompt-text">${esc(prompt)}</p>
          <div class="practice-actions">
            <button type="button" class="btn small ${wroteToday || part !== 'afternoon' ? '' : 'primary'}" id="today-write">${wroteToday ? 'Write another entry' : 'Write today’s entry'}</button>
            ${part === 'morning' ? '<button type="button" class="btn small primary" data-stoic="morning">🌅 Morning preparation</button>' : ''}
            ${part === 'evening' ? '<button type="button" class="btn small primary" data-stoic="evening">🌙 Evening review</button>' : ''}
          </div>
        </section>` },
      practice: WK.practicePanel ? { title: 'Today’s exercise', hint: '', html: WK.practicePanel() } : null,
      onthisday: !onThisDay.length ? null : { title: 'On this day', hint: onThisDay.length + (onThisDay.length === 1 ? ' entry' : ' entries'), html: `
        <section class="panel">
          <h2>On this day</h2>
          <ul class="mini-list">${onThisDay.map(e => `<li><button type="button" class="link" data-entry="${e.id}">${esc(e.title || 'Untitled')}</button><span class="muted small">${esc(e.entry_date.slice(0, 4))}</span></li>`).join('')}</ul>
        </section>` },
      conscience: { title: 'Have a clear conscience', hint: habits.length + ' of ' + F.CONSCIENCE.length, html: `
        <section class="panel conscience">
          <h2>Have a clear conscience <span class="muted small" id="conscience-count">${habits.length} of ${F.CONSCIENCE.length}</span></h2>
          <div class="progress"><i id="conscience-bar" style="width:${Math.round(checks / Math.max(1,F.CONSCIENCE.length) * 100)}%"></i></div>
          <ul class="conscience-list">${F.CONSCIENCE.map((c, i) => `
            <li><label class="check"><input type="checkbox" data-habit="${i}"${habits.includes(c) ? ' checked' : ''}> <span>${esc(c)}</span></label></li>`).join('')}
          </ul>
        </section>` },
      routine: { title: 'Minimum home routine', hint: '', html: WK.routine.panel() },
      food: WK.food && WK.food.panel() ? { title: 'Food', hint: WK.food.hint(), html: WK.food.panel() } : null,
      dues: (() => {
        const list = dues;
        if (!list.length) return null;
        const late = list.filter(x => x.late).length;
        const rows = entries => entries.map(x => `<li><span class="${x.late ? 'review-bad' : ''}">${esc(x.text)}</span><button type="button" class="link small" data-go="${x.go}">Open</button></li>`).join('');
        return { title: 'Due soon', hint: late ? `${late} late` : `${list.length}`, html: `
        <section class="panel">
          <h2>Due soon · ${list.length}</h2>
          <ul class="mini-list">${rows(list.slice(0,3))}</ul>
          ${list.length > 3 ? `<details class="day-more"><summary>${list.length-3} more reminders</summary><ul class="mini-list">${rows(list.slice(3))}</ul></details>` : ''}
        </section>` };
      })()
    };

    // What comes first at this time of day. The first four show in full,
    // the rest fold into a row each; opening or hiding one is remembered
    // and wins over this order's default.
    const ORDER = {
      morning:   ['plan', 'dues', 'journal', 'weekly', 'practice', 'goals', 'food', 'focus', 'timers', 'routine', 'onthisday', 'conscience'],
      afternoon: ['plan', 'dues', 'focus', 'goals', 'weekly', 'food', 'practice', 'timers', 'routine', 'journal', 'onthisday', 'conscience'],
      evening:   ['plan', 'dues', 'conscience', 'journal', 'weekly', 'food', 'routine', 'onthisday', 'practice', 'timers', 'goals', 'focus']
    };
    const keys = ORDER[part].filter(k => P[k]);
    const isOpen = (k,i,prefs) => prefs[k] ? prefs[k] === 'open' : !compactMode() && i < 3;
    const prefs=foldPrefs();

    el.innerHTML = `
      ${P.plan.html}
      <div class="today-layout" role="group" aria-label="Today layout">
        <button type="button" data-layout="standard" aria-pressed="${!compactMode()}">Standard</button>
        <button type="button" data-layout="compact" aria-pressed="${compactMode()}">Compact</button>
      </div>
      <div class="today-grid${compactMode()?' compact':''}">${keys.filter(k=>k!=='plan').map((k, i) => `
        <details class="today-fold" data-fold="${k}"${isOpen(k, i, prefs) ? ' open' : ''}>
          <summary><b>${esc(P[k].title)}</b>${P[k].hint ? `<span class="muted small">${esc(P[k].hint)}</span>` : ''}</summary>
          ${P[k].html}
          <button type="button" class="link today-hide" data-hide="${k}">Hide</button>
        </details>`).join('')}
      </div>
      <div class="day-history">${stats(summary)}${WK.quotes ? WK.quotes.card('latest') : ''}</div>`;

    const layouts=el.querySelectorAll('[data-layout]');
    layouts.forEach(button=>button.onclick=()=>{
      WK.store('wk_today_layout',button.dataset.layout);
      layouts.forEach(b=>b.setAttribute('aria-pressed',b===button));
      el.querySelector('.today-grid').classList.toggle('compact',compactMode());
      const saved=foldPrefs();
      el.querySelectorAll('[data-fold]').forEach((d,i)=>d.open=isOpen(d.dataset.fold,i,saved));
    });
    // Only your own taps are remembered (the browser also fires 'toggle'
    // when the page draws a panel open).
    el.querySelectorAll('[data-fold] > summary').forEach(sm => sm.addEventListener('click', () => {
      const d = sm.parentElement;
      saveFold(d.dataset.fold,d.open?'closed':'open');
    }));
    el.querySelectorAll('[data-hide]').forEach(b => b.onclick = () => { const panel=b.closest('details'); panel.open=false; panel.querySelector('summary').focus(); saveFold(b.dataset.hide, 'closed'); });
    el.querySelectorAll('[data-stoic]').forEach(b => b.onclick = () => WK.startStoic && WK.startStoic(b.dataset.stoic));
    el.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => b.dataset.go === 'debts' && WK.openDebts ? WK.openDebts() : WK.show(b.dataset.go); });
    if (WK.bindPractice) WK.bindPractice(el);
    el.querySelectorAll('[data-goal]').forEach(b => { b.onclick = () => WK.openGoal(WK.goals().find(g => g.id === b.dataset.goal)); });
    el.querySelectorAll('[data-entry]').forEach(b => { b.onclick = () => WK.openEntry(entries.find(e => e.id === b.dataset.entry)); });
    // Tick a point: save the day's ticks, and undo the tick if it fails.
    const ticked = () => {
      const done = F.CONSCIENCE.filter((c, i) => el.querySelector(`[data-habit="${i}"]`).checked);
      $('day-check-count').textContent = done.length+' / '+F.CONSCIENCE.length;
      $('conscience-count').textContent = done.length + ' of ' + F.CONSCIENCE.length;
      const status=el.querySelector('[data-fold="conscience"] > summary span');
      if(status)status.textContent=$('conscience-count').textContent;
      $('conscience-bar').style.width = Math.round(done.length / F.CONSCIENCE.length * 100) + '%';
      return done;
    };
    el.querySelectorAll('[data-habit]').forEach(box => {
      box.onchange = async () => {
        try { await WK.saveHabits(today, ticked()); }
        catch (err){ box.checked = !box.checked; ticked(); WK.toast('Not saved: ' + err.message); }
      };
    });
    if (WK.quotes) WK.quotes.bind(el);
    WK.timers.bind(el);
    WK.focus.bind(el);
    WK.routine.bind(el);
    for (const b of el.querySelectorAll('[data-go="planner"]')) b.onclick = () => {
      WK.planGo(WK.isoDate()); WK.show('planner');
    };
    const reveal = key => {
      const fold = el.querySelector('[data-fold="'+key+'"]');
      if (!fold) return;
      fold.open = true; saveFold(key,'open');
      fold.scrollIntoView({block:'center'});
      fold.querySelector('input,button')?.focus({preventScroll:true});
    };
    $('day-checks').onclick = () => reveal('conscience');
    if ($('day-bills')) $('day-bills').onclick = () => reveal('dues');
    $('day-reflect').onclick = () => part==='afternoon' ? $('today-write').click() : WK.startStoic(part);
    if ($('day-complete')) $('day-complete').onclick = async e => {
      e.currentTarget.disabled = true;
      const saving = WK.completeToday(today,next);
      render();
      await saving;
      if (WK.user && !el.hidden) render();
    };
    $('today-write').onclick = () => WK.openEntry(null, { kind: 'journal', title: prompt });
  }
})();
