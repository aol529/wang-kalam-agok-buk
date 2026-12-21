/* Money: what came in, what went out and where it sits (sql/13-money.sql).
   - Overview: the month in numbers, every account's balance, what was
     owed, spending by category against its limit, twelve months of
     spent vs received, the Budget's plan against what was really paid,
     and who got the most.
   - Transactions: the month's lines by day, filtered, or a search over
     every month. Tap one to change it. CSV of what's shown.
   - Accounts: M-Pesa, cash, bank, savings and loans. Correcting a
     balance writes an adjustment line (left out of the totals).
   - Categories: what money goes on and comes from, with monthly limits.
   A line can say which Budget item it pays (that item is ticked paid for
   the month) and which wish it bought (the wish moves to Got). The phone
   app suggests lines from M-Pesa messages; their codes keep a payment
   from being logged twice. */
(function(){
  const { $, esc } = WK;
  const BUCKET = 'receipts';

  let accounts = [], cats = [], balances = {}, monthly = [], txs = [], payees = new Map(), labels = [];
  // Personal, Business, or both ('all'): every total, list and chart follows it.
  let book = WK.store('wk_money_book') || 'all';
  let missing = false;
  let month = WK.isoDate().slice(0, 7);
  let view = WK.store('wk_money_view') || 'overview';
  // fees: only lines with a transaction cost; from/to: days (a week); budget: a Budget item.
  const filt = { q: '', account: '', category: '', kind: '', label: '', fees: false, from: '', to: '', budget: '' };
  const clearFilt = () => Object.assign(filt, { q: '', account: '', category: '', kind: '', label: '', fees: false, from: '', to: '', budget: '' });
  let found = null;          // a search over every month, or null
  // Transactions: newest/oldest/biggest/smallest first, by day or by week.
  let order = WK.store('wk_money_order') || 'new';
  let group = WK.store('wk_money_group') || 'day';
  let searchTimer;
  let showHidden = false;

  WK.section({ name: 'money', label: 'Money', icon: 'money', load, render,
    reset(){ monthRequest++; loadedMonth=null; accounts = []; cats = []; balances = {}; monthly = []; txs = []; payees = new Map(); labels = []; debts = []; payments = []; missing = false; found = null; } });

  const VIEWS = [['overview', 'Overview'], ['list', 'Transactions'], ['debts', 'Debts'], ['accounts', 'Accounts'], ['categories', 'Categories & labels']];
  const BOOKS = [['all', 'All'], ['personal', 'Personal'], ['business', 'Business']];
  const bookOf = x => (x && x.book) || 'personal';
  const inBook = x => book === 'all' || bookOf(x) === book;
  const KINDS = { mpesa: 'M-Pesa', cash: 'Cash', bank: 'Bank', card: 'Card', savings: 'Savings', loan: 'Loan' };
  const isMissing = e => e && (e.code === 'PGRST205' || e.code === '42P01');

  // ---------------- Numbers and dates ----------------
  const num = n => Number(n) || 0;
  const kes = n => 'KES ' + Math.round(num(n)).toLocaleString('en-KE');
  const kesShort = n => { n = Math.round(num(n)); const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M' : a >= 1e4 ? Math.round(n / 1e3) + 'k' : a >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n); };
  const shift = (m, n) => WK.isoDate(new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1)).slice(0, 7);
  const monthName = (m, opt) => new Date(m + '-01T00:00:00').toLocaleDateString(undefined, opt || { month: 'long', year: 'numeric' });
  // Months run on Nairobi time (UTC+3, no summer time), like the money_monthly view.
  const monthStart = m => new Date(m + '-01T00:00:00+03:00').toISOString();
  const localDay = iso => WK.isoDate(new Date(iso));
  const localInput = d => { const p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  // The Monday of a day's week, as YYYY-MM-DD.
  const mondayOf = day => { const d = new Date(day + 'T00:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return WK.isoDate(d); };
  const outOf = l => l.filter(t => t.source !== 'adjust').reduce((a, t) => a + (t.kind === 'expense' ? num(t.amount) : 0) + num(t.fee), 0);
  const inOf = l => l.filter(t => t.kind === 'income' && t.source !== 'adjust').reduce((a, t) => a + num(t.amount), 0);
  const daysIn = m => new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate();
  // Amounts: digits and one decimal point (a text box: number boxes clip handwriting).
  const cleanAmount = s => { s = String(s).replace(/[^\d.]/g, ''); const i = s.indexOf('.'); return i < 0 ? s : s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '').slice(0, 2); };

  const acc = id => accounts.find(a => a.id === id);
  const cat = id => cats.find(c => c.id === id);
  const accName = id => { const a = acc(id); return a ? a.name : '—'; };
  const catLabel = c => c ? `${c.icon ? c.icon + ' ' : ''}${c.name}` : 'Uncategorised';
  const liveAccounts = () => accounts.filter(a => !a.archived && inBook(a));
  const lab = id => labels.find(l => l.id === id);
  // The label whose words appear in this payee or note ("KPLC", an account number).
  function matchLabel(...texts){
    const t = texts.join(' ').toLowerCase();
    if (!t.trim()) return null;
    return labels.find(l => !l.archived && (l.matches || []).some(m => { m = String(m).trim().toLowerCase(); return m && t.includes(m); })) || null;
  }

  // ---------------- Loading ----------------
  async function load(){
    const [a, c] = await Promise.all([
      WK.db.from('money_accounts').select('*').order('sort').order('created_at'),
      WK.db.from('money_categories').select('*').order('sort').order('created_at')
    ]);
    if (a.error){ missing = isMissing(a.error); if (missing) return; throw a.error; }
    if (c.error) throw c.error;
    missing = false;
    accounts = a.data || []; cats = c.data || [];
    if (!accounts.length) return;
    await Promise.all([loadBalances(), loadMonthly(), loadMonth(), loadPayees(), loadLabels(), loadDebts()]);
  }
  // Labels (sql/14); without that file there are none and no book split.
  async function loadLabels(){
    const { data, error } = await WK.db.from('money_labels').select('*').order('sort').order('created_at');
    labels = error ? [] : data || [];
    hasBooks = !error;
  }
  let hasBooks = false;
  async function loadBalances(){
    const { data, error } = await WK.db.from('money_balances').select('*');
    if (error) throw error;
    balances = {};
    (data || []).forEach(b => { balances[b.account_id] = b; });
  }
  async function loadMonthly(){
    const all = [];
    for (let from = 0; ; from += 1000){
      const { data, error } = await WK.db.from('money_monthly').select('*').range(from, from + 999);
      if (error) throw error;
      all.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    monthly = all;
  }
  let monthRequest=0, loadedMonth=null;
  async function loadMonth(){
    const request=++monthRequest, requested=month;
    loadedMonth=null; txs=[];
    const all = [];
    for (let from = 0; ; from += 1000){
      const { data, error } = await WK.db.from('money_tx').select('*')
        .gte('occurred_at', monthStart(requested)).lt('occurred_at', monthStart(shift(requested, 1)))
        .order('occurred_at', { ascending: false }).range(from, from + 999);
      if (error) throw error;
      all.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    if (request===monthRequest && month===requested){ txs=all; loadedMonth=requested; }
  }
  // Who was paid before, and on what: fills the payee list and guesses
  // the category when the same payee comes again.
  async function loadPayees(){
    const { data } = await WK.db.from('money_tx').select('payee, category_id, account_id, kind').neq('payee', '').order('occurred_at', { ascending: false }).limit(800);
    payees = new Map();
    (data || []).forEach(t => { const k = t.payee.trim().toLowerCase(); if (!payees.has(k)) payees.set(k, t); });
  }
  async function reloadAll(){
    try { await Promise.all([loadBalances(), loadMonthly(), loadMonth()]); } catch (e){ WK.toast('Could not load: ' + e.message); }
    if (found) await search();
    render();
    if (WK.budgetMoneyChanged) WK.budgetMoneyChanged();
  }

  // ---------------- Totals ----------------
  // A month from the money_monthly view: received, spent (with every
  // transaction cost) and spending per category. Adjustments are left out.
  function stats(m, only){
    const rows = monthly.filter(r => r.month === m && r.source !== 'adjust' && (only ? bookOf(r) === only : inBook(r)));
    const s = { inn: 0, out: 0, fees: 0, byCat: new Map(), inByCat: new Map(), byLabel: new Map(), n: 0 };
    rows.forEach(r => {
      s.n += Number(r.n);
      s.fees += num(r.fees);
      if (r.label_id && r.kind !== 'income') s.byLabel.set(r.label_id, (s.byLabel.get(r.label_id) || 0) + num(r.total) + num(r.fees));
      if (r.kind === 'income'){ s.inn += num(r.total); s.inByCat.set(r.category_id, (s.inByCat.get(r.category_id) || 0) + num(r.total)); }
      if (r.kind === 'expense'){ s.out += num(r.total); s.byCat.set(r.category_id, (s.byCat.get(r.category_id) || 0) + num(r.total)); }
    });
    s.spent = s.out + s.fees;
    return s;
  }
  const balanceOf = a => num((balances[a.id] || {}).balance ?? a.opening);
  function worth(){
    let has = 0, owed = 0;
    liveAccounts().forEach(a => { const b = balanceOf(a); if (b < 0) owed -= b; else has += b; });
    return { has, owed, net: has - owed };
  }

  // ---------------- Drawing ----------------
  function render(){
    const el = $('section-money');
    if (!el) return;
    if (missing){
      el.innerHTML = '<div class="section-head"><h1>Money</h1></div><p class="empty">Run <code>sql/13-money.sql</code> in Supabase to start tracking money.</p>';
      return;
    }
    if (!accounts.length){ el.innerHTML = setupHtml(); bindSetup(); return; }
    el.innerHTML = `
      <div class="section-head">
        <h1>Money</h1>
        <div class="toolbar budget-month">
          <button type="button" class="btn ghost small" id="mon-prev" aria-label="Previous month">‹</button>
          <b>${esc(monthName(month))}</b>
          <button type="button" class="btn ghost small" id="mon-next" aria-label="Next month">›</button>
          <button type="button" class="btn primary" id="mon-add">+ Add</button>
        </div>
      </div>
      ${hasBooks ? `<div class="subtabs money-book" role="radiogroup" aria-label="Personal or business">${BOOKS.map(([k, l]) => `<button type="button" role="radio" data-book="${k}" aria-checked="${k === book}" aria-current="${k === book}">${l}</button>`).join('')}</div>` : ''}
      <div class="subtabs money-tabs" role="tablist">${VIEWS.map(([k, l]) => `<button type="button" role="tab" data-view="${k}" aria-selected="${k === view}" aria-current="${k === view}">${l}</button>`).join('')}</div>
      <div id="money-body">${view === 'list' ? listHtml() : view === 'debts' ? debtsHtml() : view === 'accounts' ? accountsHtml() : view === 'categories' ? categoriesHtml() : overviewHtml()}</div>`;
    $('mon-prev').onclick = () => goMonth(-1);
    $('mon-next').onclick = () => goMonth(1);
    $('mon-add').onclick = () => openTx(null);
    el.querySelectorAll('[data-book]').forEach(b => { b.onclick = () => { book = b.dataset.book; WK.store('wk_money_book', book); filt.category = ''; render(); }; });
    el.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => { view = b.dataset.view; WK.store('wk_money_view', view); render(); }; });
    bindBody(el);
    if (view === 'debts') bindDebts(el);
  }

  async function goMonth(n){
    month = shift(month, n);
    found = null; filt.q = '';
    try { await loadMonth(); } catch (e){ WK.toast('Could not load: ' + e.message); }
    render();
  }

  // ---- Overview ----
  function financePanels(){
    if (loadedMonth!==month) return '<p class="muted">Cash flow unavailable for this month. Reload to retry.</p>';
    const flow=WK.finance.cashflow(txs.filter(inBook), WK.budgetItems?.() || [],month);
    const current=month===WK.isoDate().slice(0,7);
    const showBills=current && (book==='all'||!hasBooks) && WK.budgetItems?.().some(b=>b.monthly);
    const accountsHtml=liveAccounts().filter(a=>a.kind!=='loan' && balances[a.id]).map(a=>{
      const pool=WK.finance.pool({...a,balance:balanceOf(a)},WK.goals?.() || []);
      if (!pool.shares.length) return '';
      return `<div class="reserve-account"><strong>${esc(a.name)}</strong>
        <p class="small">${kes(balanceOf(a))} balance · ${kes(pool.reserved)} assigned</p>
        <b class="${pool.short?'review-bad':'m-in'}">${pool.short ? kes(pool.short)+' short' : kes(pool.free)+' unallocated'}</b>
        ${pool.shares.map(x=>`<button type="button" data-reserve="${esc(x.goal.id)}"><span>${esc(x.goal.title)}${x.auto?' · auto':''}</span><b>${kes(x.amount)}</b></button>`).join('')}
      </div>`;
    }).join('');
    return `<section class="panel flow-card">
      <h2>Cash flow · ${esc(monthName(month))}</h2>
      <p>Income less spending and fees</p>
      <strong class="${flow.net<0?'review-bad':'m-in'}">${kes(flow.net)}</strong>
      ${showBills ? `<p>Unpaid monthly budget · ${kes(flow.remaining)}</p>
      <p>After priced bills <b class="${flow.after<0?'review-bad':''}">${kes(flow.after)}</b></p>
      <small>Assumes no more income or other spending. Linked payments reduce each unpaid bill. ${flow.unknown?flow.unknown+' unpriced items excluded.':''}</small>` :
      '<small>Transfers and adjustments excluded. Transfer fees included. Bill estimates appear for the current month in All when monthly items exist.</small>'}
    </section>
    <section class="panel reserve-card"><h2>Savings today <button type="button" class="link small" data-go="vision">Vision</button></h2>
      ${accountsHtml || '<p class="muted">Link a savings target to an account in Vision.</p>'}
      <p class="muted small">Select a goal to adjust its share. Allocations do not move money.</p>
    </section>`;
  }

  function overviewHtml(){
    const s = stats(month), prev = stats(shift(month, -1));
    const w = worth();
    const now = WK.isoDate().slice(0, 7);
    const day = month === now ? new Date().getDate() : daysIn(month);
    const pace = month === now && day < daysIn(month) ? s.spent / day * daysIn(month) : null;
    const change = prev.spent ? Math.round((s.spent - prev.spent) / prev.spent * 100) : null;
    const left = s.inn - s.spent;
    const biz = book === 'business';
    // In "All": the business on its own, so its costs aren't lost in the household.
    const b = book === 'all' && hasBooks ? stats(month, 'business') : null;
    const bizCard = b && (b.inn || b.spent) ? `<div data-card="business" title="Show the business on its own"><span class="muted small">Business ${b.inn - b.spent >= 0 ? 'profit' : 'loss'}</span><b class="${b.inn - b.spent < 0 ? 'owe' : ''}">${kes(Math.abs(b.inn - b.spent))}</b><span class="muted small">${kes(b.inn)} in · ${kes(b.spent)} costs</span></div>` : '';
    return `
      <div class="bud-sum money-sum">
        <div data-card="income" title="What came in"><span class="muted small">${biz ? 'Money in' : 'Received'}</span><b class="m-in">${kes(s.inn)}</b><span class="cash-track" aria-hidden="true"><i style="width:${100*Math.max(0,s.inn)/Math.max(1,s.inn,s.spent)}%"></i></span></div>
        <div data-card="expense" title="What went out"><span class="muted small">${biz ? 'Costs' : 'Spent'}</span><b>${kes(s.spent)}</b><span class="cash-track" aria-hidden="true"><i style="width:${100*Math.max(0,s.spent)/Math.max(1,s.inn,s.spent)}%"></i></span>${change != null ? `<span class="muted small">${change > 0 ? '▲' : change < 0 ? '▼' : ''} ${Math.abs(change)}% on ${esc(monthName(shift(month, -1), { month: 'long' }))}</span>` : ''}</div>
        <div data-card="all" title="Every line this month"><span class="muted small">${biz ? (left >= 0 ? 'Profit' : 'Loss') : left >= 0 ? 'Left over' : 'Overspent'}</span><b class="${left < 0 ? 'owe' : ''}">${kes(Math.abs(left))}</b>${s.inn ? `<span class="muted small">${Math.round(left / s.inn * 100)}% of what came in</span>` : ''}</div>
        <div data-card="fees" title="Lines with a transaction cost"><span class="muted small">Transaction costs</span><b>${kes(s.fees)}</b></div>
        ${pace != null ? `<div data-card="pace" title="Day by day"><span class="muted small">At this pace, by month end</span><b>${kes(pace)}</b><span class="muted small">${kes(s.spent / day)} a day</span></div>` : ''}
        <div data-card="accounts" title="The accounts"><span class="muted small">${biz ? 'Business accounts' : 'Net worth'}</span><b class="${w.net < 0 ? 'owe' : ''}">${kes(w.net)}</b>${w.owed ? `<span class="muted small">${kes(w.has)} held · ${kes(w.owed)} owed</span>` : ''}</div>
        ${bizCard}
      </div>

      <div class="money-grid finance-panels">${financePanels()}</div>
      ${letterBanner()}
      <div class="money-grid">
        <section class="panel">
          <h2>Accounts <button type="button" class="link small" data-view-go="accounts">All</button></h2>
          <ul class="money-accounts">${liveAccounts().map(a => accountLine(a)).join('')}</ul>
        </section>

        ${labelsPanel(s)}
        ${weeksPanel()}

        <section class="panel money-wide">
          <h2>${biz ? 'Costs' : 'Spending'} by category</h2>
          ${categoryBars(s)}
        </section>

        <section class="panel money-wide">
          <h2>Twelve months</h2>
          ${trendChart()}
        </section>

        ${book === 'all' || !hasBooks ? `<section class="panel money-wide">
          <h2>Net worth over time</h2>
          ${worthChart()}
        </section>` : ''}

        ${biz ? '' : budgetPanel()}
        ${payeesPanel()}
        ${biggestPanel()}
      </div>`;
  }

  function accountLine(a, extra){
    const b = balanceOf(a), loan = a.kind === 'loan';
    return `<li><button type="button" class="money-acc" data-acc="${a.id}">
      <span><b>${esc(a.name)}</b><span class="muted small">${esc([KINDS[a.kind] !== a.name ? KINDS[a.kind] : '', loan && a.credit_limit ? 'limit ' + kes(a.credit_limit) : ''].concat(extra || []).filter(Boolean).join(' · '))}</span></span>
      <b class="${b < 0 ? 'owe' : ''}">${loan ? (b < 0 ? 'owes ' + kes(-b) : b > 0 ? kes(b) : 'clear') : kes(b)}</b>
    </button></li>`;
  }

  // Week by week (Monday to Sunday) in the month shown: out, with a bar, and in.
  function weeksPanel(){
    const lines = txs.filter(inBook);
    if (!lines.length) return '';
    const first = month + '-01', last = month + '-' + String(daysIn(month)).padStart(2, '0');
    const weeks = [];
    for (let w = mondayOf(first); w <= last; w = WK.addDays(w, 7)){
      const from = w < first ? first : w, to = WK.addDays(w, 6) > last ? last : WK.addDays(w, 6);
      const items = lines.filter(t => { const d = localDay(t.occurred_at); return d >= from && d <= to; });
      weeks.push({ from, to, out: outOf(items), inn: inOf(items), now: WK.isoDate() >= from && WK.isoDate() <= to });
    }
    const max = Math.max(...weeks.map(w => w.out), 1);
    const span = w => WK.fmtDate(w.from, { day: 'numeric', month: 'short' }) + (w.to !== w.from ? '–' + WK.parseDate(w.to).getDate() : '');
    return `<section class="panel"><h2>Week by week</h2>
      <ul class="m-bars m-weeks">${weeks.map(w => `<li title="${esc(span(w))}: out ${kes(w.out)}, in ${kes(w.inn)}" data-week="${w.from}|${w.to}"${w.now ? ' class="is-now"' : ''}>
        <span class="m-bar-name">${esc(span(w))}</span>
        <span class="m-bar-track">${w.out ? `<i style="width:${(w.out / max * 100).toFixed(1)}%"></i>` : ''}</span>
        <span class="m-bar-val">${w.from > WK.isoDate() ? '<span class="muted">—</span>' : kes(w.out)}${w.inn ? `<span class="muted small"> · in ${kesShort(w.inn)}</span>` : ''}</span></li>`).join('')}</ul>
      <p class="muted small">Out each week, Monday to Sunday, with what came in.</p></section>`;
  }

  // The named bills and payees: this month against their usual (the last six months' average).
  function labelsPanel(s){
    const shown = labels.filter(l => !l.archived && inBook(l));
    if (!shown.length) return '';
    const usual = id => { let t = 0, n = 0; for (let i = 1; i <= 6; i++){ const v = stats(shift(month, -i)).byLabel.get(id) || 0; if (v){ t += v; n++; } } return n ? t / n : 0; };
    return `<section class="panel"><h2>Bills & labels <button type="button" class="link small" data-view-go="categories">Edit</button></h2>
      <ul class="mini-list m-plan">${shown.map(l => { const v = s.byLabel.get(l.id) || 0, u = usual(l.id);
        return `<li><button type="button" class="link" data-label="${l.id}">${esc((l.icon ? l.icon + ' ' : '') + (l.name || 'Label'))}</button><span class="small ${u && v > u * 1.15 ? 'review-bad' : v ? '' : 'muted'}">${v ? kes(v) : '—'}${u ? ` <span class="muted">· usually ${kesShort(u)}</span>` : ''}</span></li>`; }).join('')}</ul></section>`;
  }

  // One bar per category: what was spent, against the limit if it has one.
  function categoryBars(s){
    const lines = cats.filter(c => c.kind === 'expense' && inBook(c))
      .map(c => ({ c, v: s.byCat.get(c.id) || 0, lim: c.monthly_limit == null ? null : num(c.monthly_limit) }))
      .filter(x => x.v || (x.lim && !x.c.archived));
    if (s.byCat.get(null)) lines.push({ c: null, v: s.byCat.get(null), lim: null });
    if (s.fees) lines.push({ c: { name: 'Transaction costs', icon: '🧾' }, v: s.fees, lim: null, fees: true });
    if (!lines.length) return '<p class="empty">Nothing spent this month yet.</p>';
    lines.sort((a, b) => b.v - a.v);
    const max = Math.max(...lines.map(x => Math.max(x.v, x.lim || 0)), 1);
    return `<ul class="m-bars">${lines.map(x => {
      const over = x.lim != null && x.v > x.lim;
      const tip = `${catLabel(x.c)}: ${kes(x.v)}${x.lim != null ? ` of ${kes(x.lim)} (${Math.round(x.v / (x.lim || 1) * 100)}%)` : ''}`;
      return `<li${over ? ' class="over"' : ''} title="${esc(tip)}"${x.fees ? ' data-cat="fees"' : x.c && x.c.id ? ` data-cat="${x.c.id}"` : x.c === null ? ' data-cat="none"' : ''}>
        <span class="m-bar-name">${esc(catLabel(x.c))}</span>
        <span class="m-bar-track"><i style="width:${(x.v / max * 100).toFixed(1)}%"></i>${x.lim != null ? `<em style="left:${(x.lim / max * 100).toFixed(1)}%" aria-hidden="true"></em>` : ''}</span>
        <span class="m-bar-val">${kes(x.v)}${x.lim != null ? `<span class="muted small"> / ${kesShort(x.lim)}</span>` : ''}${over ? ' <span class="m-over">over</span>' : ''}</span>
      </li>`;
    }).join('')}</ul>`;
  }

  // Spent and received side by side, one pair of columns a month.
  // What you held less what you owed at each month's end: today's balances, with the months
  // after it taken back off (every line's effect on its account, fees and corrections too).
  function worthHistory(){
    const now = WK.isoDate().slice(0, 7);
    const net = accounts.reduce((a, x) => a + balanceOf(x), 0);
    const flow = {};
    monthly.forEach(r => {
      const v = r.kind === 'income' ? num(r.total) - num(r.fees) : r.kind === 'expense' ? -(num(r.total) + num(r.fees)) : -num(r.fees);
      flow[r.month] = (flow[r.month] || 0) + v;
    });
    const ms = Array.from({ length: 12 }, (_, i) => shift(now, i - 11));
    return ms.map(m => ({ m, v: net - Object.keys(flow).filter(k => k > m).reduce((a, k) => a + flow[k], 0) }));
  }
  // In the first week of a month: last month in money, as a journal entry to read over and keep.
  function letterBanner(){
    const now = WK.isoDate();
    if (Number(now.slice(8, 10)) > 7 || !WK.openEntry) return '';
    const m = shift(now.slice(0, 7), -1), s = stats(m);
    if (!s.n) return '';
    return `<div class="panel money-letter"><span>${esc(monthName(m, { month: 'long' }))} is done: <b>${kes(s.spent)}</b> out, <b>${kes(s.inn)}</b> in.</span>
      <button type="button" class="btn small" id="money-letter">Keep it in the journal</button></div>`;
  }
  function monthLetter(m){
    const s = stats(m), before = stats(shift(m, -1));
    const left = s.inn - s.spent;
    const top = [...s.byCat].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, v]) => `- ${catLabel(cat(id))}: ${kes(v)}`).join('\n');
    const w = worthHistory().find(x => x.m === m), w0 = worthHistory().find(x => x.m === shift(m, -1));
    const items = (WK.budgetItems ? WK.budgetItems() : []).filter(i => i.monthly);
    const paid = items.filter(i => (i.paid || []).includes(m));
    const settled = debts.filter(d => d.closed && (d.updated_at || '').slice(0, 7) === m);
    const lines = [
      `Received ${kes(s.inn)}, spent ${kes(s.spent)} (${kes(s.fees)} of it transaction costs). ${left >= 0 ? `Left over: ${kes(left)}` : `Overspent: ${kes(-left)}`}.`,
      before.spent ? `Spending was ${s.spent > before.spent ? 'up' : 'down'} ${Math.abs(Math.round((s.spent - before.spent) / before.spent * 100))}% on ${monthName(shift(m, -1), { month: 'long' })}.` : '',
      top ? `Where it went:\n${top}` : '',
      w && w0 ? `Net worth: ${kes(w.v)} at the month's end (${w.v - w0.v >= 0 ? 'up' : 'down'} ${kes(Math.abs(w.v - w0.v))}).` : '',
      items.length ? `Budget: ${paid.length} of ${items.length} monthly items paid.` : '',
      settled.length ? `Debts settled: ${settled.map(d => d.who || 'one').join(', ')}.` : '',
      '',
      'What went well:\n\n',
      'What I would do differently:\n\n',
      'Next month I will:\n',
    ];
    return lines.filter((l, i) => l !== '' || i === 6).join('\n\n').replace(/\n{3,}/g, '\n\n');
  }

  function worthChart(){
    const data = worthHistory();
    const vals = data.map(d => d.v);
    let lo = Math.min(...vals, 0), hi = Math.max(...vals, 0);
    if (hi === lo) hi = lo + 1;
    const W = 640, H = 180, pad = { l: 52, r: 10, t: 12, b: 24 };
    const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b, step = iw / 11;
    const x = i => pad.l + i * step, y = v => pad.t + (hi - v) / (hi - lo) * ih;
    const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.v).toFixed(1)}`).join('');
    const first = data[0].v, last = data[data.length - 1].v;
    const dt = WK.debtTotals ? WK.debtTotals() : null;
    const people = dt ? dt.owed - dt.owe : 0;
    return `<p class="small">${kes(last)} now · ${last - first >= 0 ? 'up' : 'down'} ${kes(Math.abs(last - first))} on a year ago${people ? ` · ${kes(last + people)} counting debts with people` : ''}</p>
      <svg class="m-trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Net worth at each month's end, the last twelve months">
        ${[hi, (hi + lo) / 2, lo].map(t => `<line class="m-grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}"/><text class="m-axis" x="${pad.l - 6}" y="${y(t) + 4}" text-anchor="end">${kesShort(t)}</text>`).join('')}
        ${lo < 0 && hi > 0 ? `<line class="m-zero" x1="${pad.l}" x2="${W - pad.r}" y1="${y(0)}" y2="${y(0)}"/>` : ''}
        <path class="m-worth" d="${line}"/>
        ${data.map((d, i) => `<circle class="m-dot${d.v < 0 ? ' owe' : ''}" cx="${x(i)}" cy="${y(d.v)}" r="3.5"><title>${esc(monthName(d.m))}: ${kes(d.v)}</title></circle>
          <text class="m-axis" x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(monthName(d.m, { month: 'short' }))}</text>`).join('')}
      </svg>`;
  }

  function trendChart(){
    const ms = Array.from({ length: 12 }, (_, i) => shift(month, i - 11));
    const data = ms.map(m => { const s = stats(m); return { m, inn: s.inn, out: s.spent }; });
    const max = Math.max(...data.map(d => Math.max(d.inn, d.out)), 1);
    if (!data.some(d => d.inn || d.out)) return '<p class="empty">The chart fills in as months are logged.</p>';
    const W = 640, H = 200, pad = { l: 44, r: 8, t: 10, b: 24 };
    const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b, step = iw / 12, bw = Math.min(14, step / 2 - 3);
    const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); const f = max / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; })();
    const y = v => pad.t + ih - v / nice * ih;
    const ticks = [0, nice / 2, nice];
    // A column with a rounded top, square on the baseline.
    const col = (x, v, cls) => { if (!v) return ''; const top = y(v), h = pad.t + ih - top, r = Math.min(3, h, bw / 2);
      return `<path class="${cls}" d="M${x},${pad.t + ih}V${top + r}q0,-${r} ${r},-${r}h${bw - 2 * r}q${r},0 ${r},${r}V${pad.t + ih}Z"/>`; };
    return `
      <div class="m-legend"><span><i class="sw m-sw-out"></i>Spent</span><span><i class="sw m-sw-in"></i>Received</span></div>
      <svg class="m-trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Spent and received, the last twelve months">
        ${ticks.map(t => `<line class="m-grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}"/><text class="m-axis" x="${pad.l - 6}" y="${y(t) + 4}" text-anchor="end">${kesShort(t)}</text>`).join('')}
        ${data.map((d, i) => { const x0 = pad.l + i * step + step / 2;
          return `<g class="m-col${d.m === month ? ' is-now' : ''}" data-month="${d.m}">
            <rect class="m-hit" x="${pad.l + i * step}" y="${pad.t}" width="${step}" height="${ih + pad.b}"/>
            ${col(x0 - bw - 1, d.out, 'm-out')}${col(x0 + 1, d.inn, 'm-in')}
            <text class="m-axis${d.m === month ? ' on' : ''}" x="${x0}" y="${H - 6}" text-anchor="middle">${esc(monthName(d.m, { month: 'short' }))}</text>
            <title>${esc(monthName(d.m))}: spent ${kes(d.out)}, received ${kes(d.inn)}</title>
          </g>`; }).join('')}
      </svg>
      <details class="m-table"><summary class="muted small">As a table</summary>
        <table><thead><tr><th>Month</th><th>Spent</th><th>Received</th><th>Left</th></tr></thead>
        <tbody>${data.slice().reverse().map(d => `<tr><td>${esc(monthName(d.m))}</td><td>${kes(d.out)}</td><td>${kes(d.inn)}</td><td>${kes(d.inn - d.out)}</td></tr>`).join('')}</tbody></table>
      </details>`;
  }

  // The Budget's plan against what was really paid this month.
  function budgetPanel(){
    const items = WK.budgetItems ? WK.budgetItems() : [];
    const spentOn = new Map();
    txs.forEach(t => { if (t.budget_item_id && t.kind !== 'income') spentOn.set(t.budget_item_id, (spentOn.get(t.budget_item_id) || 0) + num(t.amount) + num(t.fee)); });
    const lines = items.filter(i => i.monthly && i.quadrant === 'do' || spentOn.has(i.id));
    if (!lines.length) return '';
    const plan = lines.reduce((a, i) => a + (i.monthly ? num(i.amount) : 0), 0);
    const real = [...spentOn.values()].reduce((a, v) => a + v, 0);
    return `<section class="panel">
      <h2>Budget vs real <button type="button" class="link small" data-go="budget">Budget</button></h2>
      <ul class="mini-list m-plan">${lines.map(i => { const v = spentOn.get(i.id) || 0, p = num(i.amount), paid = (i.paid || []).includes(i.monthly ? month : 'once');
        return `<li><button type="button" class="link" data-budget="${i.id}">${paid ? '✓ ' : ''}${esc(i.name || 'Item')}</button><span class="small ${p && v > p ? 'review-bad' : v ? '' : 'muted'}">${v ? kes(v) : '—'}${p ? ` / ${kesShort(p)}` : ''}</span></li>`; }).join('')}</ul>
      <p class="muted small">Planned ${kes(plan)} a month · paid through Money ${kes(real)}. Pick the budget item when adding a line.</p>
    </section>`;
  }

  function payeesPanel(){
    const by = new Map();
    txs.filter(t => t.kind === 'expense' && t.source !== 'adjust' && inBook(t)).forEach(t => { const k = (t.payee || '').trim() || '(no payee)'; by.set(k, (by.get(k) || 0) + num(t.amount)); });
    const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 6);
    if (!top.length) return '';
    return `<section class="panel"><h2>Paid the most</h2>
      <ul class="mini-list">${top.map(([p, v]) => `<li><button type="button" class="link" data-payee="${esc(p)}">${esc(p)}</button><span class="small">${kes(v)}</span></li>`).join('')}</ul></section>`;
  }

  function biggestPanel(){
    const big = txs.filter(t => t.kind === 'expense' && t.source !== 'adjust' && inBook(t)).sort((a, b) => num(b.amount) - num(a.amount)).slice(0, 5);
    if (!big.length) return '';
    return `<section class="panel"><h2>Biggest this month</h2><ul class="m-list m-list-plain">${big.map(t => txLine(t, true)).join('')}</ul></section>`;
  }

  // ---- Transactions ----
  function shownTx(){
    const list = found || txs;
    return list.filter(t =>
      (!filt.account || t.account_id === filt.account || t.to_account_id === filt.account) &&
      (!filt.category || (filt.category === 'none' ? !t.category_id && t.kind !== 'transfer' : t.category_id === filt.category)) &&
      (!filt.kind || t.kind === filt.kind) &&
      (!filt.label || t.label_id === filt.label) &&
      (!filt.fees || num(t.fee) > 0) &&
      (!filt.budget || t.budget_item_id === filt.budget) &&
      (!filt.from || localDay(t.occurred_at) >= filt.from) && (!filt.to || localDay(t.occurred_at) <= filt.to) && inBook(t));
  }
  // The filters the dropdowns don't show, as chips to take off.
  function chipsHtml(){
    const chips = [];
    if (filt.fees) chips.push(['fees', 'With a transaction cost']);
    if (filt.from) chips.push(['week', filt.from === filt.to ? WK.fmtDate(filt.from, { day: 'numeric', month: 'short' }) : WK.fmtDate(filt.from, { day: 'numeric', month: 'short' }) + ' – ' + WK.fmtDate(filt.to, { day: 'numeric', month: 'short' })]);
    if (filt.budget){ const i = (WK.budgetItems ? WK.budgetItems() : []).find(x => x.id === filt.budget); chips.push(['budget', 'Pays ' + ((i && i.name) || 'a budget item')]); }
    const any = chips.length || filt.account || filt.category || filt.kind || filt.label || filt.q;
    if (!any) return '';
    return `<div class="m-chips">${chips.map(([k, l]) => `<button type="button" class="m-chip" data-unfilt="${k}" aria-label="Remove: ${esc(l)}">${esc(l)} ✕</button>`).join('')}
      <button type="button" class="link small" data-unfilt="all">Clear all filters</button></div>`;
  }
  // From a card: the lines behind it.
  function showLines(f, opts){
    clearFilt(); found = null;
    Object.assign(filt, f);
    if (opts && opts.group){ group = opts.group; order = 'new'; }
    view = 'list';
    render();
    const body = $('money-body'); if (body) body.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  function listHtml(){
    const list = shownTx().slice();
    const byAmount = order === 'big' || order === 'small';
    if (order === 'old') list.reverse();
    else if (byAmount) list.sort((a, b) => (order === 'big' ? -1 : 1) * (num(a.amount) + num(a.fee) - num(b.amount) - num(b.fee)));
    // Groups by day or by week (Monday to Sunday); sorted by amount it's one list.
    const days = [];
    if (byAmount) days.push({ flat: true, items: list });
    else list.forEach(t => { const day = localDay(t.occurred_at), d = group === 'week' ? mondayOf(day) : day; let g = days[days.length - 1]; if (!g || g.d !== d){ g = { d, items: [] }; days.push(g); } g.items.push(t); });
    const out = list.filter(t => t.kind === 'expense' && t.source !== 'adjust').reduce((a, t) => a + num(t.amount), 0) + list.filter(t => t.source !== 'adjust').reduce((a, t) => a + num(t.fee), 0);
    const inn = list.filter(t => t.kind === 'income' && t.source !== 'adjust').reduce((a, t) => a + num(t.amount) - num(t.fee), 0);
    const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
    return `
      <div class="m-filters">
        <input type="search" id="mf-q" value="${esc(filt.q)}" placeholder="Search every month: payee, note, M-Pesa code" aria-label="Search">
        <select id="mf-account" aria-label="Account">${opt('', 'All accounts', filt.account)}${accounts.map(a => opt(a.id, a.name, filt.account)).join('')}</select>
        <select id="mf-category" aria-label="Category">${opt('', 'All categories', filt.category)}${cats.filter(inBook).map(c => opt(c.id, catLabel(c), filt.category)).join('')}${opt('none', 'Uncategorised', filt.category)}</select>
        <select id="mf-kind" aria-label="Kind">${opt('', 'Everything', filt.kind)}${opt('expense', 'Spent', filt.kind)}${opt('income', 'Received', filt.kind)}${opt('transfer', 'Moved', filt.kind)}</select>
        ${labels.length ? `<select id="mf-label" aria-label="Label">${opt('', 'All labels', filt.label)}${labels.filter(inBook).map(l => opt(l.id, (l.icon ? l.icon + ' ' : '') + l.name, filt.label)).join('')}</select>` : ''}
        <select id="mf-order" aria-label="Order">${opt('new', 'Newest first', order)}${opt('old', 'Oldest first', order)}${opt('big', 'Biggest first', order)}${opt('small', 'Smallest first', order)}</select>
        ${byAmount ? '' : `<select id="mf-group" aria-label="Group">${opt('day', 'By day', group)}${opt('week', 'By week', group)}</select>`}
        <button type="button" class="btn ghost small" id="mf-csv">CSV</button>
      </div>
      ${chipsHtml()}
      <p class="muted small">${found ? `${list.length} found in every month${found.length >= 300 ? ' (the newest 300)' : ''}` : `${list.length} line${list.length === 1 ? '' : 's'} in ${esc(monthName(month, { month: 'long' }))}`} · out ${kes(out)} · in ${kes(inn)}</p>
      ${list.length ? days.map(g => {
        const o = outOf(g.items), i = inOf(g.items);
        const sums = `${o ? `<span class="muted small">${kes(o)} out${i ? ` · ${kes(i)} in` : ''}</span>` : i ? `<span class="muted small">${kes(i)} in</span>` : ''}`;
        const title = g.flat ? (order === 'big' ? 'Biggest first' : 'Smallest first')
          : group === 'week' ? 'Week of ' + WK.fmtDate(g.d, { day: 'numeric', month: 'short' }) + ' – ' + WK.fmtDate(WK.addDays(g.d, 6), { day: 'numeric', month: 'short', year: found ? 'numeric' : undefined })
          : WK.fmtDate(g.d, { weekday: 'short', day: 'numeric', month: 'short', year: found ? 'numeric' : undefined });
        return `<div class="m-day"><h3><span>${esc(title)}</span>${sums}</h3>
          <ul class="m-list">${g.items.map(t => txLine(t, g.flat || group === 'week')).join('')}</ul></div>`; }).join('')
      : `<p class="empty">${found || filt.account || filt.category || filt.kind ? 'Nothing matches.' : 'Nothing logged this month yet. “+ Add” logs the first line.'}</p>`}`;
  }

  // withDate: the day goes in too (lists not grouped by day).
  function txLine(t, withDate){
    const c = cat(t.category_id);
    const time = (withDate === true ? WK.fmtDate(localDay(t.occurred_at), { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' : '') +
      new Date(t.occurred_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    const l = lab(t.label_id);
    const title = t.kind === 'transfer' ? `${accName(t.account_id)} → ${accName(t.to_account_id)}` : l ? l.name : (t.payee || catLabel(c));
    const sub = [t.kind === 'transfer' ? (t.payee || 'Moved') : (t.payee || l) ? catLabel(c) : '', l && t.payee ? t.payee : '', t.kind !== 'transfer' ? accName(t.account_id) : '', time, t.note].filter(Boolean).join(' · ');
    const sign = t.kind === 'income' ? '+' : t.kind === 'expense' ? '−' : '';
    return `<li><button type="button" class="m-tx k-${t.kind}${t.source === 'adjust' ? ' is-adjust' : ''}" data-tx="${t.id}">
      <span class="m-ico" aria-hidden="true">${t.kind === 'transfer' ? '⇄' : c && c.icon ? esc(c.icon) : t.kind === 'income' ? '＋' : '•'}</span>
      <span class="m-what"><b>${esc(title)}</b><span class="muted small">${esc(sub)}</span></span>
      <span class="m-amt"><b>${sign}${kes(t.amount)}</b>${num(t.fee) ? `<span class="muted small">+${kes(t.fee)} cost</span>` : ''}
        ${t.source === 'sms' ? '<span class="m-tag" title="From an M-Pesa message">M-Pesa</span>' : ''}${t.receipt_path ? '<span class="m-tag" title="Has a receipt">📎</span>' : ''}${t.source === 'adjust' ? '<span class="m-tag">adjustment</span>' : ''}${book === 'all' && bookOf(t) === 'business' ? '<span class="m-tag m-biz">Business</span>' : ''}</span>
    </button></li>`;
  }

  async function search(){
    const q = filt.q.trim().replace(/[,()*%\\]/g, ' ').trim();
    if (!q){ found = null; return; }
    const like = `%${q}%`;
    const { data, error } = await WK.db.from('money_tx').select('*')
      .or(`payee.ilike.${like},note.ilike.${like},ref.ilike.${like}`)
      .order('occurred_at', { ascending: false }).limit(300);
    if (error){ WK.toast('Search failed: ' + error.message); return; }
    found = data || [];
  }

  function csv(){
    const rows = shownTx();
    const cell = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    const head = ['date', 'time', 'book', 'kind', 'amount', 'cost', 'account', 'to account', 'category', 'label', 'payee', 'note', 'm-pesa code', 'source'];
    const lines = rows.map(t => { const d = new Date(t.occurred_at);
      return [localDay(t.occurred_at), d.toTimeString().slice(0, 5), bookOf(t), t.kind, t.amount, t.fee, accName(t.account_id), t.to_account_id ? accName(t.to_account_id) : '', t.kind === 'transfer' ? '' : catLabel(cat(t.category_id)), (lab(t.label_id) || {}).name || '', t.payee, t.note, t.ref, t.source].map(cell).join(','); });
    const blob = new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `money-${book === 'all' ? '' : book + '-'}${found ? 'search' : month}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---- Accounts ----
  function accountsHtml(){
    const w = worth();
    const shown = accounts.filter(a => (showHidden || !a.archived) && inBook(a));
    const hidden = accounts.filter(a => a.archived && inBook(a)).length;
    return `
      <div class="bud-sum">
        <div><span class="muted small">Held</span><b>${kes(w.has)}</b></div>
        <div><span class="muted small">Owed</span><b class="${w.owed ? 'owe' : ''}">${kes(w.owed)}</b></div>
        <div><span class="muted small">Net worth</span><b class="${w.net < 0 ? 'owe' : ''}">${kes(w.net)}</b></div>
      </div>
      <ul class="money-accounts money-accounts-big">${shown.map(a => {
        const last = (balances[a.id] || {}).last_at;
        return accountLine(a, [a.archived ? 'hidden' : '', last ? 'last ' + WK.fmtDate(localDay(last), { day: 'numeric', month: 'short' }) : '']);
      }).join('')}</ul>
      <div class="toolbar"><button type="button" class="btn" id="acc-add">+ Account</button>
        ${hidden ? `<button type="button" class="btn ghost small" id="acc-hidden">${showHidden ? 'Hide' : 'Show'} ${hidden} hidden</button>` : ''}</div>
      <p class="muted small bud-key">A loan (Fuliza, M-Shwari, Hustler Fund) shows what is owed. Borrowing is money moved from the loan into M-Pesa; paying it back is money moved from M-Pesa into the loan. Tap an account to change it or correct its balance.</p>`;
  }

  // ---- Categories ----
  function categoriesHtml(){
    const s = stats(month);
    const box = kind => {
      const list = cats.filter(c => c.kind === kind && (showHidden || !c.archived) && inBook(c));
      return `<section class="panel${kind === 'expense' ? ' money-wide' : ''}">
        <h2>${kind === 'expense' ? 'Spending' : 'Income'}</h2>
        <ul class="m-cats">${list.map(c => `
          <li data-catrow="${c.id}" class="${c.archived ? 'is-hidden' : ''}">
            <input class="m-cat-icon" value="${esc(c.icon)}" maxlength="4" aria-label="Icon" placeholder="•">
            <input class="m-cat-name" value="${esc(c.name)}" placeholder="Category" aria-label="Name">
            ${kind === 'expense' ? `<input class="m-cat-limit" inputmode="numeric" value="${c.monthly_limit == null ? '' : esc(c.monthly_limit)}" placeholder="no limit" aria-label="Monthly limit in KES" title="Monthly limit (KES)">` : ''}
            <button type="button" class="link muted small m-cat-sum" data-cat-lines="${c.id}" data-cat-kind="${kind}" title="Show its lines">${kes((kind === 'expense' ? s.byCat : s.inByCat).get(c.id) || 0)}</button>
            ${hasBooks ? `<button type="button" class="nb-kind${bookOf(c) === 'business' ? ' on' : ''}" data-cat-book title="Personal or business (tap to switch)">${bookOf(c) === 'business' ? 'business' : 'personal'}</button>` : ''}
            <button type="button" class="nb-x" data-cat-hide title="${c.archived ? 'Show again' : 'Hide (old lines keep it)'}" aria-label="${c.archived ? 'Show again' : 'Hide'}">${c.archived ? '↺' : '✕'}</button>
          </li>`).join('')}</ul>
        <button type="button" class="btn ghost small" data-cat-add="${kind}">+ Category</button>
      </section>`;
    };
    const hidden = cats.filter(c => c.archived).length;
    const noBizCats = book === 'business' && !cats.some(c => bookOf(c) === 'business');
    return `${noBizCats ? `<div class="panel money-setup"><p>No business categories yet.</p><div class="toolbar"><button type="button" class="btn primary" id="biz-seed">Add business categories</button></div>
        <p class="muted small">Stock & supplies, rent, wages, transport, marketing, equipment, utilities, licences and fees; sales and services for money in.</p></div>` : ''}
      <div class="money-grid">${box('expense')}${box('income')}${hasBooks ? labelsHtml(s) : ''}</div>
      <p class="muted small bud-key">The limit is KES a month; Overview marks a category that goes over. The total beside each is ${esc(monthName(month, { month: 'long' }))}.
      ${hidden ? `<button type="button" class="link small" id="cat-hidden">${showHidden ? 'Hide' : 'Show'} ${hidden} hidden</button>` : ''}</p>`;
  }

  // Labels: a named bill or payee, found by its words (paybill or till name, account or phone number).
  function labelsHtml(s){
    const list = labels.filter(l => (showHidden || !l.archived) && inBook(l));
    const catOpts = l => `<option value="">No category</option>` + cats.filter(c => c.kind === 'expense' && (!c.archived || c.id === l.category_id) && bookOf(c) === bookOf(l))
      .map(c => `<option value="${c.id}"${c.id === l.category_id ? ' selected' : ''}>${esc(catLabel(c))}</option>`).join('');
    const budOpts = l => `<option value="">No budget item</option>` + (WK.budgetItems ? WK.budgetItems() : [])
      .map(i => `<option value="${i.id}"${i.id === l.budget_item_id ? ' selected' : ''}>${esc(i.name || 'Item')}</option>`).join('');
    return `<section class="panel money-wide">
      <h2>Labels <span class="muted small">bills and payees by name</span></h2>
      <p class="muted small">A line whose payee or note has one of a label's words (a paybill name like KPLC, an account number, a till or phone number) gets the label, with its category, book and budget item. Phone M-Pesa lines too.</p>
      <ul class="m-labels">${list.map(l => `
        <li data-labrow="${l.id}" class="${l.archived ? 'is-hidden' : ''}">
          <div class="m-lab-top">
            <input class="m-cat-icon" data-f="icon" value="${esc(l.icon)}" maxlength="4" aria-label="Icon" placeholder="🏷️">
            <input class="m-cat-name" data-f="name" value="${esc(l.name)}" placeholder="Electricity (house)" aria-label="Name">
            <button type="button" class="link muted small m-cat-sum" data-label="${l.id}" title="Show its lines">${kes(s.byLabel.get(l.id) || 0)}</button>
            <button type="button" class="nb-kind${bookOf(l) === 'business' ? ' on' : ''}" data-lab-book title="Personal or business">${bookOf(l)}</button>
            <button type="button" class="nb-x" data-lab-hide aria-label="${l.archived ? 'Show again' : 'Hide'}">${l.archived ? '↺' : '✕'}</button>
          </div>
          <input class="m-lab-match" data-f="matches" value="${esc((l.matches || []).join(', '))}" placeholder="Words that find it: KPLC, 37188812345" aria-label="Words that find it">
          <div class="m-lab-pick"><select data-f="category_id" aria-label="Category">${catOpts(l)}</select><select data-f="budget_item_id" aria-label="Budget item">${budOpts(l)}</select></div>
        </li>`).join('')}</ul>
      <div class="toolbar"><button type="button" class="btn ghost small" id="lab-add">+ Label</button>
        <button type="button" class="btn ghost small" id="lab-apply" title="Give the label to earlier lines that match">Label earlier lines</button></div>
    </section>`;
  }

  const labTimers = {};
  function bindLabels(el){
    el.querySelectorAll('[data-labrow]').forEach(li => {
      const l = lab(li.dataset.labrow);
      const save = now => {
        clearTimeout(labTimers[l.id]);
        const run = async () => {
          const { error } = await WK.db.from('money_labels').update({ name: l.name, icon: l.icon, matches: l.matches, category_id: l.category_id || null,
            budget_item_id: l.budget_item_id || null, book: bookOf(l), archived: l.archived, updated_at: new Date().toISOString() }).eq('id', l.id);
          if (error) WK.toast('Not saved: ' + error.message);
        };
        if (now){ run(); render(); } else labTimers[l.id] = setTimeout(run, 600);
      };
      li.querySelectorAll('[data-f]').forEach(inp => {
        const f = inp.dataset.f;
        const set = () => {
          if (f === 'matches') l.matches = inp.value.split(',').map(x => x.trim()).filter(Boolean);
          else if (f === 'icon') l.icon = inp.value.trim();
          else l[f] = inp.value || (f === 'name' ? '' : null);
        };
        if (inp.tagName === 'SELECT') inp.onchange = () => { set(); save(true); };
        else inp.oninput = () => { set(); save(); };
      });
      li.querySelector('[data-lab-book]').onclick = () => { l.book = bookOf(l) === 'business' ? 'personal' : 'business'; if (l.category_id && bookOf(cat(l.category_id)) !== l.book) l.category_id = null; save(true); };
      li.querySelector('[data-lab-hide]').onclick = () => { l.archived = !l.archived; save(true); };
    });
    if ($('lab-add')) $('lab-add').onclick = async () => {
      const { data, error } = await WK.db.from('money_labels').insert([{ name: '', book: book === 'business' ? 'business' : 'personal', sort: labels.reduce((m, l) => Math.max(m, l.sort || 0), 0) + 1 }]).select().single();
      if (error){ WK.toast('Not added: ' + error.message); return; }
      labels.push(data); render();
      const inp = $('section-money').querySelector(`[data-labrow="${data.id}"] [data-f=name]`);
      if (inp) inp.focus();
    };
    if ($('lab-apply')) $('lab-apply').onclick = applyLabels;
    if ($('biz-seed')) $('biz-seed').onclick = seedBusiness;
  }

  // Earlier lines (the last year) with no label get the one that matches them.
  async function applyLabels(){
    const since = new Date(); since.setFullYear(since.getFullYear() - 1);
    const { data, error } = await WK.db.from('money_tx').select('id, payee, note, kind, category_id, book, budget_item_id').is('label_id', null).neq('kind', 'transfer').gte('occurred_at', since.toISOString()).limit(2000);
    if (error){ WK.toast('Could not read the lines: ' + error.message); return; }
    let n = 0;
    for (const t of data || []){
      const l = matchLabel(t.payee, t.note);
      if (!l) continue;
      const patch = { label_id: l.id, book: bookOf(l), updated_at: new Date().toISOString() };
      if (!t.category_id && l.category_id && t.kind === 'expense') patch.category_id = l.category_id;
      const { error: e2 } = await WK.db.from('money_tx').update(patch).eq('id', t.id);
      if (!e2) n++;
    }
    WK.toast(n ? `${n} earlier line${n === 1 ? '' : 's'} labelled.` : 'No unlabelled lines match a label.');
    await reloadAll();
  }

  const BUSINESS_CATS = {
    expense: [['📦', 'Stock & supplies'], ['🏢', 'Rent & premises'], ['👷', 'Wages & casuals'], ['🚚', 'Transport & delivery'], ['📣', 'Marketing'],
      ['🛠️', 'Equipment & repairs'], ['💡', 'Business utilities'], ['📄', 'Licences, KRA & fees'], ['🧾', 'Other business costs']],
    income: [['💰', 'Sales'], ['🤝', 'Services'], ['➕', 'Other business income']]
  };
  async function seedBusiness(){
    const rows = Object.entries(BUSINESS_CATS).flatMap(([kind, list]) => list.map(([icon, name], i) => ({ kind, icon, name, book: 'business', sort: 100 + i })));
    const { data, error } = await WK.db.from('money_categories').insert(rows).select();
    if (error){ WK.toast('Not added: ' + error.message); return; }
    cats = cats.concat(data || []);
    render();
    WK.toast('Business categories added. Add a business account too if the business has its own M-Pesa, till or cash.');
  }

  function bindBody(el){
    const ml = el.querySelector('#money-letter');
    if (ml) ml.onclick = () => { const m = shift(WK.isoDate().slice(0, 7), -1);
      WK.openEntry(null, { title: `${monthName(m)} in money`, body: monthLetter(m), areas: ['Wealth & Finance'] }); };
    el.querySelectorAll('[data-tx]').forEach(b => { b.onclick = () => openTx((found || []).concat(txs).find(t => t.id === b.dataset.tx)); });
    // On Overview an account shows its lines; on Accounts it opens to be changed.
    el.querySelectorAll('[data-acc]').forEach(b => { b.onclick = () => view === 'overview' ? showLines({ account: b.dataset.acc }) : openAccount(acc(b.dataset.acc)); });
    el.querySelectorAll('[data-card]').forEach(c => {
      c.classList.add('is-tap'); c.tabIndex = 0; c.setAttribute('role', 'button');
      const go = () => {
        const k = c.dataset.card;
        if (k === 'income' || k === 'expense') showLines({ kind: k });
        else if (k === 'all') showLines({});
        else if (k === 'fees') showLines({ fees: true });
        else if (k === 'pace') showLines({}, { group: 'day' });
        else if (k === 'accounts'){ view = 'accounts'; render(); }
        else if (k === 'business'){ book = 'business'; WK.store('wk_money_book', book); render(); }
      };
      c.onclick = go;
      c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); go(); } };
    });
    el.querySelectorAll('[data-week]').forEach(li => { li.style.cursor = 'pointer'; li.onclick = () => { const [from, to] = li.dataset.week.split('|'); showLines({ from, to }); }; });
    el.querySelectorAll('[data-budget]').forEach(b => { b.onclick = () => showLines({ budget: b.dataset.budget }); });
    el.querySelectorAll('[data-unfilt]').forEach(b => { b.onclick = () => {
      const k = b.dataset.unfilt;
      if (k === 'all'){ clearFilt(); found = null; }
      else if (k === 'week'){ filt.from = ''; filt.to = ''; }
      else filt[k] = k === 'fees' ? false : '';
      render();
    }; });
    el.querySelectorAll('[data-reserve]').forEach(b=>b.onclick=()=>{
      const goal=WK.goals().find(g=>g.id===b.dataset.reserve);
      if(goal) WK.openGoal(goal);
    });
    el.querySelectorAll('[data-view-go]').forEach(b => { b.onclick = () => { view = b.dataset.viewGo; WK.store('wk_money_view', view); render(); }; });
    el.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => WK.show(b.dataset.go); });
    el.querySelectorAll('[data-cat]').forEach(li => { li.style.cursor = 'pointer'; li.onclick = () => {
      const c = li.dataset.cat;
      showLines(c === 'fees' ? { fees: true } : { category: c, kind: 'expense' });
    }; });
    el.querySelectorAll('[data-cat-lines]').forEach(b => { b.onclick = () => showLines({ category: b.dataset.catLines, kind: b.dataset.catKind }); });
    el.querySelectorAll('[data-label]').forEach(b => { b.onclick = () => showLines({ label: b.dataset.label }); });
    el.querySelectorAll('[data-payee]').forEach(b => { b.onclick = async () => { filt.q = b.dataset.payee; view = 'list'; await search(); render(); }; });
    el.querySelectorAll('[data-month]').forEach(g => { g.onclick = async () => { if (g.dataset.month === month) return; month = g.dataset.month; await loadMonth(); render(); }; });
    if ($('mf-q')){
      $('mf-q').oninput = () => { filt.q = $('mf-q').value; clearTimeout(searchTimer); searchTimer = setTimeout(async () => { await search(); render(); const q = $('mf-q'); if (q){ q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 350); };
      ['account', 'category', 'kind', 'label'].forEach(k => { if ($('mf-' + k)) $('mf-' + k).onchange = e => { filt[k] = e.target.value; render(); }; });
      $('mf-order').onchange = e => { order = e.target.value; WK.store('wk_money_order', order); render(); };
      if ($('mf-group')) $('mf-group').onchange = e => { group = e.target.value; WK.store('wk_money_group', group); render(); };
      $('mf-csv').onclick = csv;
    }
    if ($('acc-add')) $('acc-add').onclick = () => openAccount(null);
    if ($('acc-hidden')) $('acc-hidden').onclick = () => { showHidden = !showHidden; render(); };
    if ($('cat-hidden')) $('cat-hidden').onclick = () => { showHidden = !showHidden; render(); };
    bindCategories(el);
    bindLabels(el);
  }

  // Categories save as they're typed, like the Budget page.
  const catTimers = {};
  function bindCategories(el){
    el.querySelectorAll('[data-catrow]').forEach(li => {
      const c = cat(li.dataset.catrow);
      const save = (now) => {
        clearTimeout(catTimers[c.id]);
        const run = async () => {
          const { error } = await WK.db.from('money_categories').update(Object.assign({ name: c.name, icon: c.icon, monthly_limit: c.monthly_limit, archived: c.archived, updated_at: new Date().toISOString() }, hasBooks ? { book: bookOf(c) } : {})).eq('id', c.id);
          if (error) WK.toast('Not saved: ' + error.message);
        };
        if (now){ run(); render(); } else catTimers[c.id] = setTimeout(run, 600);
      };
      li.querySelector('.m-cat-icon').oninput = e => { c.icon = e.target.value.trim(); save(); };
      li.querySelector('.m-cat-name').oninput = e => { c.name = e.target.value; save(); };
      const lim = li.querySelector('.m-cat-limit');
      if (lim){ lim.oninput = () => { const d = lim.value.replace(/\D/g, ''); if (d !== lim.value) lim.value = d; c.monthly_limit = d === '' ? null : Number(d); save(); }; }
      li.querySelector('[data-cat-hide]').onclick = () => { c.archived = !c.archived; save(true); };
      const bk = li.querySelector('[data-cat-book]');
      if (bk) bk.onclick = () => { c.book = bookOf(c) === 'business' ? 'personal' : 'business'; save(true); };
    });
    el.querySelectorAll('[data-cat-add]').forEach(b => { b.onclick = async () => {
      const kind = b.dataset.catAdd;
      const sort = cats.filter(c => c.kind === kind).reduce((m, c) => Math.max(m, c.sort || 0), 0) + 1;
      const { data, error } = await WK.db.from('money_categories').insert([Object.assign({ kind, name: '', sort }, hasBooks ? { book: book === 'business' ? 'business' : 'personal' } : {})]).select().single();
      if (error){ WK.toast('Not added: ' + error.message); return; }
      cats.push(data); render();
      const inp = $('section-money').querySelector(`[data-catrow="${data.id}"] .m-cat-name`);
      if (inp) inp.focus();
    }; });
  }

  // ---------------- First time ----------------
  const START_ACCOUNTS = [
    ['M-Pesa', 'mpesa'], ['Cash', 'cash'], ['M-Shwari savings', 'savings'],
    ['Fuliza', 'loan'], ['M-Shwari loan', 'loan'], ['NCBA loan', 'loan'], ['Hustler Fund', 'loan']
  ];
  const START_CATS = {
    expense: [['🍲', 'Food & groceries'], ['☕', 'Eating out'], ['⛽', 'Fare & fuel'], ['💡', 'Bills: power, water, wifi'], ['🏠', 'Rent & home'],
      ['📱', 'Airtime & data'], ['🏋️', 'Gym & health'], ['🛡️', 'Insurance, NHIF & KRA'], ['🛍️', 'Shopping'], ['🎬', 'Subscriptions & fun'],
      ['👪', 'Family & gifts'], ['🙏', 'Giving & church'], ['🎓', 'Books & learning'], ['🧴', 'Personal care'], ['🔧', 'Repairs'],
      ['💳', 'Loan interest & charges'], ['📦', 'Other']],
    income: [['💼', 'Salary'], ['🧰', 'Business & side work'], ['🎁', 'Gifts received'], ['↩️', 'Refunds'], ['➕', 'Other income']]
  };
  function setupHtml(){
    return `<div class="section-head"><h1>Money</h1></div>
      <div class="panel money-setup">
        <h2>Where does the money go?</h2>
        <p>Log what comes in and what goes out, see it by category and month, and keep the Budget honest. The phone app can read M-Pesa messages and suggest each line for you to confirm.</p>
        <p class="muted small">To start: M-Pesa, Cash, M-Shwari savings, and the loans from your Budget page (Fuliza, M-Shwari, NCBA, Hustler Fund), with everyday categories. All of it can be renamed, hidden or added to.</p>
        <div class="toolbar"><button type="button" class="btn primary" id="money-seed">Set it up</button>
        <button type="button" class="btn ghost" id="money-blank">Just M-Pesa and Cash</button></div>
      </div>`;
  }
  function bindSetup(){
    $('money-seed').onclick = () => seed(true);
    $('money-blank').onclick = () => seed(false);
  }
  async function seed(full){
    const accs = (full ? START_ACCOUNTS : START_ACCOUNTS.slice(0, 2)).map(([name, kind], i) => ({ name, kind, sort: i + 1 }));
    const cs = Object.entries(START_CATS).flatMap(([kind, list]) => list.map(([icon, name], i) => ({ kind, icon, name, sort: i + 1 })));
    const a = await WK.db.from('money_accounts').insert(accs).select();
    if (a.error){ WK.toast('Not set up: ' + a.error.message); return; }
    const c = cats.length ? { data: [] } : await WK.db.from('money_categories').insert(cs).select();
    if (c.error){ WK.toast('Categories not added: ' + c.error.message); }
    accounts = a.data || []; cats = cats.concat(c.data || []);
    accounts.sort((x, y) => x.sort - y.sort); cats.sort((x, y) => x.sort - y.sort);
    await reloadAll();
    view = 'accounts';
    render();
    WK.toast('Set up. Tap each account to put in its balance today.');
  }

  // ---------------- The line editor ----------------
  const dlg = document.createElement('dialog');
  dlg.className = 'wide-dialog money-dialog';
  dlg.innerHTML = `<form method="dialog" id="tx-form" class="money-form">
    <h2 id="tx-title">Add a line</h2>
    <div class="seg" role="radiogroup" aria-label="Kind">
      <label><input type="radio" name="tx-kind" value="expense" checked><span>Spent</span></label>
      <label><input type="radio" name="tx-kind" value="income"><span>Received</span></label>
      <label><input type="radio" name="tx-kind" value="transfer"><span>Moved</span></label>
    </div>
    <div class="seg seg-book" role="radiogroup" aria-label="Personal or business" id="tx-books">
      <label><input type="radio" name="tx-book" value="personal" checked><span>Personal</span></label>
      <label><input type="radio" name="tx-book" value="business"><span>Business</span></label>
    </div>
    <div class="row2">
      <label>Amount (KES)<input id="tx-amount" inputmode="decimal" autocomplete="off" required placeholder="0"></label>
      <label>Transaction cost<input id="tx-fee" inputmode="decimal" autocomplete="off" placeholder="0"></label>
    </div>
    <div class="row2">
      <label><span id="tx-acc-label">From</span><select id="tx-account"></select></label>
      <label data-only="transfer">To<select id="tx-to"></select></label>
      <label data-not="transfer">Category<select id="tx-category"></select></label>
    </div>
    <div class="row2">
      <label><span id="tx-payee-label">Paid to</span><input id="tx-payee" list="tx-payees" autocomplete="off" placeholder="Shop, person, paybill…"></label>
      <label>When<input id="tx-when" type="datetime-local" required></label>
    </div>
    <datalist id="tx-payees"></datalist>
    <div class="row2">
      <label>Note<input id="tx-note" maxlength="300" placeholder="What it was for"></label>
      <label id="tx-label-wrap" data-not="transfer">Label<select id="tx-label"></select></label>
    </div>
    <div class="row2" data-only="expense">
      <label>Pays a budget item<select id="tx-budget"></select></label>
      <label>Buys a wish<select id="tx-wish"></select></label>
    </div>
    <div class="row2">
      <label>M-Pesa code<input id="tx-ref" maxlength="20" autocomplete="off" placeholder="e.g. TKB12AB3CD"></label>
      <label>Receipt<span class="tx-receipt"><input id="tx-file" type="file" accept="image/*,application/pdf"><a id="tx-receipt-link" target="_blank" rel="noopener" hidden>Open</a><button type="button" class="link small" id="tx-receipt-rm" hidden>Remove</button></span></label>
    </div>
    <p class="error" id="tx-error"></p>
    <div class="dialog-actions">
      <button type="button" class="btn ghost danger" id="tx-delete" hidden>Delete</button>
      <span class="spacer"></span>
      <button type="button" class="btn ghost" id="tx-cancel">Cancel</button>
      <button type="submit" class="btn primary" id="tx-save">Save</button>
    </div>
  </form>`;
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(dlg));

  let editing = null, receiptGone = false;
  const kindNow = () => dlg.querySelector('input[name=tx-kind]:checked').value;
  const bookNow = () => hasBooks ? dlg.querySelector('input[name=tx-book]:checked').value : 'personal';
  const setBook = b => { const r = dlg.querySelector(`input[name=tx-book][value="${b || 'personal'}"]`); if (r) r.checked = true; };
  const opts = (list, cur, empty) => (empty != null ? `<option value="">${esc(empty)}</option>` : '') + list.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');

  function fillPickers(t){
    const k = kindNow();
    const live = accounts.filter(a => !a.archived || a.id === t.account_id || a.id === t.to_account_id);
    $('tx-account').innerHTML = opts(live.map(a => [a.id, a.name]), t.account_id || (liveAccounts()[0] || {}).id);
    $('tx-to').innerHTML = opts(live.map(a => [a.id, a.name]), t.to_account_id || (live.find(a => a.id !== $('tx-account').value) || {}).id);
    const cs = cats.filter(c => c.kind === (k === 'income' ? 'income' : 'expense') && (!c.archived || c.id === t.category_id) && (!hasBooks || bookOf(c) === bookNow() || c.id === t.category_id));
    $('tx-category').innerHTML = opts(cs.map(c => [c.id, catLabel(c)]), t.category_id, 'Uncategorised');
    const items = (WK.budgetItems ? WK.budgetItems() : []).filter(i => i.monthly || !(i.paid || []).includes('once') || i.id === t.budget_item_id);
    $('tx-budget').innerHTML = opts(items.map(i => [i.id, `${i.name || 'Item'}${i.amount != null ? ' — ' + kesShort(i.amount) : ''}`]), t.budget_item_id, '—');
    const wishes = (WK.wishItems ? WK.wishItems() : []).filter(w => !w.got || w.id === t.wishlist_item_id);
    $('tx-wish').innerHTML = opts(wishes.map(w => [w.id, `${w.name || 'Wish'}${w.price != null ? ' — ' + kesShort(w.price) : ''}`]), t.wishlist_item_id, '—');
    $('tx-label').innerHTML = opts(labels.filter(l => !l.archived || l.id === t.label_id).map(l => [l.id, (l.icon ? l.icon + ' ' : '') + (l.name || 'Label') + (bookOf(l) === 'business' ? ' (business)' : '')]), t.label_id, '—');
    $('tx-payees').innerHTML = [...payees.values()].slice(0, 300).map(p => `<option value="${esc(p.payee)}">`).join('');
  }
  function showKind(){
    const k = kindNow();
    dlg.querySelectorAll('[data-only]').forEach(x => { x.hidden = x.dataset.only !== k; });
    dlg.querySelectorAll('[data-not]').forEach(x => { x.hidden = x.dataset.not === k; });
    $('tx-books').hidden = !hasBooks;
    $('tx-label-wrap').hidden = !hasBooks || !labels.length || k === 'transfer';
    $('tx-acc-label').textContent = k === 'income' ? 'Into' : 'From';
    $('tx-payee-label').textContent = k === 'income' ? 'From whom' : k === 'transfer' ? 'Label' : 'Paid to';
    $('tx-payee').placeholder = k === 'income' ? 'Employer, client, person…' : k === 'transfer' ? 'Cash withdrawal, Fuliza repayment…' : 'Shop, person, paybill…';
  }

  // t: an existing line, null for a new one, or { new: true, ...prefill }.
  function openTx(t){
    if (!accounts.length){ WK.show('money'); return; }
    const fresh = !t || t.new;
    editing = fresh ? null : t;
    const v = t || {};
    receiptGone = false;
    $('tx-title').textContent = fresh ? 'Add a line' : 'Change the line';
    dlg.querySelector(`input[name=tx-kind][value="${v.kind || 'expense'}"]`).checked = true;
    $('tx-amount').value = v.amount != null ? v.amount : '';
    $('tx-fee').value = num(v.fee) ? v.fee : '';
    $('tx-payee').value = v.payee || '';
    $('tx-note').value = v.note || '';
    $('tx-ref').value = v.ref || '';
    $('tx-when').value = localInput(v.occurred_at ? new Date(v.occurred_at) : new Date());
    $('tx-file').value = '';
    $('tx-error').textContent = '';
    $('tx-delete').hidden = fresh;
    // A new line is in the book of the account it's paid from (or the book being looked at).
    setBook(v.book || (fresh && acc(v.account_id) ? bookOf(acc(v.account_id)) : book === 'business' ? 'business' : 'personal'));
    fillPickers(v);
    if (fresh && !v.label_id) applyLabel(matchLabel(v.payee || '', v.note || ''), true);
    showKind();
    receiptLink(v.receipt_path);
    dlg.showModal();
    setTimeout(() => (v.amount != null ? $('tx-payee') : $('tx-amount')).focus(), 30);
  }
  async function receiptLink(path){
    const a = $('tx-receipt-link');
    a.hidden = true; $('tx-receipt-rm').hidden = !path;
    if (!path) return;
    const { data } = await WK.db.storage.from(BUCKET).createSignedUrl(path, 3600);
    if (data && data.signedUrl){ a.href = data.signedUrl; a.hidden = false; }
  }

  const current = () => ({ account_id: $('tx-account').value, to_account_id: $('tx-to').value, category_id: $('tx-category').value || null,
    budget_item_id: $('tx-budget').value || null, wishlist_item_id: $('tx-wish').value || null, label_id: $('tx-label').value || null });
  dlg.querySelectorAll('input[name=tx-kind]').forEach(r => { r.onchange = () => { fillPickers({ account_id: $('tx-account').value, to_account_id: $('tx-to').value, label_id: $('tx-label').value || null }); showKind(); }; });
  dlg.querySelectorAll('input[name=tx-book]').forEach(r => { r.onchange = () => fillPickers(Object.assign(current(), { category_id: null })); });
  dlg.querySelector('#tx-account').onchange = () => { if (!editing){ const a = acc($('tx-account').value); if (a && bookOf(a) !== bookNow()){ setBook(bookOf(a)); fillPickers(Object.assign(current(), { category_id: null })); } } };
  // A label brings its book, category and budget item (filling only what's empty, unless it was just picked).
  function applyLabel(l, onlyEmpty){
    if (!l) return;
    if (!onlyEmpty || !$('tx-label').value) $('tx-label').value = l.id;
    if (bookOf(l) !== bookNow()){ setBook(bookOf(l)); fillPickers(Object.assign(current(), { category_id: null, label_id: l.id })); }
    if (l.category_id && (!onlyEmpty || !$('tx-category').value) && [...$('tx-category').options].some(o => o.value === l.category_id)) $('tx-category').value = l.category_id;
    if (l.budget_item_id && kindNow() === 'expense' && (!onlyEmpty || !$('tx-budget').value) && [...$('tx-budget').options].some(o => o.value === l.budget_item_id)) $('tx-budget').value = l.budget_item_id;
  }
  dlg.querySelector('#tx-label').onchange = () => applyLabel(lab($('tx-label').value), false);
  dlg.querySelector('#tx-note').onchange = () => { if (!$('tx-label').value) applyLabel(matchLabel($('tx-payee').value, $('tx-note').value), true); };
  ['tx-amount', 'tx-fee'].forEach(id => { dlg.querySelector('#' + id).oninput = e => { const v = cleanAmount(e.target.value); if (v !== e.target.value) e.target.value = v; }; });
  dlg.querySelector('#tx-payee').onchange = () => {
    // The same payee as before: the same category (and account), unless one is picked.
    if (!$('tx-label').value) applyLabel(matchLabel($('tx-payee').value, $('tx-note').value), true);
    const p = payees.get($('tx-payee').value.trim().toLowerCase());
    if (!p || editing) return;
    if (p.category_id && !$('tx-category').value && [...$('tx-category').options].some(o => o.value === p.category_id)) $('tx-category').value = p.category_id;
  };
  dlg.querySelector('#tx-budget').onchange = () => {
    const i = (WK.budgetItems ? WK.budgetItems() : []).find(x => x.id === $('tx-budget').value);
    if (i && !$('tx-amount').value && i.amount != null) $('tx-amount').value = i.amount;
    if (i && !$('tx-payee').value) $('tx-payee').value = i.name;
  };
  dlg.querySelector('#tx-wish').onchange = () => {
    const w = (WK.wishItems ? WK.wishItems() : []).find(x => x.id === $('tx-wish').value);
    if (w && !$('tx-amount').value && w.price != null) $('tx-amount').value = w.price;
    if (w && !$('tx-note').value) $('tx-note').value = w.name;
  };
  dlg.querySelector('#tx-receipt-rm').onclick = () => { receiptGone = true; $('tx-receipt-link').hidden = true; $('tx-receipt-rm').hidden = true; };
  dlg.querySelector('#tx-cancel').onclick = () => dlg.close();
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

  // A photo goes up at most 1600 px wide, as JPEG; a PDF as it is.
  async function shrink(file){
    if (!/^image\//.test(file.type) || file.type === 'image/gif') return file;
    try {
      const img = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return await new Promise(res => c.toBlob(b => res(b || file), 'image/jpeg', 0.85));
    } catch (e){ return file; }
  }

  dlg.querySelector('#tx-form').onsubmit = async e => {
    e.preventDefault();
    const k = kindNow();
    const amount = Number($('tx-amount').value);
    if (!(amount > 0)){ $('tx-error').textContent = 'Put in the amount.'; $('tx-amount').focus(); return; }
    if (k === 'transfer' && $('tx-account').value === $('tx-to').value){ $('tx-error').textContent = 'Moving money needs two different accounts.'; return; }
    const when = new Date($('tx-when').value);
    if (isNaN(when)){ $('tx-error').textContent = 'Pick when it happened.'; return; }
    const id = editing ? editing.id : (crypto.randomUUID ? crypto.randomUUID() : undefined);
    const row = {
      kind: k, amount, fee: Number($('tx-fee').value) || 0, occurred_at: when.toISOString(),
      account_id: $('tx-account').value || null,
      to_account_id: k === 'transfer' ? $('tx-to').value || null : null,
      category_id: k === 'transfer' ? null : $('tx-category').value || null,
      budget_item_id: k === 'expense' ? $('tx-budget').value || null : null,
      wishlist_item_id: k === 'expense' ? $('tx-wish').value || null : null,
      payee: $('tx-payee').value.trim(), note: $('tx-note').value.trim(),
      ref: $('tx-ref').value.trim().toUpperCase(),
      updated_at: new Date().toISOString()
    };
    if (hasBooks) Object.assign(row, { book: bookNow(), label_id: k === 'transfer' ? null : $('tx-label').value || null });
    $('tx-save').disabled = true;
    try {
      const file = $('tx-file').files[0];
      const old = editing ? editing.receipt_path : '';
      if (file){
        const body = await shrink(file);
        const ext = body.type === 'application/pdf' ? 'pdf' : 'jpg';
        const path = `${WK.user.id}/${id || Date.now()}-${Date.now()}.${ext}`;
        const up = await WK.db.storage.from(BUCKET).upload(path, body, { contentType: body.type || file.type });
        if (up.error) throw up.error;
        row.receipt_path = path;
      } else if (receiptGone) row.receipt_path = '';
      const q = editing ? WK.db.from('money_tx').update(row).eq('id', editing.id)
                        : WK.db.from('money_tx').insert([Object.assign(id ? { id } : {}, row, { source: 'manual' })]);
      const { error } = await q;
      if (error){
        if (error.code === '23505') throw new Error('That M-Pesa code is already logged.');
        throw error;
      }
      if (old && row.receipt_path !== undefined && row.receipt_path !== old) WK.db.storage.from(BUCKET).remove([old]);
      await afterSave(row, when);
      await learnLabel(row);
      const p = row.payee.toLowerCase();
      if (p) payees.set(p, { payee: row.payee, category_id: row.category_id, account_id: row.account_id, kind: k });
      dlg.close();
      // Show the month the line is in.
      const m = WK.isoDate(when).slice(0, 7);
      if (m !== month && WK.isoDate().slice(0, 7) === month && !editing){ /* stay; it's in another month */ WK.toast('Saved in ' + monthName(m) + '.'); }
      await reloadAll();
    } catch (err){ $('tx-error').textContent = 'Not saved: ' + err.message; }
    finally { $('tx-save').disabled = false; }
  };

  // A label picked by hand for a payee it doesn't know yet learns that payee, so next time it's found.
  async function learnLabel(row){
    const l = row.label_id && lab(row.label_id);
    const p = (row.payee || '').trim();
    if (!l || !p || p.length < 3 || matchLabel(p) === l) return;
    l.matches = (l.matches || []).concat([p]);
    await WK.db.from('money_labels').update({ matches: l.matches, updated_at: new Date().toISOString() }).eq('id', l.id);
  }

  // A line that pays a budget item ticks it paid for its month; one that
  // buys a wish moves the wish to Got.
  async function afterSave(row, when){
    const m = WK.isoDate(when).slice(0, 7);
    const item = row.budget_item_id && (WK.budgetItems ? WK.budgetItems() : []).find(i => i.id === row.budget_item_id);
    if (item && row.kind==='expense' && row.source!=='adjust' && (!item.monthly || num(row.amount)>=num(item.amount))){
      const key = item.monthly ? m : 'once';
      if (!(item.paid || []).includes(key)){
        item.paid = (item.paid || []).concat([key]);
        await WK.db.from('budget_items').update({ paid: item.paid, updated_at: new Date().toISOString() }).eq('id', item.id);
      }
    }
    const wish = row.wishlist_item_id && (WK.wishItems ? WK.wishItems() : []).find(w => w.id === row.wishlist_item_id);
    if (wish && !wish.got){
      wish.got = true; wish.got_on = WK.isoDate(when);
      if (wish.price == null) wish.price = row.amount;
      await WK.db.from('wishlist_items').update({ got: true, got_on: wish.got_on, price: wish.price, updated_at: new Date().toISOString() }).eq('id', wish.id);
      WK.toast('🎉 ' + (wish.name || 'It') + ' is yours.');
    }
  }

  dlg.querySelector('#tx-delete').onclick = async () => {
    if (!editing) return;
    const b = $('tx-delete');
    if (b.dataset.sure !== '1'){ b.dataset.sure = '1'; b.textContent = 'Sure? Delete'; setTimeout(() => { b.dataset.sure = ''; b.textContent = 'Delete'; }, 3000); return; }
    b.dataset.sure = ''; b.textContent = 'Delete';
    const { error } = await WK.db.from('money_tx').delete().eq('id', editing.id);
    if (error){ $('tx-error').textContent = 'Not deleted: ' + error.message; return; }
    if (editing.receipt_path) WK.db.storage.from(BUCKET).remove([editing.receipt_path]);
    if (found) found = found.filter(t => t.id !== editing.id);
    dlg.close();
    await reloadAll();
  };

  // ---------------- The account editor ----------------
  const adlg = document.createElement('dialog');
  adlg.className = 'money-dialog';
  adlg.innerHTML = `<form method="dialog" id="acc-form" class="money-form">
    <h2 id="acc-title">Account</h2>
    <label>Name<input id="acc-name" required maxlength="60"></label>
    <div class="row2">
      <label>Kind<select id="acc-kind">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      <label data-loan>Limit (KES)<input id="acc-limit" inputmode="numeric" placeholder="none"></label>
    </div>
    <label id="acc-book-wrap">Personal or business<select id="acc-book"><option value="personal">Personal</option><option value="business">Business</option></select></label>
    <label id="acc-opening-label"><span id="acc-opening-text">Balance when added (KES)</span><input id="acc-opening" inputmode="decimal" placeholder="0"></label>
    <div id="acc-fix" class="acc-fix">
      <p class="small"><span id="acc-now"></span></p>
      <label><span id="acc-fix-text">Correct it to</span><input id="acc-fix-to" inputmode="decimal" placeholder="what it really is now"></label>
      <p class="muted small">Writes one adjustment line for the difference; it isn't counted as spending or income.</p>
    </div>
    <label class="check"><input type="checkbox" id="acc-archived"> Hidden (closed, or no longer used)</label>
    <p class="error" id="acc-error"></p>
    <div class="dialog-actions">
      <button type="button" class="btn ghost danger" id="acc-delete" hidden>Delete</button>
      <span class="spacer"></span>
      <button type="button" class="btn ghost" id="acc-cancel">Cancel</button>
      <button type="submit" class="btn primary">Save</button>
    </div>
  </form>`;
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(adlg));
  let accEditing = null;
  const loanUi = () => {
    const loan = $('acc-kind').value === 'loan';
    adlg.querySelector('[data-loan]').hidden = !loan;
    $('acc-opening-text').textContent = loan ? 'Owed when added (KES)' : 'Balance when added (KES)';
    $('acc-fix-text').textContent = loan ? 'Correct what is owed to' : 'Correct it to';
  };
  function openAccount(a){
    accEditing = a;
    $('acc-title').textContent = a ? a.name : 'New account';
    $('acc-name').value = a ? a.name : '';
    $('acc-kind').value = a ? a.kind : 'mpesa';
    $('acc-book').value = a ? bookOf(a) : book === 'business' ? 'business' : 'personal';
    $('acc-book-wrap').hidden = !hasBooks;
    $('acc-limit').value = a && a.credit_limit != null ? a.credit_limit : '';
    const loan = a && a.kind === 'loan';
    $('acc-opening').value = a ? (loan ? -num(a.opening) : num(a.opening)) || '' : '';
    $('acc-archived').checked = !!(a && a.archived);
    $('acc-fix').hidden = !a;
    $('acc-fix-to').value = '';
    $('acc-error').textContent = '';
    $('acc-delete').hidden = !a;
    if (a){ const b = balanceOf(a); $('acc-now').textContent = loan ? `Owed now: ${kes(Math.max(0, -b))}${b > 0 ? ` (in credit ${kes(b)})` : ''}` : `Balance now: ${kes(b)}`; }
    loanUi();
    adlg.showModal();
  }
  adlg.querySelector('#acc-kind').onchange = loanUi;
  ['acc-opening', 'acc-fix-to'].forEach(id => { adlg.querySelector('#' + id).oninput = e => { const v = cleanAmount(e.target.value); if (v !== e.target.value) e.target.value = v; }; });
  adlg.querySelector('#acc-limit').oninput = e => { e.target.value = e.target.value.replace(/\D/g, ''); };
  adlg.querySelector('#acc-cancel').onclick = () => adlg.close();
  adlg.addEventListener('click', e => { if (e.target === adlg) adlg.close(); });
  adlg.querySelector('#acc-form').onsubmit = async e => {
    e.preventDefault();
    const kind = $('acc-kind').value, loan = kind === 'loan';
    const opening = (Number($('acc-opening').value) || 0) * (loan ? -1 : 1);
    const row = { name: $('acc-name').value.trim() || 'Account', kind, opening,
      credit_limit: loan && $('acc-limit').value ? Number($('acc-limit').value) : null,
      archived: $('acc-archived').checked, updated_at: new Date().toISOString() };
    if (hasBooks) row.book = $('acc-book').value;
    let res;
    if (accEditing) res = await WK.db.from('money_accounts').update(row).eq('id', accEditing.id).select().single();
    else res = await WK.db.from('money_accounts').insert([Object.assign(row, { sort: accounts.reduce((m, a) => Math.max(m, a.sort || 0), 0) + 1 })]).select().single();
    if (res.error){ $('acc-error').textContent = 'Not saved: ' + res.error.message; return; }
    if (accEditing) Object.assign(accEditing, res.data); else accounts.push(res.data);
    // Correcting the balance: one adjustment line for the difference.
    const fix = $('acc-fix-to').value;
    if (accEditing && fix !== ''){
      await loadBalances();
      const target = Number(fix) * (loan ? -1 : 1);
      const diff = Math.round((target - balanceOf(accEditing)) * 100) / 100;
      if (diff){
        const { error } = await WK.db.from('money_tx').insert([{ kind: diff > 0 ? 'income' : 'expense', amount: Math.abs(diff), account_id: accEditing.id, source: 'adjust', ...(hasBooks ? { book: bookOf(accEditing) } : {}), note: 'Balance corrected', occurred_at: new Date().toISOString() }]);
        if (error){ $('acc-error').textContent = 'Balance not corrected: ' + error.message; return; }
      }
    }
    adlg.close();
    await reloadAll();
  };
  adlg.querySelector('#acc-delete').onclick = async () => {
    if (!accEditing) return;
    const { count } = await WK.db.from('money_tx').select('id', { count: 'exact', head: true }).or(`account_id.eq.${accEditing.id},to_account_id.eq.${accEditing.id}`);
    if (count){ $('acc-error').textContent = `It has ${count} line${count === 1 ? '' : 's'}: tick Hidden instead, so they keep their account.`; return; }
    const { error } = await WK.db.from('money_accounts').delete().eq('id', accEditing.id);
    if (error){ $('acc-error').textContent = 'Not deleted: ' + error.message; return; }
    accounts = accounts.filter(a => a !== accEditing);
    adlg.close();
    render();
  };


  // ---------------- Debts (sql/23) ----------------
  // Loans from lenders are accounts of kind 'loan'; the rest (lent to someone,
  // borrowed from someone) are money_debts with their payments.
  let debts = [], payments = [], debtsMissing = false;
  async function loadDebts(){
    const [d, p] = await Promise.all([
      WK.db.from('money_debts').select('*').order('closed').order('due_on', { nullsFirst: false }).order('created_at'),
      WK.db.from('money_debt_payments').select('*').order('paid_on').order('created_at')
    ]);
    debtsMissing = !!(d.error && isMissing(d.error));
    debts = d.error ? [] : d.data || [];
    payments = p.error ? [] : p.data || [];
  }
  const paysOf = d => payments.filter(p => p.debt_id === d.id);
  // What it came to (the first amount and anything added) and what's left.
  function debtSums(d){
    const ps = paysOf(d);
    const total = num(d.amount) + ps.filter(p => p.kind === 'more').reduce((a, p) => a + num(p.amount), 0);
    const paid = ps.filter(p => p.kind !== 'more').reduce((a, p) => a + num(p.amount), 0);
    return { total, paid, left: Math.max(0, total - paid) };
  }
  const dueText = d => {
    if (!d.due_on || d.closed) return '';
    const days = Math.round((new Date(d.due_on + 'T00:00:00') - new Date(WK.isoDate() + 'T00:00:00')) / 864e5);
    const when = new Date(d.due_on + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    return days < 0 ? `<span class="debt-late">Due ${esc(when)} · ${-days} day${days === -1 ? '' : 's'} late</span>` : days === 0 ? '<span class="debt-late">Due today</span>' : `<span class="muted small">Due ${esc(when)}${days <= 14 ? ` · in ${days} day${days === 1 ? '' : 's'}` : ''}</span>`;
  };
  function debtCard(d){
    const s = debtSums(d);
    const pct = s.total ? Math.min(100, Math.round(s.paid / s.total * 100)) : 0;
    return `<li><button type="button" class="debt-card" data-debt="${d.id}">
      <span class="debt-top"><b>${esc(d.who || 'Someone')}</b><b class="${d.direction === 'owe' ? 'owe' : 'm-in'}">${kes(s.left)}</b></span>
      <span class="debt-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
      <span class="debt-meta"><span class="muted small">${s.paid ? `${kes(s.paid)} of ${kes(s.total)} paid` : `${kes(s.total)}, nothing paid yet`}</span>${dueText(d)}</span>
      ${d.note ? `<span class="muted small debt-note">${esc(d.note)}</span>` : ''}
    </button></li>`;
  }
  function debtsHtml(){
    if (debtsMissing) return '<p class="empty">Run <code>sql/23-debts.sql</code> in Supabase to keep track of money lent and borrowed.</p>';
    const loans = liveAccounts().filter(a => a.kind === 'loan');
    const owedOn = a => Math.max(0, -balanceOf(a));
    const mine = debts.filter(inBook);
    const live = mine.filter(d => !d.closed), done = mine.filter(d => d.closed);
    const owe = live.filter(d => d.direction === 'owe'), owed = live.filter(d => d.direction === 'owed');
    const loanTotal = loans.reduce((a, l) => a + owedOn(l), 0);
    const oweTotal = loanTotal + owe.reduce((a, d) => a + debtSums(d).left, 0);
    const owedTotal = owed.reduce((a, d) => a + debtSums(d).left, 0);
    const late = live.filter(d => d.due_on && d.due_on < WK.isoDate());
    return `
      <div class="bud-sum money-sum">
        <div><span class="muted small">You owe</span><b class="${oweTotal ? 'owe' : ''}">${kes(oweTotal)}</b><span class="muted small">${loans.length ? `${kes(loanTotal)} on loans` : 'no loan accounts'}</span></div>
        <div><span class="muted small">Owed to you</span><b class="m-in">${kes(owedTotal)}</b><span class="muted small">${owed.length} ${owed.length === 1 ? 'person' : 'people'}</span></div>
        <div><span class="muted small">${owedTotal - oweTotal >= 0 ? 'Owed to you, all told' : 'You owe, all told'}</span><b class="${owedTotal - oweTotal < 0 ? 'owe' : ''}">${kes(Math.abs(owedTotal - oweTotal))}</b>${late.length ? `<span class="debt-late">${late.length} past the due day</span>` : ''}</div>
      </div>
      <div class="money-grid">
        <section class="panel">
          <h2>You owe <button type="button" class="link small" data-debt-new="owe">+ Add</button></h2>
          ${owe.length ? `<ul class="debt-list">${owe.map(debtCard).join('')}</ul>` : '<p class="muted small">No one. Money you borrow from a person goes here.</p>'}
        </section>
        <section class="panel">
          <h2>Owed to you <button type="button" class="link small" data-debt-new="owed">+ Add</button></h2>
          ${owed.length ? `<ul class="debt-list">${owed.map(debtCard).join('')}</ul>` : '<p class="muted small">No one. Money you lend goes here, so it comes back.</p>'}
        </section>
        <section class="panel money-wide">
          <h2>Loans <button type="button" class="link small" data-view-go="accounts">Accounts</button></h2>
          ${loans.length ? `<ul class="money-accounts">${loans.map(a => `<li class="debt-loan"><button type="button" class="money-acc" data-acc-open="${a.id}"><span>${esc(a.name)}${a.credit_limit != null ? `<small class="muted">limit ${kes(a.credit_limit)}</small>` : ''}</span><b class="${owedOn(a) ? 'owe' : ''}">${kes(owedOn(a))}</b></button><button type="button" class="btn small" data-loan-pay="${a.id}">Pay</button></li>`).join('')}</ul>
            <p class="muted small">Paying a loan is a transfer from M-Pesa (or another account) to it, so its balance comes down.</p>`
            : '<p class="muted small">Loans like Fuliza or M-Shwari are accounts of kind Loan, under Accounts.</p>'}
        </section>
        ${done.length ? `<section class="panel money-wide"><details><summary><b>Settled</b> <span class="muted small">${done.length}</span></summary><ul class="debt-list">${done.map(debtCard).join('')}</ul></details></section>` : ''}
      </div>`;
  }
  function bindDebts(el){
    el.querySelectorAll('[data-debt]').forEach(b => { b.onclick = () => openDebt(debts.find(d => d.id === b.dataset.debt)); });
    el.querySelectorAll('[data-debt-new]').forEach(b => { b.onclick = () => openDebt(null, b.dataset.debtNew); });
    el.querySelectorAll('[data-acc-open]').forEach(b => { b.onclick = () => openAccount(acc(b.dataset.accOpen)); });
    el.querySelectorAll('[data-loan-pay]').forEach(b => { b.onclick = () => {
      const a = acc(b.dataset.loanPay);
      const from = liveAccounts().find(x => x.kind !== 'loan');
      openTx({ new: true, kind: 'transfer', amount: Math.max(0, -balanceOf(a)) || null, account_id: from ? from.id : null, to_account_id: a.id, book: bookOf(a) });
    }; });
  }

  // A Money line for a debt: it moves the account's balance but isn't spending or income ('adjust').
  async function debtLine(accountId, out, amount, d, note, day){
    if (!accountId || !amount) return null;
    const row = { kind: out ? 'expense' : 'income', amount, account_id: accountId, source: 'adjust', payee: d.who || '', note,
      occurred_at: new Date(day + 'T12:00:00+03:00').toISOString() };
    if (hasBooks) row.book = bookOf(d);
    const { data, error } = await WK.db.from('money_tx').insert([row]).select('id').single();
    if (error) throw error;
    return data.id;
  }

  const ddlg = document.createElement('dialog');
  ddlg.className = 'money-dialog';
  ddlg.innerHTML = `<form method="dialog" id="debt-form" class="money-form">
    <h2 id="debt-title">Debt</h2>
    <div class="seg" role="radiogroup" aria-label="Which way">
      <label><input type="radio" name="debt-dir" value="owe"><span>I owe them</span></label>
      <label><input type="radio" name="debt-dir" value="owed"><span>They owe me</span></label>
    </div>
    <label>Who<input id="debt-who" required maxlength="80" placeholder="A name, or a business"></label>
    <div class="row2">
      <label>How much (KES)<input id="debt-amount" inputmode="decimal" required placeholder="0"></label>
      <label>Since<input type="date" id="debt-start"></label>
    </div>
    <div class="row2">
      <label>Due by (optional)<input type="date" id="debt-due"></label>
      <label id="debt-book-wrap">Personal or business<select id="debt-book"><option value="personal">Personal</option><option value="business">Business</option></select></label>
    </div>
    <label>Note<input id="debt-note" maxlength="200" placeholder="what it was for, how it's paid back"></label>
    <label id="debt-acc-wrap"><span id="debt-acc-text">The money went through</span><select id="debt-acc"></select></label>
    <p class="muted small" id="debt-acc-hint">Choosing an account adds a line there so its balance stays right. It isn't counted as spending or income.</p>
    <div id="debt-pays" class="debt-pays">
      <h3>Payments</h3>
      <ul id="debt-pay-list" class="debt-pay-list"></ul>
      <div class="debt-pay-add">
        <select id="pay-kind" aria-label="What happened"></select>
        <input id="pay-amount" inputmode="decimal" placeholder="KES" aria-label="Amount">
        <input type="date" id="pay-day" aria-label="Day">
        <select id="pay-acc" aria-label="Account"></select>
        <input id="pay-note" maxlength="120" placeholder="note (optional)" aria-label="Note">
        <button type="button" class="btn small" id="pay-add">Add</button>
      </div>
    </div>
    <label class="check"><input type="checkbox" id="debt-closed"> Settled (or let go): moves to Settled</label>
    <p class="error" id="debt-error"></p>
    <div class="dialog-actions">
      <button type="button" class="btn ghost danger" id="debt-delete" hidden>Delete</button>
      <span class="spacer"></span>
      <button type="button" class="btn ghost" id="debt-cancel">Close</button>
      <button type="submit" class="btn primary">Save</button>
    </div>
  </form>`;
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(ddlg));
  let debtEditing = null;
  const dirNow = () => (ddlg.querySelector('input[name=debt-dir]:checked') || {}).value || 'owe';
  const accOpts = (sel) => `<option value="">— not in Money</option>` + liveAccounts().filter(a => a.kind !== 'loan').map(a => `<option value="${a.id}"${a.id === sel ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
  function debtDirUi(){
    const owe = dirNow() === 'owe';
    $('debt-acc-text').textContent = owe ? 'Borrowed into (optional)' : 'Lent from (optional)';
    $('pay-kind').innerHTML = `<option value="pay">${owe ? 'I paid back' : 'They paid back'}</option><option value="more">${owe ? 'I borrowed more' : 'I lent more'}</option>`;
  }
  function payList(){
    const d = debtEditing;
    const ps = d ? paysOf(d) : [];
    const owe = dirNow() === 'owe';
    $('debt-pay-list').innerHTML = ps.length ? ps.map(p => `<li><span>${esc(new Date(p.paid_on + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }))}</span>
      <span>${p.kind === 'more' ? (owe ? 'Borrowed more' : 'Lent more') : 'Paid back'}${p.note ? ` · <span class="muted">${esc(p.note)}</span>` : ''}${p.tx_id ? ' <span class="muted small" title="Has a line in Money">· in Money</span>' : ''}</span>
      <b>${p.kind === 'more' ? '+' : '−'}${kes(p.amount)}</b><button type="button" class="link small danger" data-pay-rm="${p.id}" aria-label="Remove">✕</button></li>`).join('')
      : '<li class="muted small">Nothing paid yet.</li>';
    if (d){ const s = debtSums(d); $('debt-pay-list').insertAdjacentHTML('beforeend', `<li class="debt-left"><span></span><span>Left</span><b>${kes(s.left)}</b><span></span></li>`); }
    ddlg.querySelectorAll('[data-pay-rm]').forEach(b => { b.onclick = () => removePay(b.dataset.payRm); });
  }
  function openDebt(d, dir){
    if (debtsMissing){ WK.toast('Run sql/23-debts.sql in Supabase first.'); return; }
    debtEditing = d;
    $('debt-title').textContent = d ? (d.who || 'Debt') : dir === 'owed' ? 'Money owed to you' : 'Money you owe';
    ddlg.querySelector(`input[name=debt-dir][value="${d ? d.direction : dir || 'owe'}"]`).checked = true;
    $('debt-who').value = d ? d.who : '';
    $('debt-amount').value = d ? d.amount : '';
    $('debt-start').value = d ? d.started_on : WK.isoDate();
    $('debt-due').value = d && d.due_on ? d.due_on : '';
    $('debt-note').value = d ? d.note : '';
    $('debt-book').value = d ? bookOf(d) : book === 'business' ? 'business' : 'personal';
    $('debt-book-wrap').hidden = !hasBooks;
    $('debt-closed').checked = !!(d && d.closed);
    // The account only when it starts; later money goes through payments.
    $('debt-acc-wrap').hidden = $('debt-acc-hint').hidden = !!d;
    $('debt-acc').innerHTML = accOpts('');
    $('debt-pays').hidden = !d;
    $('pay-acc').innerHTML = accOpts('');
    $('pay-amount').value = ''; $('pay-note').value = ''; $('pay-day').value = WK.isoDate();
    $('debt-error').textContent = '';
    $('debt-delete').hidden = !d;
    debtDirUi(); payList();
    ddlg.showModal();
    setTimeout(() => (d ? $('pay-amount') : $('debt-who')).focus(), 30);
  }
  ddlg.querySelectorAll('input[name=debt-dir]').forEach(r => { r.onchange = () => { debtDirUi(); payList(); }; });
  ['debt-amount', 'pay-amount'].forEach(id => { ddlg.querySelector('#' + id).oninput = e => { const v = cleanAmount(e.target.value); if (v !== e.target.value) e.target.value = v; }; });
  ddlg.querySelector('#debt-cancel').onclick = () => ddlg.close();
  ddlg.addEventListener('click', e => { if (e.target === ddlg) ddlg.close(); });
  ddlg.addEventListener('close', () => { if (view === 'debts') render(); });
  ddlg.querySelector('#debt-form').onsubmit = async e => {
    e.preventDefault();
    const amount = Number($('debt-amount').value) || 0;
    if (!amount){ $('debt-error').textContent = 'How much was it?'; return; }
    const row = { direction: dirNow(), who: $('debt-who').value.trim(), amount, started_on: $('debt-start').value || WK.isoDate(),
      due_on: $('debt-due').value || null, note: $('debt-note').value.trim(), closed: $('debt-closed').checked, updated_at: new Date().toISOString() };
    if (hasBooks) row.book = $('debt-book').value;
    try {
      if (debtEditing){
        const { data, error } = await WK.db.from('money_debts').update(row).eq('id', debtEditing.id).select().single();
        if (error) throw error;
        Object.assign(debtEditing, data);
      } else {
        const { data, error } = await WK.db.from('money_debts').insert([Object.assign(row, { sort: debts.length })]).select().single();
        if (error) throw error;
        // Borrowed: money came in; lent: money went out.
        const tx = await debtLine($('debt-acc').value, row.direction === 'owed', amount, data, row.direction === 'owe' ? 'Borrowed' : 'Lent', row.started_on);
        if (tx){ await WK.db.from('money_debts').update({ start_tx_id: tx }).eq('id', data.id); data.start_tx_id = tx; }
        debts.push(data);
      }
    } catch (err){ $('debt-error').textContent = 'Not saved: ' + err.message; return; }
    ddlg.close();
    await reloadAll();
  };
  ddlg.querySelector('#pay-add').onclick = async () => {
    const d = debtEditing; if (!d) return;
    const amount = Number($('pay-amount').value) || 0;
    if (!amount){ $('debt-error').textContent = 'How much?'; $('pay-amount').focus(); return; }
    const kind = $('pay-kind').value, day = $('pay-day').value || WK.isoDate();
    // Money leaves you when you pay back what you owe, or lend more.
    const out = (d.direction === 'owe') === (kind === 'pay');
    let tx = null;
    try {
      tx = await debtLine($('pay-acc').value, out, amount, d, kind === 'pay' ? 'Debt paid back' : d.direction === 'owe' ? 'Borrowed more' : 'Lent more', day);
      const { data, error } = await WK.db.from('money_debt_payments').insert([{ debt_id: d.id, kind, amount, paid_on: day, note: $('pay-note').value.trim(), tx_id: tx }]).select().single();
      if (error) throw error;
      payments.push(data);
      // Paid off: it moves to Settled.
      if (debtSums(d).left <= 0 && !d.closed){
        await WK.db.from('money_debts').update({ closed: true, updated_at: new Date().toISOString() }).eq('id', d.id);
        d.closed = true; $('debt-closed').checked = true; WK.toast('Paid in full. Moved to Settled.');
      }
    } catch (err){ $('debt-error').textContent = 'Not added: ' + err.message; return; }
    $('pay-amount').value = ''; $('pay-note').value = ''; $('debt-error').textContent = '';
    payList();
    if (tx) await reloadAll();
  };
  async function removePay(id){
    const p = payments.find(x => x.id === id); if (!p) return;
    if (!confirm(p.tx_id ? 'Remove this payment and its line in Money?' : 'Remove this payment?')) return;
    const { error } = await WK.db.from('money_debt_payments').delete().eq('id', id);
    if (error){ $('debt-error').textContent = 'Not removed: ' + error.message; return; }
    if (p.tx_id) await WK.db.from('money_tx').delete().eq('id', p.tx_id);
    payments = payments.filter(x => x !== p);
    const d = debtEditing;
    if (d && d.closed && debtSums(d).left > 0){ await WK.db.from('money_debts').update({ closed: false }).eq('id', d.id); d.closed = false; $('debt-closed').checked = false; }
    payList();
    if (p.tx_id) await reloadAll();
  }
  ddlg.querySelector('#debt-delete').onclick = async () => {
    const d = debtEditing; if (!d) return;
    if (!confirm(`Delete the debt with ${d.who || 'them'} and its payments? Lines it added in Money stay.`)) return;
    const { error } = await WK.db.from('money_debts').delete().eq('id', d.id);
    if (error){ $('debt-error').textContent = 'Not deleted: ' + error.message; return; }
    debts = debts.filter(x => x !== d); payments = payments.filter(p => p.debt_id !== d.id);
    ddlg.close();
  };
  // Today: debts late or due within a week, and bills (Budget items with a due day, sql/24)
  // due within three days or late, still unpaid this month. [{ when, text, late }], soonest first.
  WK.dues = () => {
    const today = WK.isoDate(), out = [];
    const daysTo = iso => Math.round((new Date(iso + 'T00:00:00') - new Date(today + 'T00:00:00')) / 864e5);
    const say = n => n < 0 ? `${-n} day${n === -1 ? '' : 's'} late` : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
    debts.filter(d => !d.closed && d.due_on).forEach(d => {
      const n = daysTo(d.due_on); if (n > 7) return;
      const left = debtSums(d).left; if (!left) return;
      out.push({ n, late: n < 0, go: 'debts', text: `${d.direction === 'owe' ? `Pay ${d.who || 'them'}` : `${d.who || 'Someone'} owes you`} ${kes(left)} · ${say(n)}` });
    });
    const month = today.slice(0, 7), last = daysIn(month);
    (WK.budgetItems ? WK.budgetItems() : []).filter(i => i.monthly && i.due_day && !(i.paid || []).includes(month)).forEach(i => {
      const due = `${month}-${String(Math.min(i.due_day, last)).padStart(2, '0')}`;
      const n = daysTo(due); if (n > 3) return;
      out.push({ n, late: n < 0, go: 'budget', text: `${i.name || 'A bill'}${i.amount != null ? ' ' + kes(i.amount) : ''} · due ${say(n)}` });
    });
    return out.sort((a, b) => a.n - b.n);
  };

  // Vision: the accounts a goal can be saved in, and their balances now.
  WK.moneyAccounts = () => accounts.filter(a => !a.archived && a.kind !== 'loan' && balances[a.id]).map(a => ({ id: a.id, name: a.name, balance: balanceOf(a) }));
  // Saving pace: what came into an account, less what left it, over the last 90 days, a day.
  WK.savingPace = async accountId => {
    const since = new Date(Date.now() - 90 * 864e5).toISOString();
    const { data, error } = await WK.db.from('money_tx').select('kind, amount, fee, account_id, to_account_id')
      .or(`account_id.eq.${accountId},to_account_id.eq.${accountId}`).gte('occurred_at', since);
    if (error) return null;
    let net = 0;
    (data || []).forEach(t => {
      if (t.account_id === accountId) net += t.kind === 'income' ? num(t.amount) - num(t.fee) : -(num(t.amount) + num(t.fee));
      if (t.kind === 'transfer' && t.to_account_id === accountId) net += num(t.amount);
    });
    return net / 90;
  };
  // Money opened straight on Debts (from Today's "Due soon").
  WK.openDebts = () => { view = 'debts'; WK.store('wk_money_view', view); WK.show('money'); };
  // Today and Review: what's owed both ways.
  WK.debtTotals = () => {
    const live = debts.filter(d => !d.closed);
    return { owe: live.filter(d => d.direction === 'owe').reduce((a, d) => a + debtSums(d).left, 0),
      owed: live.filter(d => d.direction === 'owed').reduce((a, d) => a + debtSums(d).left, 0),
      late: live.filter(d => d.due_on && d.due_on < WK.isoDate()).length };
  };

  // ---------------- For the other sections ----------------
  // Quick add: "250 lunch" → a Spent line for KES 250 to "lunch".
  WK.openSpend = text => {
    WK.show('money');
    const m = String(text || '').trim().match(/^(?:ksh|kes)?\s*([\d,]+(?:\.\d+)?)\s*(.*)$/i) || String(text || '').trim().match(/^(.*?)\s+(?:ksh|kes)?\s*([\d,]+(?:\.\d+)?)$/i);
    let amount = null, payee = String(text || '').trim();
    if (m){ const a = /^[\d,]/.test(m[1]) ? m[1] : m[2]; amount = Number(a.replace(/,/g, '')); payee = (/^[\d,]/.test(m[1]) ? m[2] : m[1]).trim(); }
    const p = payees.get(payee.toLowerCase());
    setTimeout(() => openTx({ new: true, kind: 'expense', amount, payee, category_id: p ? p.category_id : null, account_id: p ? p.account_id : null }), 0);
  };
  // Review: the money of a week.
  WK.moneyBetween = async (fromIso, toIso) => {
    const { data, error } = await WK.db.from('money_tx').select('kind, amount, fee, source, category_id').gte('occurred_at', fromIso).lt('occurred_at', toIso);
    if (error) return null;
    const rows = (data || []).filter(t => t.source !== 'adjust');
    const out = rows.filter(t => t.kind === 'expense').reduce((a, t) => a + num(t.amount), 0) + rows.reduce((a, t) => a + num(t.fee), 0);
    const inn = rows.filter(t => t.kind === 'income').reduce((a, t) => a + num(t.amount), 0);
    const by = new Map();
    rows.filter(t => t.kind === 'expense').forEach(t => by.set(t.category_id, (by.get(t.category_id) || 0) + num(t.amount)));
    const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, v]) => ({ name: catLabel(cat(id)), v }));
    return { out, inn, n: rows.length, top };
  };
})();
