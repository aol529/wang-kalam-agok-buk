/* Focus timer: the Pomodoro method from the burnout card. 25 minutes of
   focus, 5 of rest, 15 after every fourth round. Drawn as a panel on the
   Today page. It runs on an end time kept in this browser, so a reload
   or a tab switch doesn't lose it; the rounds are counted per day. While
   focusing it shows the day's frog (planner.js), or else its intention. */
(function(){
  const { esc } = WK;

  const MODES = {
    focus: { label: 'Focus', min: 25 },
    short: { label: 'Short break', min: 5 },
    long:  { label: 'Long break', min: 15 }
  };

  // One record per account. Store a task ID only, never its text.
  let key='',state;
  function read(k){try{return JSON.parse(WK.store(k));}catch{return null;}}
  const keep=()=>WK.store(key,JSON.stringify(state));
  function sync(){
    const next='wk_focus9_'+WK.user?.id;
    if(next===key)return;
    key=next;
    const old=WK.store('wk_focus9_migrated')?null:read('wk_focus_rounds');
    const timer=WK.store('wk_focus9_migrated')?null:read('wk_focus');
    state=read(key)||{mode:'focus',left:1500000,...timer,target:4,task:'',history:old?.date?{[old.date]:old.n}:{}};
    keep();WK.store('wk_focus9_migrated','1');
  }
  function rounds(date=WK.isoDate()){return state.history[date]||0;}
  function record(){
    const day=WK.isoDate(new Date(state.ends));
    state.history[day]=rounds(day)+1;
    for(const d of Object.keys(state.history))if(d<WK.addDays(WK.isoDate(),-6))delete state.history[d];
    return rounds(day);
  }
  window.addEventListener('storage',e=>{
    if(key&&e.key===key&&e.newValue){state=read(key);if(state&&WK.user)redraw();}
  });
  const leftMs = () => state.ends ? Math.max(0, state.ends - Date.now()) : state.left;
  const pad = n => String(n).padStart(2, '0');
  const clock = ms => { const s = Math.ceil(ms / 1000); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); };

  function setMode(mode){
    state = { ...state, ends:null, mode, left: MODES[mode].min * 60000 };
    keep();
  }

  // A focus round ends: count it, then rest (long after every fourth).
  function finish(){
    const was = state.mode;
    if (was === 'focus'){ setMode(record() % 4 === 0 ? 'long' : 'short'); }
    else setMode('focus');
    chime();
    WK.toast(was === 'focus' ? 'Round done. Take a ' + MODES[state.mode].min + '-minute break.' : 'Break over. Back to one thing.');
    redraw();
  }
  function chime(){
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.25].forEach(t => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.15, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.4);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.4);
      });
    } catch (e) {}
  }

  function panel(){
    sync();
    const m = MODES[state.mode], n = rounds();
    const plan = WK.planFor ? WK.planFor(WK.isoDate()) : null;
    const frog = plan && plan.items.find(i => i.frog && !i.done);
    const tasks=(plan?.items||[]).filter(i=>!i.done);
    const picked=tasks.find(i=>i.id===state.task);
    const on = picked?.text || frog?.text || plan?.intention || tasks[0]?.text;
    const days=Array.from({length:7},(_,i)=>WK.addDays(WK.isoDate(),i-6));
    const total=days.reduce((v,d)=>v+rounds(d),0);
    return `
      <section class="panel focus mode-${state.mode}">
        <h2>Focus timer <span class="muted small">${n} round${n === 1 ? '' : 's'} today</span></h2>
        <div class="focus-modes" role="group" aria-label="Mode">${Object.keys(MODES).map(k => `
          <button type="button" data-focus-mode="${k}" aria-pressed="${k === state.mode}">${esc(MODES[k].label)}</button>`).join('')}
        </div>
        <div class="focus-clock" id="focus-clock" aria-live="off">${clock(leftMs())}</div>
        ${state.mode === 'focus' && on ? `<p class="focus-on muted small">On: <b>${esc(on)}</b></p>` : ''}
        <label class="ft-field">Today’s task<select id="ft-task">
          <option value="">Automatic priority</option>
          ${tasks.map(i=>`<option value="${esc(i.id)}" ${picked===i?'selected':''}>${esc(i.text)}</option>`).join('')}
        </select></label>
        <div class="focus-actions">
          <button type="button" class="btn primary" id="focus-go">${state.ends ? 'Pause' : leftMs() < m.min * 60000 ? 'Resume' : 'Start'}</button>
          <button type="button" class="btn ghost small" id="focus-reset">Reset</button>
          <button type="button" class="btn ghost small" id="focus-skip">Skip</button>
        </div>
        <label class="ft-field">Daily target<select id="ft-target">${[1,2,3,4,5,6,7,8,9,10,11,12].map(i=>`<option value="${i}" ${state.target===i?'selected':''}>${i} × 25 min</option>`).join('')}</select></label>
        <progress class="ft-progress" aria-label="Daily target" value="${Math.min(n,state.target)}" max="${state.target}"></progress>
        <p>${n*25} of ${state.target*25} min · ${n>=state.target?'Target reached':(state.target-n)+' rounds left'}</p>
        <details class="ft-week"><summary>Last 7 days · ${total*25} min</summary>
          ${days.map(d=>`<div><span>${esc(WK.fmtDate(d))}</span><progress aria-label="${d}" value="${rounds(d)}" max="${Math.max(state.target,...days.map(d=>rounds(d)))}"></progress><b>${rounds(d)*25} min</b></div>`).join('')}
          <p class="muted small">Completed rounds on this browser only. Breaks and skipped rounds are excluded.</p>
        </details>
      </section>`;
  }

  function hint(){
    sync();
    return state.ends?MODES[state.mode].label+' running':rounds()+'/'+state.target+' rounds';
  }
  function redraw(){
    const clock=document.getElementById('focus-clock');
    if(!clock)return;
    const old=clock.closest('.focus'),fold=old.closest('[data-fold]');
    const active=old.contains(document.activeElement)?document.activeElement:null;
    const open=old.querySelector('.ft-week').open;
    const template=document.createElement('template');
    template.innerHTML=panel().trim();
    const next=template.content.firstElementChild;
    old.replaceWith(next);
    bind(next);
    next.querySelector('.ft-week').open=open;
    const status=fold?.querySelector('summary span');
    if(status)status.textContent=hint();
    const selector=active?.id?'#'+active.id:active?.dataset.focusMode?'[data-focus-mode="'+active.dataset.focusMode+'"]':active?.tagName==='SUMMARY'?'.ft-week summary':null;
    if(selector)next.querySelector(selector)?.focus({preventScroll:true});
  }
  function bind(el){
    el.querySelectorAll('[data-focus-mode]').forEach(b => { b.onclick = () => { if(state.mode!==b.dataset.focusMode)setMode(b.dataset.focusMode); redraw(); }; });
    const go = el.querySelector('#focus-go');
    if (!go) return;
    el.querySelector('#ft-task').onchange=e=>{state.task=e.target.value;keep();redraw();};
    el.querySelector('#ft-target').onchange=e=>{state.target=+e.target.value;keep();redraw();};
    go.onclick = () => {
      if(state.ends && !leftMs())return finish();
      state = state.ends ? { ...state, ends:null, left: leftMs() } : { ...state, ends: Date.now() + state.left };
      keep(); redraw();
    };
    el.querySelector('#focus-reset').onclick = () => { setMode(state.mode); redraw(); };
    el.querySelector('#focus-skip').onclick = () => { setMode(state.mode === 'focus' ? 'short' : 'focus'); redraw(); };
  }

  // Ticks every second wherever you are in the site; the round ends on time
  // even when Today isn't open.
  setInterval(() => {
    if (!WK.user?.id) return;
    sync();
    if (!state.ends) return;
    if (leftMs() <= 0){ finish(); return; }
    const c = document.getElementById('focus-clock');
    if (c && c.offsetParent) c.textContent = clock(leftMs());
  }, 1000);

  WK.focus = { panel, bind, hint };
})();
