/* Hunt: find quotes worth keeping, like the app's Hunt page (and the Linux app
   Variety). A card shows one quote at a time; ← → or the buttons move through
   them; ♡ Keep saves it to your quotes (sql/19). The settings (authors,
   topics, words, length, sources, look) are shared with the app through
   hunt_settings (sql/22-hunt.sql), and so is the "Not for me" list.
   Wikiquote is read straight from the page; ZenQuotes, QuotationsPage and
   Goodreads go through the "hunt-fetch" helper (supabase/functions/hunt-fetch),
   because those sites don't let other websites read them. */
(function(){
  'use strict';
  const { $, esc } = WK;

  const SOURCES = [
    ['ZEN', 'ZenQuotes', 'Free quotes API. Random only, so authors and topics just filter what comes', true],
    ['WIKIQUOTE', 'Wikiquote', 'Author pages and topic pages (Courage, Love, Death…)', true],
    ['QPAGE', 'QuotationsPage', 'Random, by author, by subject', true],
    ['GOODREADS', 'Goodreads', 'The biggest collection, with tags for genres. Read from their pages: may stop working', false],
    ['MINE', 'My quotes', 'The quotes you already keep, mixed in', false]
  ];
  const TOPICS = ['wisdom', 'courage', 'discipline', 'success', 'leadership', 'love', 'friendship', 'faith', 'death', 'happiness',
    'money', 'work', 'time', 'fear', 'patience', 'humility', 'family', 'life', 'change', 'failure', 'hope', 'peace', 'humor', 'stoicism'];
  const SWATCHES = [0xFF1F5A47, 0xFF16302A, 0xFF1E3A5F, 0xFF4A2545, 0xFF7A3B2E, 0xFF3A3A3A, 0xFF000000, 0xFFC9932B];
  const DEFAULTS = { authors: [], topics: [], keywords: [], exclude: [], minLength: 20, maxLength: 240,
    sources: SOURCES.filter(s => s[3]).map(s => s[0]), background: 'colour', colour: 0xFF1F5A47, textSize: 26,
    position: 'middle', boxOpacity: 45, serif: true, wallpaper: false, wallpaperWhere: 'both', wallpaperHours: 6, wallpaperFrom: 'kept', banned: [], sites: [] };

  let set = Object.assign({}, DEFAULTS);
  let missing = false;          // sql/22 not run yet: settings stay in this browser
  let helperMissing = false;    // the hunt-fetch helper isn't deployed
  let queue = [], history = [], at = -1, seen = new Set();
  let loading = false, message = '', editing = false;

  WK.section({ name: 'hunt', label: 'Hunt', load, render, reset(){ set = Object.assign({}, DEFAULTS); queue = []; history = []; at = -1; seen = new Set(); } });

  async function load(){
    const { data, error } = await WK.db.from('hunt_settings').select('settings').maybeSingle();
    if (error){
      missing = error.code === 'PGRST205' || error.code === '42P01';
      if (!missing) throw error;
      try { set = Object.assign({}, DEFAULTS, JSON.parse(WK.store('wk_hunt') || '{}')); } catch (e) {}
      return;
    }
    missing = false;
    set = Object.assign({}, DEFAULTS, (data && data.settings) || {});
  }

  async function saveSettings(){
    if (missing){ WK.store('wk_hunt', JSON.stringify(set)); return true; }
    const { error } = await WK.db.from('hunt_settings').upsert([{ settings: set, updated_at: new Date().toISOString() }], { onConflict: 'owner_id' });
    if (error){ WK.toast('Not saved: ' + error.message); return false; }
    return true;
  }

  // The same key as the app, so "Not for me" works on both.
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 120);
  const css = n => '#' + (Number(n) & 0xFFFFFF).toString(16).padStart(6, '0');
  const words = s => [...new Set(String(s).split(/[,\n]/).map(x => x.trim()).filter(Boolean))];
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickN = (a, n) => shuffle(a.slice()).slice(0, n);

  // ---------- Wikiquote, read here ----------
  const WQ = 'https://en.wikiquote.org/w/api.php?origin=*&format=json&';
  const STOP = /^==+\s*(Disputed|Misattributed|Quotes about|About|See also|External links|Sources|References|Notes|Further reading)/i;
  const wikiClean = s => s.replace(/<ref[^>]*\/>/g, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '').replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[https?:\/\/\S+\s+([^\]]*)\]/g, '$1')
    .replace(/<[^>]+>/g, '').replace(/'''/g, '').replace(/''/g, '').replace(/\s+/g, ' ').trim();
  async function wq(url){ try { const r = await fetch(WQ + url, { headers: { 'Api-User-Agent': 'WangKalam website (personal quotes)' } }); return r.ok ? r.json() : null; } catch (e){ return null; } }
  async function wikiquote(name, isPerson){
    const found = await wq('action=query&list=search&srlimit=3&srnamespace=0&srsearch=' + encodeURIComponent(name));
    const titles = ((found && found.query && found.query.search) || []).map(x => x.title);
    let title = '', text = '';
    for (const t of titles){
      const p = await wq('action=parse&prop=wikitext&formatversion=2&redirects=1&page=' + encodeURIComponent(t));
      const w = p && p.parse && p.parse.wikitext;
      if (!w || /\{\{disambig/i.test(w) || /\{\{Disambiguation/i.test(w)) continue;
      title = t; text = w; break;
    }
    if (!text) return [];
    const link = 'https://en.wikiquote.org/wiki/' + title.replace(/ /g, '_');
    const lines = text.split('\n'), out = [];
    for (let i = 0; i < lines.length; i++){
      const l = lines[i];
      if (STOP.test(l)) break;
      if (!(l.startsWith('*') && !l.startsWith('**'))) continue;
      const raw = l.slice(1).trim();
      const next = lines[i + 1] || '';
      const sub = next.startsWith('**') && !next.startsWith('***') ? next.slice(2).trim() : null;
      const foreign = raw.startsWith("''") && raw.trimEnd().endsWith("''") && !raw.startsWith("'''");
      const words = wikiClean(foreign && sub ? sub : raw);
      const third = lines[i + 2] || '';
      const attribution = foreign ? (third.startsWith('***') ? wikiClean(third.slice(3)) : null) : (sub ? wikiClean(sub) : null);
      if (words.length <= 8) continue;
      const author = isPerson ? title : (attribution || '').split(',')[0].trim();
      const work = isPerson ? (attribution || '') : ((attribution || '').includes(',') ? attribution.slice(attribution.indexOf(',') + 1).trim() : '');
      if (author) out.push({ text: words, author, work: work.slice(0, 120), site: 'Wikiquote', link });
    }
    return out;
  }

  // ---------- the other three, through the helper ----------
  async function helper(source, kind, q, page, url){
    if (helperMissing) return [];
    try {
      const { data, error } = await WK.db.functions.invoke('hunt-fetch', { body: { source, kind, q: q || '', page: page || 1, url: url || '' } });
      if (error){ if (error.context && error.context.status === 404 || /not found|Failed to send/i.test(error.message || '')) helperMissing = true; return []; }
      return (data && data.quotes) || [];
    } catch (e){ return []; }
  }

  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  async function gather(s){
    const jobs = [];
    const authors = pickN(s.authors, 3), topics = pickN(s.topics, 3), page = 1 + Math.floor(Math.random() * 5);
    const on = k => s.sources.includes(k);
    const byFilter = q => (!authors.length || authors.some(a => q.author.toLowerCase().includes(a.toLowerCase())))
      && (!topics.length || topics.some(t => q.text.toLowerCase().includes(t.toLowerCase())));
    if (on('ZEN')) jobs.push(helper('zen', 'random').then(l => l.filter(byFilter)));
    if (on('WIKIQUOTE')){
      authors.forEach(a => jobs.push(wikiquote(a, true)));
      topics.forEach(t => jobs.push(wikiquote(cap(t), false)));
      if (!authors.length && !topics.length) jobs.push(wikiquote(cap(TOPICS[Math.floor(Math.random() * TOPICS.length)]), false));
    }
    if (on('QPAGE')){
      authors.forEach(a => jobs.push(helper('qpage', 'author', a)));
      topics.forEach(t => jobs.push(helper('qpage', 'topic', t)));
      if (!authors.length && !topics.length) jobs.push(helper('qpage', 'random'));
    }
    if (on('GOODREADS')){
      authors.forEach(a => jobs.push(helper('goodreads', 'author', a, page)));
      topics.forEach(t => jobs.push(helper('goodreads', 'topic', t, page)));
      s.keywords.slice(0, 2).forEach(k => jobs.push(helper('goodreads', 'search', k, page)));
      if (!authors.length && !topics.length && !s.keywords.length) jobs.push(helper('goodreads', 'random', '', page));
    }
    (s.sites || []).filter(x => x.on !== false && x.url).forEach(site => {
      if (site.url.includes('{q}')) [...new Set([...authors, ...topics, ...s.keywords.slice(0, 2)])].slice(0, 4).forEach(w => jobs.push(helper('site', 'random', w, 1, site.url)));
      else jobs.push(helper('site', 'random', '', 1, site.url).then(l => l.filter(q => (!authors.length || authors.some(a => (q.author + ' ' + q.text).toLowerCase().includes(a.toLowerCase())))
        && (!topics.length || topics.some(t => q.text.toLowerCase().includes(t.toLowerCase()))))));
    });
    if (on('MINE') && WK.quotes && WK.quotes.all) jobs.push(Promise.resolve(WK.quotes.all().filter(q => q.text && q.text.trim())
      .map(q => ({ text: q.text.trim(), author: q.by_whom || '', work: q.source || '', site: 'My quotes', link: '' })).filter(byFilter)));
    return (await Promise.all(jobs.map(j => j.catch(() => [])))).flat();
  }

  function fits(q, s){
    const t = q.text.toLowerCase(), k = norm(q.text);
    if (q.text.length < s.minLength || q.text.length > s.maxLength) return false;
    if ((s.banned || []).includes(k) || seen.has(k)) return false;
    if (s.exclude.some(x => x && (t.includes(x.toLowerCase()) || q.author.toLowerCase().includes(x.toLowerCase())))) return false;
    if (s.keywords.length && !s.keywords.some(x => t.includes(x.toLowerCase()))) return false;
    return true;
  }

  async function refill(s){
    const found = shuffle((await gather(s)).filter(q => fits(q, s)));
    const uniq = [], keys = new Set();
    found.forEach(q => { const k = norm(q.text); if (!keys.has(k)){ keys.add(k); uniq.push(q); } });
    // Mix the sites so one big page doesn't crowd out the rest.
    const bySite = {};
    uniq.forEach(q => (bySite[q.site] = bySite[q.site] || []).push(q));
    const lists = Object.values(bySite);
    while (lists.some(l => l.length)) lists.forEach(l => { if (l.length) queue.push(l.shift()); });
    return queue.length > 0;
  }

  async function next(s = set){
    if (at < history.length - 1){ at++; draw(); return; }
    if (!queue.length){
      loading = true; message = ''; draw();
      const ok = await refill(s);
      loading = false;
      if (!ok){
        message = !s.sources.length ? 'Switch on at least one source in Settings.'
          : helperMissing && !s.sources.some(x => x === 'WIKIQUOTE' || x === 'MINE') ? 'The hunt-fetch helper isn’t set up yet, so only Wikiquote and your own quotes work here.'
          : 'Nothing found. Loosen the hunt in Settings: fewer keywords, a longer maximum, more sources.';
        draw(); return;
      }
    }
    const q = queue.shift();
    seen.add(norm(q.text));
    history.push(q); if (history.length > 100) history.shift();
    at = history.length - 1;
    draw();
    if (queue.length < 3) refill(s).catch(() => {});
  }
  function back(){ if (at > 0){ at--; draw(); } }

  // ---------- drawing ----------
  const current = () => history[at] || null;
  function isKept(q){ return !!q && WK.quotes && WK.quotes.all && WK.quotes.all().some(x => norm(x.text || '') === norm(q.text)); }

  function cardHtml(q, s){
    const credit = q ? [q.author, q.work].filter(Boolean).join(', ') : '';
    return `<div class="hunt-card hunt-${esc(s.position)}" style="background:${css(s.colour)}">
      ${q ? `<div class="hunt-box ${s.serif ? 'serif' : ''}" style="background:rgba(0,0,0,${s.boxOpacity / 100});--hunt-size:${s.textSize}px">
          <p class="hunt-text">“${esc(q.text)}”</p>
          ${credit ? `<p class="hunt-by">— ${esc(credit)}</p>` : ''}
        </div>`
        : `<p class="hunt-msg">${loading ? 'Hunting…' : esc(message || 'Press Next to start.')}</p>`}
    </div>`;
  }

  function render(){
    const el = $('section-hunt');
    if (editing) return form(el);
    el.innerHTML = `
      <div class="section-head"><h1>Hunt</h1>
        <div class="toolbar"><button type="button" class="btn" id="hunt-mine">♥ My quotes${WK.quotes && WK.quotes.all ? ' (' + WK.quotes.all().length + ')' : ''}</button><button type="button" class="btn" id="hunt-settings">⚙ Settings</button></div></div>
      <p class="muted small">Find quotes worth keeping. ← and → move through them.</p>
      ${missing ? '<p class="muted small">To share these settings with the app, run <code>sql/22-hunt.sql</code> in Supabase. Until then they stay in this browser.</p>' : ''}
      ${helperMissing ? '<p class="muted small">ZenQuotes, QuotationsPage and Goodreads need the <code>hunt-fetch</code> helper on Supabase. Until it’s deployed, the hunt uses Wikiquote and your own quotes.</p>' : ''}
      <div class="hunt-wrap"><div id="hunt-card-slot"></div>
        <div class="hunt-side">
          <p class="muted small" id="hunt-from"></p>
          <div class="hunt-row" id="hunt-main"></div>
          <div class="hunt-row" id="hunt-more"></div>
          <section class="panel"><h2>Hunting for</h2><p class="small" id="hunt-for"></p>
            <button type="button" class="link" id="hunt-change">Change the hunt</button></section>
          ${set.sources.includes('ZEN') ? '<p class="muted small">Some quotes provided by <a href="https://zenquotes.io" target="_blank" rel="noopener">ZenQuotes.io</a></p>' : ''}
        </div></div>`;
    $('hunt-settings').onclick = $('hunt-change').onclick = () => { editing = true; render(); };
    $('hunt-mine').onclick = () => WK.quotes && WK.quotes.openList && WK.quotes.openList();
    draw();
    if (!current() && !loading) next();
  }

  function draw(){
    const slot = $('hunt-card-slot');
    if (!slot) return;
    const q = current(), kept = isKept(q);
    slot.innerHTML = cardHtml(q, set);
    $('hunt-from').textContent = q ? 'From ' + q.site + (loading ? ' · finding more…' : '') : '';
    $('hunt-main').innerHTML = `
      <button type="button" class="btn" data-h="back" ${at > 0 ? '' : 'disabled'}>‹ Back</button>
      <button type="button" class="btn ${kept ? '' : 'primary'}" data-h="keep" ${q && !kept ? '' : 'disabled'}>${kept ? '♥ Kept' : '♡ Keep'}</button>
      <button type="button" class="btn ${kept || !q ? 'primary' : ''}" data-h="next">Next ›</button>`;
    $('hunt-more').innerHTML = q ? `
      <button type="button" class="btn ghost small" data-h="copy">Copy</button>
      ${q.author ? `<button type="button" class="btn ghost small" data-h="more">More by ${esc(q.author.slice(0, 24))}</button>` : ''}
      ${q.link ? `<a class="btn ghost small" href="${esc(q.link)}" target="_blank" rel="noopener">Open ${esc(q.site)}</a>` : ''}
      <button type="button" class="btn ghost small" data-h="ban">Not for me</button>` : '';
    const s = set, hunt = [s.authors.length && 'authors: ' + s.authors.join(', '), s.topics.length && 'topics: ' + s.topics.join(', '),
      s.keywords.length && 'words: ' + s.keywords.join(', ')].filter(Boolean);
    $('hunt-for').textContent = hunt.length ? hunt.join(' · ') : 'Anything, from ' + [...SOURCES.filter(x => s.sources.includes(x[0])).map(x => x[1]),
      ...(s.sites || []).filter(x => x.on !== false).map(x => x.name || 'your site')].join(', ') + '.';
    document.querySelectorAll('[data-h]').forEach(b => b.onclick = () => act(b.dataset.h));
  }

  async function act(what){
    const q = current();
    if (what === 'next') return next();
    if (what === 'back') return back();
    if (!q) return;
    if (what === 'copy'){ try { await navigator.clipboard.writeText(`“${q.text}” — ${q.author}`); WK.toast('Copied'); } catch (e){ WK.toast('Couldn’t copy'); } }
    if (what === 'keep'){
      const { error } = await WK.db.from('quotes').insert([{ text: q.text, by_whom: q.author, source: q.work || q.site,
        note: q.link ? `Found on ${q.site}: ${q.link}` : '' }]);
      if (error){ WK.toast('Not kept: ' + error.message); return; }
      if (WK.quotes) await WK.quotes.load().catch(() => {});
      WK.toast('Kept. It’s in your quotes.');
      draw();
    }
    if (what === 'more'){
      queue = [];
      await next(Object.assign({}, set, { authors: [q.author], topics: [], keywords: [] }));
    }
    if (what === 'ban'){
      set.banned = [...new Set([...(set.banned || []), norm(q.text)])];
      saveSettings();
      history.splice(at, 1);
      at = history.length - 1;   // go on to a new one
      WK.toast('You won’t see that one again.');
      next();
    }
  }

  document.addEventListener('keydown', e => {
    if (!$('hunt-card-slot') || $('section-hunt').hidden || editing) return;
    if (/input|textarea|select/i.test((e.target && e.target.tagName) || '')) return;
    if (e.key === 'ArrowRight'){ e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft'){ e.preventDefault(); back(); }
  });

  // ---------- the settings form ----------
  function form(el){
    const s = set;
    el.innerHTML = `
      <div class="section-head"><h1>Hunt settings</h1>
        <div class="toolbar"><button type="button" class="btn" id="hunt-cancel">Cancel</button><button type="button" class="btn primary" id="hunt-save">Save</button></div></div>
      <p class="muted small">${missing ? 'Saved in this browser until <code>sql/22-hunt.sql</code> is run.' : 'Shared with the app.'}</p>
      <div class="hunt-form">
        <section class="panel food-form">
          <h2>What to hunt</h2>
          <p class="muted small">Separate with commas. Leave a box empty for anything.</p>
          <label>Authors <input name="authors" value="${esc(s.authors.join(', '))}" placeholder="Seneca, Marcus Aurelius, Maya Angelou"></label>
          <label>Topics and genres <input name="topics" value="${esc(s.topics.join(', '))}" placeholder="courage, discipline, love"></label>
          <div class="hunt-chips">${TOPICS.map(t => `<button type="button" class="hunt-chip${s.topics.map(x => x.toLowerCase()).includes(t) ? ' on' : ''}" data-topic="${t}">${t}</button>`).join('')}</div>
          <label>Must contain one of these words <input name="keywords" value="${esc(s.keywords.join(', '))}"></label>
          <label>Never show quotes with these words or authors <input name="exclude" value="${esc(s.exclude.join(', '))}"></label>
          <div class="food-pair">
            <label>Shortest (letters) <input type="number" name="minLength" min="0" max="400" value="${s.minLength}"></label>
            <label>Longest (letters) <input type="number" name="maxLength" min="40" max="800" value="${s.maxLength}"></label>
          </div>
        </section>
        <section class="panel food-form">
          <h2>Where to look</h2>
          ${SOURCES.map(([k, l, hint]) => `<label class="check hunt-src"><input type="checkbox" name="src" value="${k}"${s.sources.includes(k) ? ' checked' : ''}>
            <span><b>${l}</b><br><span class="muted small">${hint}</span></span></label>`).join('')}
          <h3 class="small">Your sites</h3>
          <p class="muted small">Any page or feed with quotes. Put <code>{q}</code> in the address where a search word goes, and the hunt fills in your authors, topics and words.</p>
          <div id="hunt-sites"></div>
          <div class="hunt-site-add">
            <input id="hunt-site-name" placeholder="Name, e.g. AZQuotes" maxlength="40">
            <input id="hunt-site-url" placeholder="https://example.com/quotes/{q}" maxlength="300">
            <button type="button" class="btn small" id="hunt-site-add">Add</button>
          </div>
          ${(s.banned || []).length ? `<button type="button" class="link" id="hunt-unban">Show the ${s.banned.length} “not for me” quotes again</button>` : ''}
        </section>
        <section class="panel food-form">
          <h2>How it looks</h2>
          ${s.background === 'photos' ? '<p class="muted small">Your photos are on the phone; the website uses the colour.</p>' : ''}
          <div class="hunt-swatches">${SWATCHES.map(c => `<button type="button" class="hunt-swatch${c === Number(s.colour) ? ' on' : ''}" data-colour="${c}" style="background:${css(c)}" aria-label="Colour"></button>`).join('')}</div>
          <div class="food-pair">
            <label>Words <select name="serif"><option value="1"${s.serif ? ' selected' : ''}>Serif</option><option value="0"${s.serif ? '' : ' selected'}>Plain</option></select></label>
            <label>Where <select name="position">${['top', 'middle', 'bottom'].map(p => `<option value="${p}"${p === s.position ? ' selected' : ''}>${cap(p)}</option>`).join('')}</select></label>
          </div>
          <label>Size <input type="range" name="textSize" min="16" max="40" value="${s.textSize}"></label>
          <label>Box behind the words <input type="range" name="boxOpacity" min="0" max="90" value="${s.boxOpacity}"></label>
          <div id="hunt-preview"></div>
          <p class="muted small">The phone wallpaper is set in the app.</p>
        </section>
      </div>`;
    const read = () => {
      const f = n => el.querySelector(`[name=${n}]`);
      const colour = Number((el.querySelector('.hunt-swatch.on') || {}).dataset ? el.querySelector('.hunt-swatch.on').dataset.colour : s.colour);
      return Object.assign({}, s, {
        authors: words(f('authors').value), topics: words(f('topics').value), keywords: words(f('keywords').value), exclude: words(f('exclude').value),
        minLength: Math.max(0, Number(f('minLength').value) || 0), maxLength: Math.max(40, Number(f('maxLength').value) || 240),
        sources: [...el.querySelectorAll('[name=src]:checked')].map(x => x.value),
        colour, serif: f('serif').value === '1', position: f('position').value, textSize: Number(f('textSize').value), boxOpacity: Number(f('boxOpacity').value),
        sites: sites.slice()
      });
    };
    // Your sites: kept in this list until Save; "Test" saves them first, since the helper only reads saved sites.
    let sites = (s.sites || []).map(x => Object.assign({ on: true }, x));
    const okUrl = u => { try { const x = new URL(u.replace('{q}', 'x')); return /^https?:$/.test(x.protocol); } catch (e){ return false; } };
    const drawSites = () => {
      $('hunt-sites').innerHTML = sites.length ? sites.map((x, i) => `<div class="hunt-site">
          <label class="check"><input type="checkbox" data-site-on="${i}"${x.on !== false ? ' checked' : ''}> <b>${esc(x.name || 'Website')}</b></label>
          <span class="muted small hunt-site-url">${esc(x.url)}</span>
          <span class="hunt-site-tools">${x.url.includes('{q}') ? `<input class="hunt-site-word" data-site-word="${i}" value="courage" aria-label="Test word">` : ''}
            <button type="button" class="btn ghost small" data-site-test="${i}">Test</button>
            <button type="button" class="btn danger small" data-site-del="${i}">Remove</button></span>
          <p class="small hunt-site-result" id="hunt-site-result-${i}"></p>
        </div>`).join('') : '<p class="muted small">No sites yet.</p>';
      el.querySelectorAll('[data-site-on]').forEach(b => b.onchange = () => { sites[b.dataset.siteOn].on = b.checked; });
      el.querySelectorAll('[data-site-del]').forEach(b => b.onclick = () => { sites.splice(Number(b.dataset.siteDel), 1); drawSites(); });
      el.querySelectorAll('[data-site-test]').forEach(b => b.onclick = async () => {
        const i = Number(b.dataset.siteTest), site = sites[i], out = $('hunt-site-result-' + i);
        b.disabled = true; out.textContent = 'Testing…';
        set = read(); await saveSettings();
        const word = site.url.includes('{q}') ? (el.querySelector(`[data-site-word="${i}"]`) || {}).value || 'courage' : '';
        const found = await helper('site', 'random', word, 1, site.url);
        b.disabled = false;
        out.textContent = found.length ? `Found ${found.length}. For example: “${found[0].text.slice(0, 140)}”${found[0].author ? ' — ' + found[0].author : ''}`
          : helperMissing ? 'The hunt-fetch helper isn’t reachable.' : 'No quotes found on that page. Try a page that lists quotes, or the site’s feed (RSS).';
      });
    };
    drawSites();
    $('hunt-site-add').onclick = () => {
      const name = $('hunt-site-name').value.trim(), url = $('hunt-site-url').value.trim();
      if (!okUrl(url)){ WK.toast('Give a full web address, starting with https://'); return; }
      if (sites.some(x => x.url === url)){ WK.toast('That site is already in the list.'); return; }
      sites.push({ name, url, on: true });
      $('hunt-site-name').value = ''; $('hunt-site-url').value = '';
      drawSites();
    };
    const preview = () => { $('hunt-preview').innerHTML = cardHtml({ text: 'The best time to plant a tree was 20 years ago. The second best time is now.', author: 'Proverb', work: '' }, read()); };
    preview();
    el.querySelectorAll('input, select').forEach(x => x.oninput = x.onchange = preview);
    el.querySelectorAll('[data-topic]').forEach(b => b.onclick = () => {
      const f = el.querySelector('[name=topics]'), have = words(f.value), t = b.dataset.topic;
      const on = have.some(x => x.toLowerCase() === t);
      f.value = (on ? have.filter(x => x.toLowerCase() !== t) : [...have, t]).join(', ');
      b.classList.toggle('on', !on);
    });
    el.querySelectorAll('[data-colour]').forEach(b => b.onclick = () => { el.querySelectorAll('[data-colour]').forEach(x => x.classList.remove('on')); b.classList.add('on'); preview(); });
    const unban = $('hunt-unban');
    if (unban) unban.onclick = () => { s.banned = []; unban.remove(); };
    $('hunt-cancel').onclick = () => { editing = false; render(); };
    $('hunt-save').onclick = async () => {
      const n = read();
      if (n.minLength >= n.maxLength){ WK.toast('The shortest must be less than the longest.'); return; }
      const before = JSON.stringify([set.authors, set.topics, set.keywords, set.exclude, set.minLength, set.maxLength, set.sources, set.sites]);
      set = n;
      if (!(await saveSettings())) return;
      if (before !== JSON.stringify([n.authors, n.topics, n.keywords, n.exclude, n.minLength, n.maxLength, n.sources, n.sites])){ queue = []; history = history.slice(0, at + 1); }
      editing = false;
      WK.toast('Saved. Hunting with the new settings.');
      render();
      if (!queue.length) next();
    };
  }
})();
