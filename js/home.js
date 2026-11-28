/* Home: running the house, in one tab (sql/16-home.sql).
   Due        what needs doing now: chores and upkeep due, food running low or
              going off, papers about to expire
   Chores     repeating housework: every N days, tick when done, it comes back
   Upkeep     maintenance on an interval, with a log of each time (cost, who)
   Pantry     what's in the house; running-low lines go to the Shopping list
   Papers     warranties, receipts, manuals, contracts, with the file and expiry
   Contacts   the people who keep the house going
   Guide      how to use Home, and checklists of the fundamentals (home-guide.js)
   One dialog (#home-dialog) edits a line of any of them. Shared with the app. */
(function(){
  const { $, esc } = WK;

  const PARTS = [['due', 'Due'], ['chores', 'Chores'], ['upkeep', 'Upkeep'], ['pantry', 'Pantry'], ['docs', 'Papers'], ['contacts', 'Contacts'], ['guide', 'Guide']];
  const TABLE = { chores: 'home_chores', upkeep: 'home_upkeep', pantry: 'home_pantry', docs: 'home_docs', contacts: 'home_contacts' };
  const BUCKET = 'home-docs';
  const KINDS = [['warranty', 'Warranty'], ['receipt', 'Receipt'], ['manual', 'Manual'], ['contract', 'Contract'], ['other', 'Other']];

  const G = WK.HOME_GUIDE;
  let part = WK.store('wk_home_part') || '';
  let data = { chores: [], upkeep: [], log: [], pantry: [], docs: [], contacts: [] };
  let missing = false;
  let checks = new Set();       // ticked Guide items (home_checks)
  let checksMissing = false;    // sql/17-home-checks.sql not run yet
  let openHow = false;

  WK.section({ name: 'home', label: 'Home', load, render, reset(){ data = { chores: [], upkeep: [], log: [], pantry: [], docs: [], contacts: [] }; missing = false; checks = new Set(); } });

  async function load(){
    const q = (t, order) => WK.db.from(t).select('*').order(order);
    const res = await Promise.all([q('home_chores', 'name'), q('home_upkeep', 'name'), q('home_upkeep_log', 'done_on'),
      q('home_pantry', 'name'), q('home_docs', 'title'), q('home_contacts', 'name')]);
    const bad = res.find(r => r.error);
    if (bad){ missing = bad.error.code === 'PGRST205' || bad.error.code === '42P01'; if (missing) return; throw bad.error; }
    missing = false;
    [data.chores, data.upkeep, data.log, data.pantry, data.docs, data.contacts] = res.map(r => r.data || []);
    const c = await WK.db.from('home_checks').select('key');
    checksMissing = !!c.error;
    checks = new Set((c.data || []).map(r => r.key));
    // First visit with an empty Home: start on the Guide.
    if (!part) part = ['chores', 'upkeep', 'pantry', 'docs', 'contacts'].some(k => data[k].length) ? 'due' : 'guide';
  }

  // ---------- dates ----------
  const today = () => WK.isoDate();
  const daysTo = iso => Math.round((WK.parseDate(iso) - WK.parseDate(today())) / 864e5);
  function when(iso){
    if (!iso) return '';
    const d = daysTo(iso);
    if (d < -1) return `${-d} days late`;
    if (d === -1) return 'yesterday';
    if (d === 0) return 'today';
    if (d === 1) return 'tomorrow';
    if (d < 14) return `in ${d} days`;
    return WK.fmtDate(iso);
  }
  const lateCls = iso => iso && daysTo(iso) < 0 ? ' late' : iso && daysTo(iso) === 0 ? ' due' : '';
  const every = n => !n ? 'once' : n === 1 ? 'every day' : n === 7 ? 'every week' : n % 7 === 0 && n < 70 ? `every ${n / 7} weeks`
    : n === 30 || n === 31 ? 'every month' : n === 365 ? 'every year' : `every ${n} days`;
  const kes = n => 'KES ' + Math.round(Number(n) || 0).toLocaleString('en-KE');
  const num = n => (Math.round(Number(n) * 100) / 100).toString();
  const isLow = p => p.low_at != null && Number(p.qty) <= Number(p.low_at);

  // ---------- drawing ----------
  function render(){
    const el = $('section-home');
    if (missing){
      el.innerHTML = '<div class="section-head"><h1>Home</h1></div><p class="empty">Run <code>sql/16-home.sql</code> in Supabase to start Home.</p>';
      return;
    }
    el.innerHTML = `
      <div class="section-head">
        <h1>Home</h1>
        <div class="toolbar">${part === 'due' || part === 'guide' ? '' : `<button type="button" class="btn primary" id="home-add">+ ${addLabel()}</button>`}</div>
      </div>
      <div class="subtabs home-tabs" role="tablist">${PARTS.map(([k, l]) =>
        `<button type="button" role="tab" data-part="${k}" aria-selected="${k === part}">${l}${k === 'due' && dueCount() ? ` <span class="home-badge">${dueCount()}</span>` : ''}</button>`).join('')}</div>
      ${G && G.tips[part] ? `<p class="muted small home-tip">💡 ${esc(G.tips[part])}</p>` : ''}
      <div class="home-body">${({ due, chores, upkeep, pantry, docs, contacts, guide })[part]()}</div>`;
    if (!part) part = 'due';
    el.querySelectorAll('[data-part]').forEach(b => b.onclick = () => { part = b.dataset.part; WK.store('wk_home_part', part); render(); });
    const add = $('home-add');
    if (add) add.onclick = () => edit(part, null);
    bind(el);
  }

  const addLabel = () => ({ chores: 'Chore', upkeep: 'Upkeep', pantry: 'Item', docs: 'Paper', contacts: 'Contact' })[part];

  function dueItems(){
    const soon = (iso, n) => iso && daysTo(iso) <= n;
    return {
      chores: data.chores.filter(c => soon(c.next_due, 0)),
      upkeep: data.upkeep.filter(u => soon(u.next_due, 14)),
      low: data.pantry.filter(isLow),
      off: data.pantry.filter(p => soon(p.expires_on, 7)),
      docs: data.docs.filter(d => soon(d.expires_on, 90)),
    };
  }
  const dueCount = () => { const d = dueItems(); return d.chores.length + d.upkeep.filter(u => daysTo(u.next_due) <= 0).length; };

  function due(){
    const d = dueItems();
    const box = (title, rows, empty) => `<section class="panel home-box"><h2>${title}</h2>${rows.length ? `<ul class="home-list">${rows.join('')}</ul>` : `<p class="empty">${empty}</p>`}</section>`;
    const onList = new Set((WK.shopNames ? WK.shopNames() : []).map(n => n.toLowerCase()));
    const lowToAdd = d.low.filter(p => !onList.has(p.name.toLowerCase()));
    return `<div class="home-due">
      ${box('Chores today', d.chores.map(choreRow), 'Nothing due. The house is in order.')}
      ${box('Upkeep in the next 2 weeks', d.upkeep.map(upkeepRow), 'No upkeep due soon.')}
      <section class="panel home-box"><h2>Pantry</h2>
        ${d.low.length || d.off.length ? `<ul class="home-list">${[...d.low.map(p => pantryRow(p)), ...d.off.filter(p => !isLow(p)).map(p => pantryRow(p))].join('')}</ul>` : '<p class="empty">Nothing running low or going off.</p>'}
        ${lowToAdd.length ? `<button type="button" class="btn small" data-to-shop>Add ${lowToAdd.length} running low to Shopping</button>` : ''}
      </section>
      ${box('Papers expiring in 90 days', d.docs.map(docRow), 'No warranties or contracts ending soon.')}
    </div>`;
  }

  const list = (rows, empty) => rows.length ? `<ul class="home-list panel">${rows.join('')}</ul>` : `<p class="empty">${empty}</p>`;
  const byDue = (a, b) => (a.next_due || '9999') < (b.next_due || '9999') ? -1 : (a.next_due || '9999') > (b.next_due || '9999') ? 1 : a.name.localeCompare(b.name);

  function chores(){
    const open = data.chores.filter(c => c.next_due).sort(byDue), done = data.chores.filter(c => !c.next_due);
    return list(open.map(choreRow), 'No chores yet. Add the ones that keep coming back: sweeping, laundry, the bins, watering.')
      + (done.length ? `<h3 class="home-sub">Done</h3>${list(done.map(choreRow), '')}` : '');
  }
  function choreRow(c){
    return `<li class="home-row${lateCls(c.next_due)}" data-kind="chores" data-id="${c.id}">
      ${c.next_due ? `<button type="button" class="btn small home-tick" data-done title="Done">✓</button>` : '<span class="home-tick-done">✓</span>'}
      <div class="home-main" data-open><b>${esc(c.name || 'Chore')}</b>
        <span class="muted small">${[every(c.every_days), c.who && esc(c.who), c.last_done && 'last ' + WK.fmtDate(c.last_done)].filter(Boolean).join(' · ')}</span></div>
      <span class="home-when">${c.next_due ? when(c.next_due) : ''}</span>
    </li>`;
  }

  function upkeep(){
    return list([...data.upkeep].sort(byDue).map(upkeepRow), 'Nothing yet. Think: water filter, gas refill, generator or car service, fumigation, the water tank.');
  }
  function upkeepRow(u){
    const logs = data.log.filter(l => l.item_id === u.id);
    const spent = logs.reduce((t, l) => t + (Number(l.cost) || 0), 0);
    const who = data.contacts.find(c => c.id === u.contact_id);
    return `<li class="home-row${lateCls(u.next_due)}" data-kind="upkeep" data-id="${u.id}">
      <button type="button" class="btn small home-tick" data-log title="Log it done">✓</button>
      <div class="home-main" data-open><b>${esc(u.name || 'Upkeep')}</b>
        <span class="muted small">${[u.location && esc(u.location), every(u.every_days), who && esc(who.name), u.last_done && 'last ' + WK.fmtDate(u.last_done),
          logs.length && `${logs.length}× · ${kes(spent)}`].filter(Boolean).join(' · ')}</span></div>
      <span class="home-when">${u.next_due ? when(u.next_due) : ''}</span>
    </li>`;
  }

  function pantry(){
    const rows = [...data.pantry].sort((a, b) => (a.location || '').localeCompare(b.location || '') || a.name.localeCompare(b.name));
    const low = data.pantry.filter(isLow).length;
    return (low ? `<p><button type="button" class="btn small" data-to-shop>Add what's running low to Shopping</button></p>` : '')
      + list(rows.map(p => pantryRow(p, true)), 'Nothing yet. Add what you keep in: flour, rice, oil, soap, gas…');
  }
  function pantryRow(p, steppers){
    const off = p.expires_on && daysTo(p.expires_on) <= 7;
    return `<li class="home-row${isLow(p) ? ' late' : ''}" data-kind="pantry" data-id="${p.id}">
      ${steppers ? `<button type="button" class="btn small home-step" data-qty="-1" aria-label="One less">−</button>` : ''}
      <div class="home-main" data-open><b>${esc(p.name || 'Item')}</b>
        <span class="muted small">${[`${num(p.qty)}${p.unit ? ' ' + esc(p.unit) : ''}`, p.location && esc(p.location), isLow(p) && 'running low',
          p.expires_on && (off ? 'use by ' + when(p.expires_on) : 'use by ' + WK.fmtDate(p.expires_on))].filter(Boolean).join(' · ')}</span></div>
      ${steppers ? `<button type="button" class="btn small home-step" data-qty="1" aria-label="One more">+</button>` : ''}
    </li>`;
  }

  function docs(){
    const rows = [...data.docs].sort((a, b) => (a.expires_on || '9999').localeCompare(b.expires_on || '9999') || a.title.localeCompare(b.title));
    return list(rows.map(docRow), 'Nothing yet. Keep the TV warranty, the lease, the fridge manual, big receipts.');
  }
  function docRow(d){
    const kind = (KINDS.find(k => k[0] === d.kind) || KINDS[4])[1];
    return `<li class="home-row${d.expires_on && daysTo(d.expires_on) < 0 ? ' late' : ''}" data-kind="docs" data-id="${d.id}">
      <span class="home-kind">${kind}</span>
      <div class="home-main" data-open><b>${esc(d.title || 'Paper')}</b>
        <span class="muted small">${[d.expires_on && (daysTo(d.expires_on) < 0 ? 'ended ' : 'ends ') + WK.fmtDate(d.expires_on), d.note && esc(d.note)].filter(Boolean).join(' · ')}</span></div>
      ${d.file_path ? `<button type="button" class="btn small" data-file>Open</button>` : ''}
    </li>`;
  }

  function contacts(){
    return list(data.contacts.map(c => `<li class="home-row" data-kind="contacts" data-id="${c.id}">
      <div class="home-main" data-open><b>${esc(c.name || 'Contact')}</b>
        <span class="muted small">${[c.role && esc(c.role), c.address && esc(c.address)].filter(Boolean).join(' · ')}</span></div>
      ${c.phone ? `<a class="btn small" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">Call</a>` : ''}
    </li>`), 'Nothing yet. The plumber, electrician, landlord, gas delivery, the fundi you trust.');
  }

  // ---------- the Guide ----------
  const same = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
  /** The Home line an item became, if any. */
  function lineFor(a){
    if (!a) return null;
    if (a.kind === 'chores' || a.kind === 'upkeep' || a.kind === 'pantry') return data[a.kind].find(x => same(x.name, a.name));
    if (a.kind === 'docs') return data.docs.find(x => same(x.title, a.title));
    if (a.kind === 'contacts') return data.contacts.find(x => (x.role || '').toLowerCase().includes(a.role.toLowerCase()));
    return null;
  }
  const doneItem = (l, i) => !!lineFor(i.add) || checks.has(l.key + '.' + i.key);

  function guide(){
    if (!G) return '<p class="empty">The guide didn’t load.</p>';
    return `<section class="panel home-how">
        <p>${esc(G.intro)}</p>
        <button type="button" class="btn ghost small" data-how>${openHow ? 'Hide' : 'How Home works'}</button>
        ${openHow ? `<dl>${G.how.map(h => `<dt>${esc(h.title)}</dt><dd>${esc(h.text)}</dd>`).join('')}</dl>` : ''}
      </section>
      ${checksMissing ? '<p class="muted small">To tick items you already have, run <code>sql/17-home-checks.sql</code> in Supabase. “+ Add” works now.</p>' : ''}
      <div class="home-due">${G.lists.map(l => {
        const n = l.items.filter(i => doneItem(l, i)).length;
        return `<section class="panel home-box home-check">
          <h2>${l.icon} ${esc(l.title)} <span class="muted small">${n} of ${l.items.length}</span></h2>
          <p class="muted small">${esc(l.why)}</p>
          <div class="home-bar"><span style="width:${Math.round(100 * n / l.items.length)}%"></span></div>
          <ul class="home-list">${l.items.map(i => {
            const line = lineFor(i.add), done = doneItem(l, i);
            return `<li class="home-row${done ? ' checked' : ''}" data-check="${l.key}.${i.key}">
              <input type="checkbox" ${done ? 'checked' : ''} ${line || checksMissing ? 'disabled' : ''} aria-label="Have it">
              <span class="home-main-text">${esc(i.text)}</span>
              ${line ? '<span class="muted small">in Home</span>' : i.add ? `<button type="button" class="btn small" data-add-item title="Add to Home">+ Add</button>` : ''}
            </li>`;
          }).join('')}</ul>
        </section>`;
      }).join('')}</div>`;
  }

  async function tick(key, on){
    if (on) checks.add(key); else checks.delete(key);
    render();
    const r = on ? await WK.db.from('home_checks').upsert([{ key, done_on: today() }], { onConflict: 'owner_id,key' })
      : await WK.db.from('home_checks').delete().eq('key', key);
    if (r.error){ WK.toast('Not saved: ' + r.error.message); if (on) checks.delete(key); else checks.add(key); render(); }
  }

  async function addItem(a){
    const t = today();
    if (a.kind === 'docs') return edit('docs', { title: a.title, kind: a.docKind || 'other' });
    if (a.kind === 'contacts') return edit('contacts', { role: a.role });
    const row = a.kind === 'pantry' ? { name: a.name, unit: a.unit || '', qty: 0, low_at: a.low ?? null }
      : { name: a.name, every_days: a.every || null, next_due: t, ...(a.location ? { location: a.location } : {}) };
    const { data: saved, error } = await WK.db.from(TABLE[a.kind]).insert([row]).select().single();
    if (error){ WK.toast('Not added: ' + error.message); return; }
    data[a.kind].push(saved);
    WK.toast('Added to ' + ({ chores: 'Chores', upkeep: 'Upkeep', pantry: 'Pantry' })[a.kind] + (a.kind === 'pantry' ? '. Set how much you have.' : ', due today. Change the date if it’s not.'));
    render();
  }

  function bind(el){
    const how = el.querySelector('[data-how]');
    if (how) how.onclick = () => { openHow = !openHow; render(); };
    el.querySelectorAll('[data-check]').forEach(li => {
      const [lk, ik] = li.dataset.check.split('.');
      const item = G.lists.find(l => l.key === lk).items.find(i => i.key === ik);
      const box = li.querySelector('input[type=checkbox]');
      if (box && !box.disabled) box.onchange = () => tick(li.dataset.check, box.checked);
      const add = li.querySelector('[data-add-item]');
      if (add) add.onclick = () => addItem(item.add);
    });
    el.querySelectorAll('[data-id]').forEach(li => {
      const kind = li.dataset.kind, it = data[kind].find(x => x.id === li.dataset.id);
      if (!it) return;
      const open = li.querySelector('[data-open]');
      if (open) open.onclick = () => edit(kind, it);
      const done = li.querySelector('[data-done]');
      if (done) done.onclick = () => choreDone(it);
      const log = li.querySelector('[data-log]');
      if (log) log.onclick = () => edit('log', { item_id: it.id, done_on: today() });
      li.querySelectorAll('[data-qty]').forEach(b => b.onclick = () => bump(it, Number(b.dataset.qty)));
      const file = li.querySelector('[data-file]');
      if (file) file.onclick = () => openFile(it);
    });
    el.querySelectorAll('[data-to-shop]').forEach(b => b.onclick = toShopping);
  }

  // ---------- actions ----------
  async function update(kind, it, patch){
    Object.assign(it, patch);
    const { error } = await WK.db.from(TABLE[kind]).update({ ...patch, updated_at: new Date().toISOString() }).eq('id', it.id);
    if (error) WK.toast('Not saved: ' + error.message);
    render();
  }

  function choreDone(c){
    const t = today();
    update('chores', c, { last_done: t, next_due: c.every_days ? WK.addDays(t, c.every_days) : null });
    WK.toast('✓ ' + (c.name || 'Done') + (c.every_days ? ' · next ' + when(WK.addDays(t, c.every_days)) : ''));
  }

  const qtyTimers = {};
  function bump(p, n){
    p.qty = Math.max(0, Number(p.qty) + n);
    render();
    clearTimeout(qtyTimers[p.id]);
    qtyTimers[p.id] = setTimeout(() => update('pantry', p, { qty: p.qty }), 500);
  }

  async function toShopping(){
    const onList = new Set((WK.shopNames ? WK.shopNames() : []).map(n => n.toLowerCase()));
    const low = data.pantry.filter(p => isLow(p) && !onList.has(p.name.toLowerCase()));
    if (!low.length){ WK.toast('Already on the shopping list.'); return; }
    const { error } = await WK.db.from('shopping_items').insert(low.map((p, i) => ({ name: p.name, qty: p.unit ? '1 ' + p.unit : '', sort: 1000 + i })));
    if (error){ WK.toast('Not added: ' + error.message); return; }
    WK.toast(`Added ${low.length} to Shopping.`);
    if (WK.shopReload) await WK.shopReload();
    render();
  }

  async function openFile(d){
    const { data: s, error } = await WK.db.storage.from(BUCKET).createSignedUrl(d.file_path, 600);
    if (error){ WK.toast('Could not open: ' + error.message); return; }
    window.open(s.signedUrl, '_blank', 'noopener');
  }

  // ---------- the one dialog ----------
  const FIELDS = {
    chores: [['name', 'Chore', 'text', 'e.g. Change the bedsheets'], ['every_days', 'Every how many days (empty = once)', 'number', '7'],
      ['next_due', 'Next due', 'date'], ['who', 'Who does it', 'text', 'Optional'], ['note', 'Note', 'textarea']],
    upkeep: [['name', 'What', 'text', 'e.g. Water filter'], ['location', 'Where', 'text', 'Optional'],
      ['every_days', 'Every how many days (empty = once)', 'number', '90'], ['next_due', 'Next due', 'date'],
      ['contact_id', 'Who does it', 'contact'], ['note', 'Note', 'textarea']],
    log: [['done_on', 'Done on', 'date'], ['cost', 'Cost (KES)', 'number', 'Optional'], ['by_whom', 'Done by', 'text', 'Optional'], ['note', 'Note', 'textarea']],
    pantry: [['name', 'Item', 'text', 'e.g. Cooking oil'], ['qty', 'How much', 'number', '1'], ['unit', 'Unit', 'text', 'kg, L, packs…'],
      ['low_at', 'Running low at (empty = never)', 'number', '1'], ['location', 'Where', 'text', 'Kitchen, store…'],
      ['category', 'Kind', 'text', 'Food, cleaning, toiletries…'], ['expires_on', 'Use by', 'date'], ['note', 'Note', 'textarea']],
    docs: [['title', 'What', 'text', 'e.g. TV warranty'], ['kind', 'Kind', 'kind'], ['expires_on', 'Ends / expires', 'date'],
      ['file', 'File (photo or PDF, up to 10 MB)', 'file'], ['note', 'Note', 'textarea']],
    contacts: [['name', 'Name', 'text'], ['role', 'Role', 'text', 'Plumber, landlord…'], ['phone', 'Phone', 'tel'], ['email', 'Email', 'email'],
      ['address', 'Address', 'text'], ['note', 'Note', 'textarea']],
  };
  const TITLES = { chores: 'Chore', upkeep: 'Upkeep', log: 'Log it done', pantry: 'Pantry item', docs: 'Paper', contacts: 'Contact' };

  function field([k, label, type, ph], v){
    const val = v == null ? '' : esc(v);
    const p = ph ? ` placeholder="${esc(ph)}"` : '';
    if (type === 'textarea') return `<label>${label} <textarea name="${k}" rows="2" maxlength="500"${p}>${val}</textarea></label>`;
    if (type === 'kind') return `<label>${label} <select name="${k}">${KINDS.map(([kk, l]) => `<option value="${kk}"${kk === (v || 'other') ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
    if (type === 'contact') return `<label>${label} <select name="${k}"><option value="">—</option>${data.contacts.map(c =>
      `<option value="${c.id}"${c.id === v ? ' selected' : ''}>${esc(c.name)}${c.role ? ' · ' + esc(c.role) : ''}</option>`).join('')}</select></label>`;
    if (type === 'file') return `<label>${label} <input type="file" name="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label>`;
    return `<label>${label} <input type="${type}" name="${k}" value="${val}"${type === 'number' ? ' step="any" min="0"' : ''}${k === 'name' || k === 'title' ? ' required maxlength="120"' : ''}${p}></label>`;
  }

  function edit(kind, it){
    const dlg = $('home-dialog');
    const isNew = !it || !it.id;
    const logs = kind === 'upkeep' && it ? data.log.filter(l => l.item_id === it.id).sort((a, b) => b.done_on.localeCompare(a.done_on)) : [];
    dlg.innerHTML = `<form id="home-form" method="dialog">
      <h2>${isNew && kind !== 'log' ? 'New ' + TITLES[kind].toLowerCase() : TITLES[kind]}</h2>
      ${FIELDS[kind].map(f => field(f, it && it[f[0]] != null ? it[f[0]] : (f[0] === 'next_due' && isNew ? today() : null))).join('')}
      ${kind === 'docs' && it && it.file_name ? `<p class="muted small">File: ${esc(it.file_name)}. Pick another to replace it.</p>` : ''}
      ${logs.length ? `<div class="home-log"><span class="field-label">Done before</span>${logs.map(l =>
        `<div class="small">${WK.fmtDate(l.done_on)}${l.cost != null ? ' · ' + kes(l.cost) : ''}${l.by_whom ? ' · ' + esc(l.by_whom) : ''}${l.note ? ' · ' + esc(l.note) : ''}</div>`).join('')}</div>` : ''}
      <p class="error" role="alert"></p>
      <div class="dialog-actions">
        ${isNew || kind === 'log' ? '' : '<button type="button" class="btn danger" data-del>Delete</button>'}
        <span class="spacer"></span>
        <button type="button" class="btn ghost" data-cancel>Cancel</button>
        <button type="submit" class="btn primary">Save</button>
      </div>
    </form>`;
    const form = dlg.querySelector('form');
    dlg.querySelector('[data-cancel]').onclick = () => dlg.close();
    const del = dlg.querySelector('[data-del]');
    if (del) del.onclick = async () => {
      if (!confirm(`Delete “${it.name || it.title || 'this'}”?` + (kind === 'upkeep' ? ' Its log goes too.' : ''))) return;
      const { error } = await WK.db.from(TABLE[kind]).delete().eq('id', it.id);
      if (error){ form.querySelector('.error').textContent = error.message; return; }
      if (kind === 'docs' && it.file_path) WK.db.storage.from(BUCKET).remove([it.file_path]);
      data[kind] = data[kind].filter(x => x !== it);
      if (kind === 'upkeep') data.log = data.log.filter(l => l.item_id !== it.id);
      dlg.close(); render();
    };
    form.onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(form), row = {};
      FIELDS[kind].forEach(([k, , type]) => {
        if (type === 'file') return;
        let v = fd.get(k);
        v = typeof v === 'string' ? v.trim() : v;
        if (type === 'number') v = v === '' ? null : Number(v);
        else if (type === 'date' || type === 'contact') v = v || null;
        row[k] = v;
      });
      if (kind === 'pantry' && row.qty == null) row.qty = 0;
      if ('every_days' in row && row.every_days != null) row.every_days = Math.max(1, Math.round(row.every_days));
      const err = m => { form.querySelector('.error').textContent = m; };
      const btn = form.querySelector('[type=submit]'); btn.disabled = true;
      try {
        if (kind === 'docs'){
          const f = fd.get('file');
          if (f && f.size){
            if (f.size > 10485760) throw new Error('That file is over 10 MB.');
            const path = `${WK.user.id}/${crypto.randomUUID()}-${f.name.replace(/[^\w.-]+/g, '_').slice(-60)}`;
            const up = await WK.db.storage.from(BUCKET).upload(path, f, { contentType: f.type });
            if (up.error) throw up.error;
            if (it && it.file_path) WK.db.storage.from(BUCKET).remove([it.file_path]);
            row.file_path = path; row.file_name = f.name;
          }
        }
        if (kind === 'log'){
          const { data: saved, error } = await WK.db.from('home_upkeep_log').insert([{ ...row, item_id: it.item_id }]).select().single();
          if (error) throw error;
          data.log.push(saved);
          const u = data.upkeep.find(x => x.id === it.item_id);
          if (u && (!u.last_done || row.done_on >= u.last_done)){
            const patch = { last_done: row.done_on, next_due: u.every_days ? WK.addDays(row.done_on, u.every_days) : null };
            await update('upkeep', u, patch);
          }
        } else if (isNew){
          const { data: saved, error } = await WK.db.from(TABLE[kind]).insert([row]).select().single();
          if (error) throw error;
          data[kind].push(saved);
        } else {
          const { error } = await WK.db.from(TABLE[kind]).update({ ...row, updated_at: new Date().toISOString() }).eq('id', it.id);
          if (error) throw error;
          Object.assign(it, row);
        }
        dlg.close(); render();
      } catch (e2) { err('Not saved: ' + (e2.message || e2)); }
      finally { btn.disabled = false; }
    };
    dlg.showModal();
  }
})();
