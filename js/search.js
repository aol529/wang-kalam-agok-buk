/* Search: one box for everything you've written. Journal entries and
   letters, goals, photo captions, blog posts and day plans (the plan's
   intention, its tasks and the evening review). Opens from the Search
   button in the top bar, the one on Today, or the "/" key. Journal,
   goals, photos and posts are already loaded; day plans older than the
   loaded weeks are asked of the database. */
(function(){
  const { $, esc } = WK;
  let timer = null, seq = 0;

  function dialog(){
    let d = $('search-dialog');
    if (d) return d;
    d = document.createElement('dialog');
    d.id = 'search-dialog';
    d.className = 'wide-dialog search-dialog';
    d.setAttribute('aria-label', 'Search');
    d.innerHTML = `
      <form method="dialog" class="search-form">
        <div class="search-bar">
          <input type="search" id="search-q" placeholder="Search journal, goals, letters, photos, plans…" autocomplete="off" aria-label="Search">
          <button type="submit" class="btn ghost small" value="close">Close</button>
        </div>
        <div id="search-results" class="search-results" aria-live="polite"></div>
      </form>`;
    document.body.appendChild(d);
    const q = d.querySelector('#search-q');
    q.oninput = () => { clearTimeout(timer); timer = setTimeout(() => run(q.value), 180); };
    q.onkeydown = e => {
      if (e.key === 'Enter'){ e.preventDefault(); const first = d.querySelector('[data-hit]'); if (first) first.click(); }
    };
    return d;
  }

  WK.openSearch = function(){
    if (!$('app') || $('app').hidden) return;   // signed out
    const d = dialog();
    if (!d.open) d.showModal();
    const q = d.querySelector('#search-q');
    q.select();
    run(q.value);
  };

  // Words must all appear (in any order), case and accents ignored.
  const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const words = q => fold(q).split(/\s+/).filter(Boolean);
  const hits = (ws, ...fields) => { const t = fold(fields.join(' ')); return ws.every(w => t.includes(w)); };
  // A short piece of the text around the first word found.
  function snippet(text, ws){
    text = String(text || '').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    const f = fold(text);
    let at = -1;
    for (const w of ws){ const i = f.indexOf(w); if (i >= 0 && (at < 0 || i < at)) at = i; }
    const start = Math.max(0, at - 50);
    let s = (start ? '…' : '') + text.slice(start, start + 150) + (start + 150 < text.length ? '…' : '');
    s = esc(s);
    ws.forEach(w => { if (w.length > 1) s = s.replace(new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>'); });
    return s;
  }

  async function run(q){
    const out = $('search-results');
    const ws = words(q);
    const mine = ++seq;
    if (!ws.length){ out.innerHTML = '<p class="muted small search-hint">Type a word or two. Everything you’ve written is searched: journal, letters, goals, photos, blog posts and day plans.</p>'; return; }

    const groups = [];
    const entries = WK.entries ? WK.entries() : [];
    const journal = entries.filter(e => e.kind !== 'letter' && hits(ws, e.title, e.body, e.gratitude, (e.areas || []).join(' ')));
    const letters = entries.filter(e => e.kind === 'letter' && hits(ws, e.title, e.body, e.to_whom));
    const goals = (WK.goals ? WK.goals() : []).filter(g => hits(ws, g.title, g.notes, g.next_step, g.category));
    const photos = (WK.gallery ? WK.gallery() : []).filter(p => hits(ws, p.caption, p.category));
    const posts = (WK.posts ? WK.posts() : []).filter(p => hits(ws, p.title, p.body, p.category));
    const byDate = (a, b) => String(b.entry_date || '').localeCompare(String(a.entry_date || ''));

    if (journal.length) groups.push({ name: 'Journal', items: journal.sort(byDate).map(e => ({
      key: 'entry:' + e.id, title: e.title || 'Untitled', meta: e.entry_date ? WK.fmtDate(e.entry_date) : '', text: snippet([e.body, e.gratitude].filter(Boolean).join(' · '), ws) })) });
    if (letters.length) groups.push({ name: 'Letters to the future', items: letters.sort(byDate).map(e => ({
      key: 'entry:' + e.id, title: e.title || 'Letter', meta: e.to_whom ? 'To ' + e.to_whom : '', text: snippet(e.body, ws) })) });
    if (goals.length) groups.push({ name: 'Goals', items: goals.map(g => ({
      key: 'goal:' + g.id, title: (g.done ? '✓ ' : '') + g.title, meta: g.category || '', text: snippet([g.next_step, g.notes].filter(Boolean).join(' · '), ws) })) });
    if (photos.length) groups.push({ name: 'Photos', items: photos.map(p => ({
      key: 'photo:' + p.id, title: p.caption || 'Photo', meta: [p.category, p.taken_on ? WK.fmtDate(p.taken_on) : ''].filter(Boolean).join(' · '), text: '' })) });
    if (posts.length) groups.push({ name: 'Blog', items: posts.map(p => ({
      key: 'post:' + p.id, title: p.title || 'Post', meta: [p.status === 'draft' ? 'Draft' : '', p.published_on ? WK.fmtDate(p.published_on) : ''].filter(Boolean).join(' · '), text: snippet(p.body, ws) })) });
    draw(out, groups, true);

    // Day plans: from the database, so every day is searched, not only
    // the weeks the Planner has open. Matched on the first word, then
    // checked against all of them here (tasks included).
    const like = '%' + ws[0].replace(/[%_,()*\\]/g, '') + '%';
    if (like.length < 3) return draw(out, groups, false);
    try {
      const { data, error } = await WK.db.from('day_plans').select('plan_date,intention,items,review')
        .or(`intention.ilike.${like},review.ilike.${like}`).order('plan_date', { ascending: false }).limit(60);
      if (error) throw error;
      // Tasks live in a list inside each plan, which the database query
      // above can't look into: add the days the Planner already has.
      const seen = new Set();
      const rows = (data || []).concat(WK.loadedPlans ? WK.loadedPlans() : []).filter(p => {
        if (seen.has(p.plan_date)) return false;
        seen.add(p.plan_date);
        return hits(ws, p.intention, p.review, (p.items || []).map(i => i.text).join(' '));
      });
      if (mine !== seq) return;
      if (rows.length) groups.push({ name: 'Day plans', items: rows.sort((a, b) => b.plan_date.localeCompare(a.plan_date)).map(p => ({
        key: 'plan:' + p.plan_date, title: p.intention || 'Plan', meta: WK.fmtDate(p.plan_date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
        text: snippet([(p.items || []).map(i => i.text).join(' · '), p.review].filter(Boolean).join(' · '), ws) })) });
    } catch (e) { /* offline: the rest still shows */ }
    if (mine === seq) draw(out, groups, false);
  }

  function draw(out, groups, more){
    const n = groups.reduce((s, g) => s + g.items.length, 0);
    out.innerHTML = (n ? `<p class="muted small search-count">${n} found${more ? '…' : ''}</p>` : more ? '<p class="muted small">Searching…</p>' : '<p class="empty">Nothing found.</p>') +
      groups.map(g => `<section class="search-group"><h3>${esc(g.name)} <span class="muted small">${g.items.length}</span></h3>
        <ul>${g.items.slice(0, 30).map(it => `<li><button type="button" class="search-hit" data-hit="${esc(it.key)}">
          <b>${esc(it.title)}</b>${it.meta ? `<span class="muted small">${esc(it.meta)}</span>` : ''}
          ${it.text ? `<span class="search-snip">${it.text}</span>` : ''}</button></li>`).join('')}</ul>
        ${g.items.length > 30 ? `<p class="muted small">and ${g.items.length - 30} more: add a word to narrow it down.</p>` : ''}</section>`).join('');
    out.querySelectorAll('[data-hit]').forEach(b => b.onclick = () => open(b.dataset.hit));
  }

  function open(key){
    const at = key.indexOf(':'), kind = key.slice(0, at), id = key.slice(at + 1);
    $('search-dialog').close();
    if (kind === 'entry') WK.openEntry((WK.entries() || []).find(e => e.id === id));
    else if (kind === 'goal') WK.openGoal(WK.goals().find(g => g.id === id));
    else if (kind === 'photo' && WK.viewPhoto) WK.viewPhoto(id);
    else if (kind === 'post' && WK.readPost) WK.readPost(id);
    else if (kind === 'plan'){ WK.planGo(id); WK.show('planner'); }
  }

  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector('dialog[open]')) return;
    e.preventDefault();
    WK.openSearch();
  });
  document.addEventListener('DOMContentLoaded', () => {
    const b = $('search-open');
    if (b) b.onclick = () => WK.openSearch();
  });
})();
