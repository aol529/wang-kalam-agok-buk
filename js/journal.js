/* Journal: dated entries tagged by life area, with a mood and what you're
   grateful for. A prompt a day from the life path. Any entry can be marked
   "for the future": it then appears in Legacy too. Letters (Legacy) are
   entries of kind 'letter' and share the same editor. The Stoic review
   starts a morning or evening entry from its questions. "Blog it" saves
   an entry and starts a blog post from it. */
(function(){
  const { $, esc } = WK;
  const F = WK.F;

  let entries = [];           // journal entries and letters, newest first
  const JM=WK.journalMonth;
  const emptyFilters=()=>({q:'',area:'',children:false,practice:'',mood:'',thanks:false});
  let filter=emptyFilters(), view='timeline', picked=WK.isoDate(), limit=40, generation=0;
  let loading=true, failed=false;

  // Read by Today and Legacy.
  WK.entries = () => entries;
  WK.journalReady = () => !loading && !failed;

  WK.section({ name: 'journal', label: 'Journal', load, render, reset(){ generation++; entries=[]; filter=emptyFilters(); view='timeline'; picked=WK.isoDate(); limit=40; loading=true; failed=false; if (WK.quotes) WK.quotes.reset(); } });

  async function load(){
    const ticket=++generation, rows=new Map();
    loading=true; failed=false;
    try {
      for(let from=0; ;){
        const {data,error}=await WK.db.from('journal_entries').select('*')
          .order('entry_date',{ascending:false}).order('created_at',{ascending:false})
          .order('id',{ascending:false}).range(from,from+499);
        if(ticket!==generation) return;
        if(error) throw error;
        if(!data?.length) break;
        for(const row of data) rows.set(row.id,row);
        from+=data.length;
      }
      entries=[...rows.values()];
    } catch(err){ if(ticket===generation) failed=true; throw err; }
    finally { if(ticket===generation) loading=false; }
    // Quotes load with the Journal: its quote of the day, and the newest on Today.
    if (WK.quotes) await WK.quotes.load().catch(err => console.warn('Quotes did not load:', err.message));
  }
  function sortEntries(){
    entries.sort((a, b) => (b.entry_date || '').localeCompare(a.entry_date || '') || (b.created_at || '').localeCompare(a.created_at || ''));
  }

  // The day's prompt, the same all day, in turn through the list.
  WK.promptOfDay = (iso) => {
    const n = Math.floor(WK.parseDate(iso || WK.isoDate()).getTime() / 86400000);
    return F.JOURNAL_PROMPTS[((n % F.JOURNAL_PROMPTS.length) + F.JOURNAL_PROMPTS.length) % F.JOURNAL_PROMPTS.length];
  };

  // Start today's Stoic morning or evening entry, or reopen it if it's
  // already written. `lead` goes above the questions (the Planner's notes).
  WK.startStoic = (key, iso, lead) => {
    const t = F.STOIC[key];
    const day = iso || WK.isoDate();
    const had = entries.find(e => e.kind === 'journal' && e.entry_date === day && e.title === t.title);
    if (had) return openEntry(had);
    const body = F.STOIC.body(t, lead);
    openEntry(null, { kind: 'journal', entry_date: day, title: t.title, body, areas: ['Personal Development'] });
    // Put the cursor under the first question.
    const at = body.indexOf(t.headings[0]) + t.headings[0].length + 1;
    $('entry-form').body.setSelectionRange(at, at);
    $('entry-form').body.scrollTop = 0;
  };

  // The practice in full, word for word. The Way in Legacy shows it too.
  WK.stoicText = () => {
    const S = F.STOIC;
    return `
            <p>The Stoics didn't leave a formal "journaling method," but several of them describe a daily review practice in enough detail that we can reconstruct the criteria.</p>
            <p><b>Seneca's evening review</b> (<i>On Anger</i>, Book 3) is the most explicit. He says he learned it from the philosopher Sextius. Each night, once the lamp was out and the house was quiet, Seneca went back over his whole day, word by word and deed by deed. He asked himself three things:</p>
            <ul><li>What bad habit have I cured today?</li><li>What fault have I resisted?</li><li>In what way am I better?</li></ul>
            <p>He treated it as a trial in which he was both judge and defendant, but a fair judge, not a harsh one. If he found a fault, he named it, resolved to do better, and then forgave himself ("I'll pardon you this time"). The point was correction, not self-punishment.</p>
            <p><b>Epictetus</b> (<i>Discourses</i> 3.10) recommended the Pythagorean <i>Golden Verses</i>: don't let sleep come until you've gone over each act of the day. The three questions there are:</p>
            <ul><li>Where did I go wrong?</li><li>What did I do?</li><li>What duty did I leave undone?</li></ul>
            <p>He adds that you should rebuke yourself for what was wrong and take satisfaction in what was good. He also stressed sorting events by his central distinction: what was in my control (my judgments, choices, responses) and what wasn't. A good review asks whether you handled the things in your power well and stayed calm about the rest.</p>
            <p><b>Marcus Aurelius</b> shows the practice in action. The <i>Meditations</i> is literally his private notebook, titled roughly "To Himself." His entries suggest a <b>morning</b> counterpart to the evening review. In Book 2 he starts the day by expecting to meet difficult people, ungrateful, arrogant, or dishonest ones, and reminds himself that they act from ignorance, that they're his kin, and that nothing they do can harm his character. Much of his writing is him repeating principles to himself until they stick, rather than recording events.</p>
            <p><b>Putting it together, the criteria were roughly:</b></p>
            <ol>${S.criteria.map(c => `<li>${esc(c)}</li>`).join('')}</ol>
            <p>The goal was moral progress (<i>prokopē</i>), measured by how you used your judgment, not by what happened to you.</p>`;
  };

  function stoicPanel(){
    const S = F.STOIC;
    return `
      <section class="stoic-card">
        <div class="stoic-head">
          <span class="prompt-label">The Stoic review</span>
          <button type="button" class="btn small" data-stoic="morning">${S.morning.icon} ${esc(S.morning.label)}</button>
          <button type="button" class="btn small" data-stoic="evening">${S.evening.icon} ${esc(S.evening.label)}</button>
        </div>
        <details>
          <summary>Where it comes from, and the six criteria</summary>
          <div class="stoic-text">${WK.stoicText()}
          </div>
        </details>
      </section>`;
  }

  function monthBar(m){
    return `<div class="jm-nav">
      <button type="button" class="btn ghost" data-shift="-1" aria-label="Previous month">‹</button>
      <input type="month" aria-label="Journal month" id="jm-month" value="${m}">
      <button type="button" class="btn ghost" data-shift="1" aria-label="Next month">›</button>
      <button type="button" class="btn small" id="jm-today">Today</button></div>`;
  }
  function calendar(journal,m,today){
    const counts=new Map();
    for(const e of journal) counts.set(e.entry_date,(counts.get(e.entry_date)||0)+1);
    const days=+JM.end(m).slice(-2),offset=(WK.parseDate(m+'-01').getDay()+6)%7;
    const rows=journal.filter(e=>e.entry_date===picked);
    const label=WK.fmtDate(picked,{weekday:'long',month:'long',day:'numeric'});
    return `<div class="jm-calendar"><section class="panel">
      <div class="jm-days">${['Mo','Tu','We','Th','Fr','Sa','Su'].map(x=>`<span>${x}</span>`).join('')}
        ${Array.from({length:days},(_,i)=>{
          const d=m+'-'+String(i+1).padStart(2,'0'),n=counts.get(d)||0;
          return `<button type="button" class="jm-cell level-${Math.min(3,n)}" data-jdate="${d}" aria-label="${d}, ${n} entries"
            aria-pressed="${d===picked}" ${d===today?'aria-current="date"':''} ${i?'':'style="grid-column:'+(offset+1)+'"'}>
            <b>${i+1}</b><small>${n||'·'}</small></button>`;
        }).join('')}
      </div><p class="muted small">Numbers below dates count entries. A dot means no entries.</p>
      </section><section><h2>${esc(label)}</h2>
      <button type="button" class="btn" id="jm-write">Write for this date</button>
      <div class="entries" id="j-list">${rows.length?rows.map(entryCard).join(''):'<p class="empty">No entries for this date.</p>'}</div></section></div>`;
  }
  function insights(journal,m,today){
    if(m>today.slice(0,7)) return '<p class="empty">Choose this month or an earlier one for insights.</p>';
    const s=JM.summary(journal,m,today),rated=s.moods.reduce((n,v)=>n+v,0);
    const has=journal.some(e=>e.title===JM.title(m));
    const bar=(label,n,max)=>`<div class="jm-bar"><span>${esc(label)}</span><progress value="${n}" max="${max||1}" aria-label="${esc(label)}"></progress><b>${n}</b></div>`;
    return `<div class="jm-totals">${[['Entries',s.count],['Writing days',s.days],['Best streak',s.best+(s.best===1?' day':' days')],['Gratitude notes',s.thanks]].map(([l,n])=>`<div><b>${n}</b><span>${l}</span></div>`).join('')}</div>
      <p class="muted">Previous month${m===today.slice(0,7)?' through day '+s.through:''} · ${s.prior} writing days</p>
      <section class="panel jm-review"><div><h2>Monthly reflection</h2>
        <p>Look back at what you learned and choose one action for next month.</p></div>
        <button type="button" class="btn primary" id="jm-reflect">${has?'Open reflection':'Start reflection'}</button></section>
      <div class="jm-charts"><section class="panel"><h2>Mood check-ins · ${rated}</h2>
      ${rated?s.moods.map((n,i)=>bar(F.MOODS[i]+' '+(i+1)+'/5',n,rated)).join(''):'<p class="muted">No moods recorded.</p>'}</section>
      <section class="panel"><h2>Life areas</h2>${s.areas.map(([a,n])=>bar(a,n,s.count)).join('')||'<p class="muted">No areas tagged.</p>'}</section></div>
      <p class="muted small">Through today. Excludes letters, planner recovery copies, health logs and saved reports. One entry can cover several life areas.</p>`;
  }
  function render(){
    const el=$('section-journal'),today=WK.isoDate(),m=picked.slice(0,7);
    const journal=entries.filter(e=>e.kind==='journal');
    const head=`<div class="section-head"><h1>Journal</h1><button type="button" class="btn primary" id="entry-new">+ New entry</button></div>
      <div class="subtabs jm-tabs">${['timeline','calendar','insights'].map(k=>`<button type="button" data-jview="${k}" aria-pressed="${k===view}">${k[0].toUpperCase()+k.slice(1)}</button>`).join('')}</div>`;
    el.innerHTML=head;
    $('entry-new').onclick=()=>openEntry(null,{kind:'journal'});
    el.querySelectorAll('[data-jview]').forEach(b=>b.onclick=()=>{view=b.dataset.jview;render();});
    if(loading||failed){
      el.insertAdjacentHTML('beforeend',loading?'<p>Loading journal…</p>':'<p>Could not load the journal. <button id="j-retry" class="btn">Retry</button></p>');
      if(!loading) $('j-retry').onclick=async()=>{const task=load();render();try{await task;}catch{}render();};
      return;
    }
    if(view!=='timeline'){
      el.insertAdjacentHTML('beforeend',monthBar(m)+(view==='calendar'?calendar(journal,m,today):insights(journal,m,today)));
      const change=d=>{picked=d;render();};
      el.querySelectorAll('[data-shift]').forEach(b=>b.onclick=()=>change(JM.shift(m,+b.dataset.shift)+'-01'));
      $('jm-month').onchange=e=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)) change(e.target.value+'-01');};
      $('jm-today').onclick=()=>change(today);
      el.querySelectorAll('[data-jdate]').forEach(b=>b.onclick=()=>{change(b.dataset.jdate);el.querySelector('[data-jdate][aria-pressed="true"]')?.focus({preventScroll:true});});
      if(view==='calendar'){
        $('jm-write').onclick=()=>openEntry(null,{kind:'journal',entry_date:picked});
        wireList($('j-list'));
      } else if($('jm-reflect')) $('jm-reflect').onclick=()=>{
        const existing=journal.find(e=>e.title===JM.title(m));
        openEntry(existing||null,JM.draft(m,JM.summary(journal,m,today),today));
      };
      return;
    }
    el.insertAdjacentHTML('beforeend',`
      <details class="jm-guides"><summary>Daily quote & Stoic prompts</summary>
      ${WK.quotes ? WK.quotes.card('day') : ''}${stoicPanel()}</details>
      <div class="filters">
        <input type="search" id="j-search" placeholder="Search entries" value="${esc(filter.q)}">
        <select id="j-area" aria-label="Life area">
          <option value="">All life areas</option>
          ${F.CATEGORIES.map(c => `<option value="${esc(c.name)}"${filter.area === c.name ? ' selected' : ''}>${c.icon} ${esc(c.name)}</option>`).join('')}
        </select>
        <select id="j-practice" aria-label="Kind of entry">
          <option value="">All entries</option>
          ${['evening', 'morning'].map(k => `<option value="${k}"${filter.practice === k ? ' selected' : ''}>${F.STOIC[k].icon} ${esc(F.STOIC[k].label)}s</option>`).join('')}
        </select>
        <label class="toggle"><input type="checkbox" id="j-children"${filter.children ? ' checked' : ''}> For the future</label>
      </div>
      <div class="jm-options">
        <select id="j-mood" aria-label="Filter mood"><option value="">Any mood</option>${F.MOODS.map((v,i)=>`<option value="${i+1}" ${filter.mood===String(i+1)?'selected':''}>${v} ${i+1}/5</option>`).join('')}</select>
        <label class="check"><input type="checkbox" id="j-thanks" ${filter.thanks?'checked':''}> With gratitude</label>
        <button type="button" class="btn small ghost" id="j-clear">Reset filters</button>
      </div><p id="j-count" class="muted small" role="status"></p><div id="j-list"></div>`);
    WK.quotes?.bind(el);
    el.querySelectorAll('[data-stoic]').forEach(b=>b.onclick=()=>WK.startStoic(b.dataset.stoic));
    for(const [id,key] of Object.entries({search:'q',area:'area',practice:'practice',children:'children',mood:'mood',thanks:'thanks'})){
      const field=$('j-'+id);
      field[id==='search'?'oninput':'onchange']=()=>{filter[key]=field.type==='checkbox'?field.checked:field.value;limit=40;drawList();};
    }
    $('j-clear').onclick=()=>{filter=emptyFilters();limit=40;render();};
    drawList();
  }
  function drawList(){
    const q=filter.q.trim().toLowerCase();
    const list=entries.filter(e=>e.kind==='journal' &&
      (!filter.area||e.areas?.includes(filter.area)) && (!filter.children||e.for_children) &&
      (!filter.practice||F.STOIC.of(e)?.key===filter.practice) &&
      (!filter.mood||e.mood===Number(filter.mood)) && (!filter.thanks||e.gratitude?.trim()) &&
      (!q||[e.title,e.body,e.gratitude,e.entry_date].join(' ').toLowerCase().includes(q)));
    $('j-count').textContent=list.length+' matching '+(list.length===1?'entry':'entries');
    const root=$('j-list');
    root.innerHTML=(list.length?groupByMonth(list.slice(0,limit)):'<p class="empty">No entries match. Reset filters or write a new entry.</p>')+
      (list.length>limit?'<button type="button" class="btn" id="j-more">Show older entries</button>':'');
    if($('j-more')) $('j-more').onclick=()=>{limit+=40;drawList();};
    wireList(root);
  }

  function groupByMonth(list){
    let html = '', month = '';
    list.forEach(e => {
      const m = (e.entry_date || '').slice(0, 7);
      if (m !== month){
        if (month) html += '</div>';
        month = m;
        html += `<h2 class="month">${esc(WK.fmtDate(m + '-01', { month: 'long', year: 'numeric' }))}</h2><div class="entries">`;
      }
      html += entryCard(e);
    });
    return html + '</div>';
  }
  function entryCard(e){
    const excerpt = (e.body || '').slice(0, 240) + ((e.body || '').length > 240 ? '…' : '');
    return `
      <article class="entry" data-entry="${e.id}" tabindex="0">
        <div class="entry-date"><b>${WK.parseDate(e.entry_date).getDate()}</b><span>${esc(WK.fmtDate(e.entry_date, { weekday: 'short' }))}</span></div>
        <div class="entry-body">
          <h3>${e.mood ? `<span class="mood">${F.MOODS[e.mood - 1]}</span>` : ''}${esc(e.title || 'Untitled')}
            ${e.kind === 'letter' ? `<span class="chip">Letter${e.to_whom ? ' to ' + esc(e.to_whom) : ''}</span>` : ''}
            ${e.for_children && e.kind !== 'letter' ? '<span class="chip legacy-chip" title="For the future">🌳 For the future</span>' : ''}</h3>
          ${excerpt ? `<p class="entry-excerpt">${esc(excerpt)}</p><p class="entry-full">${esc(e.body)}</p>` : ''}
          ${e.gratitude ? `<p class="entry-full"><b>Grateful for:</b> ${esc(e.gratitude)}</p>` : ''}
          ${(e.areas || []).length ? `<div class="entry-areas">${e.areas.map(a => `<span title="${esc(a)}">${F.catOf(a).icon} ${esc(a)}</span>`).join('')}</div>` : ''}
        </div>
      </article>`;
  }
  WK.entryCard = entryCard;
  // A new journal entry, filled in (Practice's "Write it").
  WK.openNewEntry = preset => openEntry(null, Object.assign({ kind: 'journal' }, preset));
  function wireList(root){
    const index=new Map(entries.map(e=>[e.id,e]));
    root.querySelectorAll('[data-entry]').forEach(el => {
      const e = index.get(el.dataset.entry);
      el.onclick = () => openEntry(e);
      el.onkeydown = ev => { if (ev.key === 'Enter') openEntry(e); };
    });
  }
  WK.wireEntries = wireList;

  /* ---------------------------- Entry dialog --------------------------- */
  let editing = null;
  let kind = 'journal';
  // A new entry gets its id when the dialog opens, so pictures can be added before saving.
  let entryId = null, saved = false;

  function openEntry(e, preset){
    const form = $('entry-form');
    form.classList.remove('quiet');
    const quiet = $('quiet');
    quiet.setAttribute('aria-pressed','false');
    quiet.textContent = 'Focus mode';
    quiet.onclick = () => {
      const active = form.classList.toggle('quiet');
      quiet.setAttribute('aria-pressed', String(active));
      quiet.textContent = active ? 'Show details' : 'Focus mode';
      form.body.focus();
    };
    function countWords(){
      const n = (form.body.value.match(/\S+/g) || []).length;
      $('words').textContent = n + (n === 1 ? ' word' : ' words');
    }
    form.body.oninput = countWords;
    queueMicrotask(countWords);
    editing = e || null;
    const v = e || Object.assign({ kind: 'journal', entry_date: WK.isoDate(), areas: [], for_children: false }, preset);
    kind = v.kind || 'journal';
    const letter = kind === 'letter';
    $('entry-dialog-title').textContent = (e ? 'Edit ' : 'New ') + (letter ? 'letter' : 'entry');
    form.entry_date.value = v.entry_date || WK.isoDate();
    form.title.value = v.title || '';
    form.body.value = v.body || '';
    form.body.placeholder = letter ? 'Dear …' : 'What happened, what you thought, what you learned';
    form.gratitude.value = v.gratitude || '';
    form.for_children.checked = letter || !!v.for_children;
    form.to_whom.value = v.to_whom || '';
    form.open_on.value = v.open_on || '';
    form.querySelectorAll('input[name="mood"]').forEach(r => { r.checked = Number(r.value) === (v.mood || 0); });
    form.querySelectorAll('input[name="areas"]').forEach(c => { c.checked = (v.areas || []).includes(c.value); });
    form.querySelectorAll('.journal-only').forEach(x => { x.hidden = letter; });
    form.querySelectorAll('.letter-only').forEach(x => { x.hidden = !letter; });
    $('entry-delete').hidden = !e;
    $('entry-blog').hidden = letter;
    $('entry-error').textContent = '';
    entryId = e ? e.id : crypto.randomUUID(); saved = !!e;
    if (WK.pics) WK.pics.mount($('entry-pics'), 'entry', entryId);
    $('entry-dialog').showModal();
    (v.title ? form.body : form.title).focus();
  }
  WK.openEntry = openEntry;

  document.addEventListener('DOMContentLoaded', () => {
    const dlg = $('entry-dialog');
    const form = $('entry-form');
    form.querySelector('.mood-pick').innerHTML = F.MOODS.map((m, i) =>
      `<label title="Mood ${i + 1}"><input type="radio" name="mood" value="${i + 1}"><span>${m}</span></label>`).join('');
    // Click the chosen mood again to clear it.
    form.querySelectorAll('input[name="mood"]').forEach(r => {
      r.onclick = () => { if (r.dataset.was === '1'){ r.checked = false; } form.querySelectorAll('input[name="mood"]').forEach(x => { x.dataset.was = x.checked ? '1' : ''; }); };
    });
    form.querySelector('.area-pick').innerHTML = F.CATEGORIES.map(c =>
      `<label><input type="checkbox" name="areas" value="${esc(c.name)}"><span>${c.icon} ${esc(c.name)}</span></label>`).join('');
    $('entry-cancel').onclick = () => dlg.close();
    // A new entry closed without saving takes its pictures with it.
    dlg.addEventListener('close', () => { if (!saved && entryId && WK.pics) WK.pics.dropAll('entry', entryId); });

    // Save the open entry. Returns the saved row, or null if it wasn't saved.
    async function saveEntry(){
      const body = form.body.value.trim(), title = form.title.value.trim();
      if (!body && !title){ form.body.focus(); return null; }
      const btn = $('entry-save');
      btn.disabled = true; btn.textContent = 'Saving…';
      $('entry-error').textContent = '';
      const mood = form.querySelector('input[name="mood"]:checked');
      const fields = {
        kind,
        entry_date: form.entry_date.value || WK.isoDate(),
        title, body,
        areas: [...form.querySelectorAll('input[name="areas"]:checked')].map(c => c.value),
        mood: kind === 'journal' && mood ? Number(mood.value) : null,
        gratitude: kind === 'journal' ? form.gratitude.value.trim() : '',
        for_children: kind === 'letter' || form.for_children.checked,
        to_whom: kind === 'letter' ? form.to_whom.value.trim() : '',
        open_on: kind === 'letter' && form.open_on.value ? form.open_on.value : null,
        updated_at: new Date().toISOString()
      };
      try {
        const q = editing ? WK.db.from('journal_entries').update(fields).eq('id', editing.id) : WK.db.from('journal_entries').insert([Object.assign({ id: entryId }, fields)]);
        const { data, error } = await q.select().single();
        if (error) throw error;
        const i = entries.findIndex(x => x.id === data.id);
        entries=entries.slice(); // Invalidate date summaries on edits too.
        if (i >= 0) entries[i] = data; else entries.push(data);
        sortEntries();
        editing = data; saved = true;
        return data;
      } catch (err){
        $('entry-error').textContent = 'Not saved: ' + err.message;
        return null;
      } finally {
        btn.disabled = false; btn.textContent = 'Save';
      }
    }

    form.onsubmit = async ev => {
      ev.preventDefault();
      const wasNew = !editing;
      if (!await saveEntry()) return;
      dlg.close();
      WK.refresh();
      WK.toast(!wasNew ? 'Saved.' : (kind === 'letter' ? 'Letter kept.' : 'Entry saved.'));
    };

    // Save the entry, then carry it to the Blog as a draft post.
    $('entry-blog').onclick = async () => {
      const e = await saveEntry();
      if (!e) return;
      dlg.close();
      WK.blogIt({ title: e.title, body: e.body, category: (e.areas || [])[0] || 'Personal Development', source_entry_id: e.id });
    };

    $('entry-delete').onclick = async () => {
      if (!editing || !confirm('Delete "' + (editing.title || 'this entry') + '"?')) return;
      const { error } = await WK.db.from('journal_entries').delete().eq('id', editing.id);
      if (error){ $('entry-error').textContent = 'Not deleted: ' + error.message; return; }
      if (WK.pics) WK.pics.dropAll('entry', editing.id);
      entries = entries.filter(x => x.id !== editing.id);
      dlg.close();
      WK.refresh();
      WK.toast('Deleted.');
    };
  });
})();
