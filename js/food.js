/* Food: the diet plan (food-guide.js) with your own settings (sql/20-food.sql).
   Today     what to eat and drink today, your water and your numbers
   Plan      the week's timetable for your plan, and the other two
   Rules     the seven rules
   Foods     your food list with prices (food_items, sql/21); "+" puts it on the
             Shopping list with its price. Before sql/21, the plan's own list.
   Tea       the bedtime tea, its cautions, and the foods that protect
   Numbers   calories and protein, carbs and fat for your goal
   You       your plan, weekends, bed time and body numbers
   Today's page shows the day's line too (WK.food.panel). Shared with the app. */
(function(){
  const { $, esc } = WK;
  const G = WK.FOOD;
  const PARTS = [['today', 'Today'], ['health','Health'], ['plan', 'Plan'], ['rules', 'Rules'], ['foods', 'Foods'], ['tea', 'Tea'], ['numbers', 'Numbers'], ['you', 'You']];

  let part = WK.store('wk_food_part') || '';
  let set = null;            // the food_settings row, or null
  let items = [];            // food_items rows
  let itemsMissing = true;   // sql/21-food-items.sql not run yet
  let editing = '';          // the food_items id being edited, or 'new:<category>'
  let missing = false;       // sql/20-food.sql not run yet
  let loaded = false;
  let showPlan = '';         // which plan the Plan tab shows

  WK.section({ name: 'food', label: 'Food', load, render, reset(){ set = null; missing = false; loaded = false; items = []; itemsMissing = true; editing = ''; } });

  async function load(){
    const { data, error } = await WK.db.from('food_settings').select('*').maybeSingle();
    if (error){ missing = error.code === 'PGRST205' || error.code === '42P01'; loaded = true; if (missing) return; throw error; }
    missing = false; loaded = true;
    set = data || null;
    const fi = await WK.db.from('food_items').select('*').order('sort').order('name');
    itemsMissing = !!fi.error;
    items = fi.data || [];
    if (!part) part = set && set.plan ? 'today' : 'you';
  }

  // ---------- for Today ----------
  WK.food = {
    load: () => loaded ? Promise.resolve() : load().catch(() => {}),
    hint(){
      const day = WK.foodDay(set, WK.isoDate());
      return day.kind === 'plan' ? day.plan.title : day.kind === 'none' ? 'pick a plan' : day.weekend.title;
    },
    panel(){
      if (missing || !G) return '';
      const day = WK.foodDay(set, WK.isoDate());
      const n = WK.foodNumbers(set);
      return `<section class="panel food-today">
        <h2>🥗 Food <span class="muted small">${esc(day.kind === 'plan' ? day.plan.title + ' · ' + day.weekday : day.weekday)}</span></h2>
        ${dayHtml(day, n, true)}
        <button type="button" class="btn small" data-go="food">${day.kind === 'none' ? 'Choose a plan' : 'Open Food'}</button>
      </section>`;
    }
  };

  // ---------- drawing ----------
  function render(){
    const el = $('section-food');
    if (missing){
      el.innerHTML = '<div class="section-head"><h1>Food</h1></div><p class="empty">Run <code>sql/20-food.sql</code> in Supabase to start Food.</p>';
      return;
    }
    if (!part) part = 'today';
    el.innerHTML = `
      <div class="section-head"><h1>Food</h1></div>
      <div class="subtabs home-tabs" role="tablist">${PARTS.map(([k, l]) =>
        `<button type="button" role="tab" data-part="${k}" aria-selected="${k === part}">${l}</button>`).join('')}</div>
      ${G.tips[part] ? `<p class="muted small home-tip">💡 ${esc(G.tips[part])}</p>` : ''}
      <div class="food-body">${({ health: WK.health.render, today, plan, rules, foods, tea, numbers, you })[part]()}</div>`;
    el.querySelectorAll('[data-part]').forEach(b => b.onclick = () => { part = b.dataset.part; WK.store('wk_food_part', part); render(); });
    if(part==='health') WK.health.bind(); else bind(el);
  }

  function dayHtml(day, n, short){
    const water = n ? `<p class="food-water">💧 Water first, then about <b>${n.water} L</b> through the day.</p>`
      : '<p class="food-water">💧 Water first thing, before anything else.</p>';
    if (day.kind === 'none') return `${water}<p class="empty">Pick plan A, B or C under “You” and today’s meals show here.</p>`;
    if (day.kind !== 'plan') return `${water}<p class="food-weekend"><b>${day.weekend.icon} ${esc(day.weekend.title)}.</b> ${esc(day.weekend.text)}</p>`;
    return `${water}
      <ul class="food-slots">${day.slots.map(s => `<li><span class="food-time">${esc(s.time)}</span><span><b>${esc(s.label)}:</b> ${esc(s.text)}</span></li>`).join('')}</ul>
      ${n && n.eat && !short ? `<p class="muted small">Aim for about ${n.eat.toLocaleString('en-KE')} kcal: ${n.protein} g protein, ${n.carbs} g carbs, ${n.fat} g fat.</p>` : ''}
      ${set && set.bed_time ? `<p class="muted small">🌙 Bedtime tea around ${esc(teaTime(set.bed_time))}.</p>` : ''}`;
  }

  function teaTime(bed){
    const [h, m] = String(bed || '22:00').split(':').map(Number);
    const t = (h * 60 + m - 45 + 1440) % 1440;
    return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
  }

  function today(){
    const day = WK.foodDay(set, WK.isoDate());
    const n = WK.foodNumbers(set);
    return `<section class="panel food-today">
        <h2>${esc(day.weekday)}${day.kind === 'plan' ? ` <span class="muted small">${esc(day.plan.title)}: ${esc(day.plan.subtitle)}</span>` : ''}</h2>
        ${dayHtml(day, n, false)}
      </section>
      <section class="panel">
        <h2>Tomorrow</h2>
        ${dayHtml(WK.foodDay(set, WK.addDays(WK.isoDate(), 1)), null, true).replace(/<p class="food-water">.*?<\/p>/, '')}
      </section>`;
  }

  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  function plan(){
    const key = showPlan || (set && set.plan) || 'A';
    const p = G.plans.find(x => x.key === key);
    const sat = G.weekend[(set && set.saturday) || 'cheat'], sun = G.weekend[(set && set.sunday) || 'fast'];
    return `<div class="subtabs food-plans">${G.plans.map(x =>
        `<button type="button" data-show="${x.key}" aria-pressed="${x.key === key}">${esc(x.title)}${set && set.plan === x.key ? ' ✓' : ''}</button>`).join('')}</div>
      <section class="panel">
        <h2>${esc(p.title)} <span class="muted small">${esc(p.subtitle)}</span></h2>
        <p class="small">${esc(p.note)}</p>
        <div class="food-week">${DAYS.map((d, i) => `<div class="food-day"><h3>${d}</h3><ul class="food-slots">${p.slots.filter(s => s.days[i]).map(s =>
          `<li><span class="food-time">${esc(s.time)}</span><span><b>${esc(s.label)}:</b> ${esc(s.days[i])}</span></li>`).join('')}</ul></div>`).join('')}
          <div class="food-day"><h3>Saturday</h3><p class="small">${sat.icon} <b>${esc(sat.title)}.</b> ${esc(sat.text)}</p></div>
          <div class="food-day"><h3>Sunday</h3><p class="small">${sun.icon} <b>${esc(sun.title)}.</b> ${esc(sun.text)}</p></div>
        </div>
        ${!set || set.plan !== key ? `<button type="button" class="btn small primary" data-follow="${key}">Follow ${esc(p.title)}</button>` : ''}
      </section>`;
  }

  function rules(){
    return `<div class="food-rules">${G.rules.map((r, i) => `<section class="panel">
        <h2><span class="food-num">${i + 1}</span> ${esc(r.title)}</h2>
        <p>${esc(r.text)}</p>
        ${r.steps ? `<h3 class="small">${esc(r.stepsTitle)}</h3><ol class="small">${r.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
      </section>`).join('')}</div>`;
  }

  const onList = name => (WK.shopNames ? WK.shopNames() : []).some(x => x.toLowerCase() === name.toLowerCase());
  const shopBtn = (name, id) => onList(name) ? '<span class="muted small">on the list</span>'
    : `<button type="button" class="btn ghost small" data-shop="${esc(name)}"${id ? ` data-shop-id="${id}"` : ''} title="Add to Shopping">+</button>`;

  const kes = n => 'KES ' + Math.round(Number(n) || 0).toLocaleString('en-KE');
  const priceText = i => i.price != null ? kes(i.price) + (i.unit ? ' / ' + i.unit : '') : '';

  function foods(){
    if (itemsMissing) return `<p class="muted small">To keep your own list with prices, run <code>sql/21-food-items.sql</code> in Supabase.</p>
      <div class="home-due">${G.groups.map(g => `<section class="panel home-box">
        <h2>${g.icon} ${esc(g.title)}</h2>
        <ul class="home-list">${g.items.map(i => `<li class="home-row"><span class="home-main-text">${esc(i)}</span>${shopBtn(i)}</li>`).join('')}</ul>
      </section>`).join('')}</div>`;
    const cats = [...new Set(items.map(i => i.category))];
    const priced = items.filter(i => i.price != null).length;
    const editRow = i => `<li class="home-row food-edit" data-edit-row="${esc(i.id || 'new:' + i.category)}">
        <input name="name" value="${esc(i.name || '')}" placeholder="Food" maxlength="80" aria-label="Food">
        <input name="price" type="number" step="any" min="0" value="${i.price ?? ''}" placeholder="KES" aria-label="Price, KES">
        <input name="unit" value="${esc(i.unit || '')}" placeholder="per kg, bunch…" maxlength="30" aria-label="Unit">
        <button type="button" class="btn small primary" data-save>Save</button>
        <button type="button" class="btn ghost small" data-cancel>Cancel</button>
        ${i.id ? '<button type="button" class="btn danger small" data-del>Remove</button>' : ''}
      </li>`;
    return `<p class="muted small">${items.length} foods · ${priced} priced. Tap a food to set its price.</p>
      <div class="home-due">${cats.map(c => `<section class="panel home-box">
        <h2>${esc(c)}</h2>
        <ul class="home-list">${items.filter(i => i.category === c).map(i => editing === i.id ? editRow(i) : `<li class="home-row">
            <button type="button" class="link home-main-text food-item" data-item="${i.id}">${esc(i.name)}</button>
            <span class="muted small food-price">${priceText(i) || 'add price'}</span>
            ${shopBtn(i.name, i.id)}
          </li>`).join('')}
          ${editing === 'new:' + c ? editRow({ category: c }) : ''}
        </ul>
        ${editing === 'new:' + c ? '' : `<button type="button" class="btn ghost small" data-new="${esc(c)}">+ Add a food</button>`}
      </section>`).join('')}</div>`;
  }

  function tea(){
    const t = G.tea;
    return `<div class="home-due">
      <section class="panel home-box">
        <h2>☕ ${esc(t.title)}</h2>
        <ul class="home-list">${t.ingredients.map(i => `<li class="home-row"><span class="home-main-text">${esc(i.text)}</span>${i.shop ? shopBtn(i.shop) : ''}</li>`).join('')}</ul>
        <ol class="small">${t.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
        <p class="small">🕒 ${esc(t.when)}</p>
      </section>
      <section class="panel home-box">
        <h2>Why it helps</h2>
        <ul class="small">${t.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
        <h2>⚠️ Take care</h2>
        <dl class="food-dl">${t.cautions.map(c => `<dt>${esc(c.title)}</dt><dd>${esc(c.text)}</dd>`).join('')}</dl>
        <h2>Try</h2>
        <ul class="small">${t.variations.map(v => `<li>${esc(v)}</li>`).join('')}</ul>
      </section>
      <section class="panel home-box">
        <h2>🛡️ Foods that protect</h2>
        <dl class="food-dl">${G.protect.map(p => `<dt>${esc(p.name)}</dt><dd>${esc(p.examples)}</dd>`).join('')}</dl>
      </section>
    </div>`;
  }

  function numbers(){
    const n = WK.foodNumbers(set), N = G.numbers;
    const mine = !n ? '<p class="empty">Add your weight, height and birth year under “You” to see your numbers.</p>'
      : !n.eat ? `<p>💧 Water: about <b>${n.water} L</b> a day.</p><p class="empty">Add your height and birth year under “You” for calories.</p>`
      : `<div class="bud-sum">
          <div><span class="muted small">You burn about</span><b>${n.burn.toLocaleString('en-KE')} kcal</b></div>
          <div><span class="muted small">Eat${n.plan ? ' (' + esc(n.plan.title) + ')' : ''}</span><b>${n.eat.toLocaleString('en-KE')} kcal</b></div>
          <div><span class="muted small">Water</span><b>${n.water} L</b></div>
        </div>
        <ul class="food-macros">
          <li><b>${n.protein} g</b><span>protein · ${n.protein * 4} kcal</span></li>
          <li><b>${n.carbs} g</b><span>carbs · ${n.carbs * 4} kcal</span></li>
          <li><b>${n.fat} g</b><span>fat · ${n.fat * 9} kcal</span></li>
        </ul>
        <p class="muted small">Worked out with the Mifflin-St Jeor formula and your activity. It’s a starting point: watch your weekly weight and adjust.</p>`;
    return `<section class="panel"><h2>Your numbers</h2>${mine}</section>
      <div class="home-due">
        <section class="panel home-box"><h2>The basics</h2><ul class="small">${N.basics.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
          <h2>Tips</h2><ul class="small">${N.tips.map(b => `<li>${esc(b)}</li>`).join('')}</ul></section>
        <section class="panel home-box"><h2>A week of two big meals</h2>
          <ol class="food-sample">${N.days.map(d => `<li><b>Meal 1:</b> ${esc(d.meal1)}<br><b>Meal 2:</b> ${esc(d.meal2)}</li>`).join('')}</ol></section>
      </div>`;
  }

  function you(){
    const s = set || {};
    const opt = (name, list, v) => `<select name="${name}">${list.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const wk = [['cheat', 'Cheat day'], ['fast', 'Fast day']];
    return `<form class="panel food-form" id="food-form">
        <h2>Your plan</h2>
        <label>Plan ${opt('plan', [['', 'Not chosen yet'], ...G.plans.map(p => [p.key, p.title + ': ' + p.subtitle])], s.plan || '')}</label>
        <div class="food-pair">
          <label>Saturday ${opt('saturday', wk, s.saturday || 'cheat')}</label>
          <label>Sunday ${opt('sunday', wk, s.sunday || 'fast')}</label>
        </div>
        <label>Bed time <input type="time" name="bed_time" value="${esc(s.bed_time || '22:00')}"></label>
        <h2>Your body</h2>
        <p class="muted small">For your water and calories. Only you can see these.</p>
        <div class="food-pair">
          <label>Weight (kg) <input type="number" name="weight_kg" step="0.1" min="30" max="300" value="${s.weight_kg ?? ''}"></label>
          <label>Height (cm) <input type="number" name="height_cm" step="1" min="100" max="250" value="${s.height_cm ?? ''}"></label>
        </div>
        <div class="food-pair">
          <label>Birth year <input type="number" name="birth_year" step="1" min="1920" max="${new Date().getFullYear()}" value="${s.birth_year ?? ''}"></label>
          <label>Sex ${opt('sex', [['', '—'], ['male', 'Male'], ['female', 'Female']], s.sex || '')}</label>
        </div>
        <label>Activity ${opt('activity', G.numbers.activity.map(a => [a.key, a.label]), s.activity || 'moderate')}</label>
        <button type="submit" class="btn primary">Save</button>
      </form>`;
  }

  function focusEdit(name = 'price'){
    const x = document.querySelector(`[data-edit-row] [name=${name}]`);
    if (x) x.focus();
  }

  async function save(patch){
    const row = Object.assign({}, set || {}, patch, { updated_at: new Date().toISOString() });
    delete row.owner_id;
    const { data, error } = await WK.db.from('food_settings').upsert([row], { onConflict: 'owner_id' }).select().single();
    if (error){ WK.toast('Not saved: ' + error.message); return false; }
    set = data;
    return true;
  }

  async function addShop(name, id){
    const it = id && items.find(i => i.id === id);
    const row = { name, sort: 1000 };
    if (it && it.price != null){ row.price = it.price; if (it.unit) row.qty = '1 ' + it.unit; }
    const { error } = await WK.db.from('shopping_items').insert([row]);
    if (error){ WK.toast('Not added: ' + error.message); return; }
    WK.toast(name + ' is on the Shopping list.');
    if (WK.shopReload) await WK.shopReload();
    render();
  }

  function bind(el){
    el.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { showPlan = b.dataset.show; render(); });
    el.querySelectorAll('[data-follow]').forEach(b => b.onclick = async () => {
      if (await save({ plan: b.dataset.follow })){ WK.toast('You’re on ' + b.dataset.follow + '. Today shows it now.'); part = 'today'; render(); }
    });
    el.querySelectorAll('[data-shop]').forEach(b => b.onclick = () => { b.disabled = true; addShop(b.dataset.shop, b.dataset.shopId); });
    el.querySelectorAll('[data-item]').forEach(b => b.onclick = () => { editing = b.dataset.item; render(); focusEdit(); });
    el.querySelectorAll('[data-new]').forEach(b => b.onclick = () => { editing = 'new:' + b.dataset.new; render(); focusEdit('name'); });
    const row = el.querySelector('[data-edit-row]');
    if (row){
      const val = n => row.querySelector(`[name=${n}]`).value.trim();
      const done = () => { editing = ''; render(); };
      row.querySelector('[data-cancel]').onclick = done;
      row.querySelectorAll('input').forEach(x => x.onkeydown = e => { if (e.key === 'Enter') row.querySelector('[data-save]').click(); if (e.key === 'Escape') done(); });
      row.querySelector('[data-save]').onclick = async () => {
        const key = row.dataset.editRow, name = val('name');
        if (!name){ WK.toast('Give the food a name.'); return; }
        const patch = { name, price: val('price') === '' ? null : Number(val('price')), unit: val('unit'), updated_at: new Date().toISOString() };
        let r;
        if (key.startsWith('new:')){
          const category = key.slice(4);
          const sort = Math.max(0, ...items.filter(i => i.category === category).map(i => i.sort || 0)) + 1;
          r = await WK.db.from('food_items').insert([{ ...patch, category, sort }]).select().single();
          if (!r.error) items.push(r.data);
        } else {
          r = await WK.db.from('food_items').update(patch).eq('id', key).select().single();
          if (!r.error) items = items.map(i => i.id === key ? r.data : i);
        }
        if (r.error){ WK.toast('Not saved: ' + (r.error.code === '23505' ? 'that food is already in this list.' : r.error.message)); return; }
        done();
      };
      const del = row.querySelector('[data-del]');
      if (del) del.onclick = async () => {
        if (del.dataset.sure !== '1'){ del.dataset.sure = '1'; del.textContent = 'Remove for good?'; return; }
        const { error } = await WK.db.from('food_items').delete().eq('id', row.dataset.editRow);
        if (error){ WK.toast('Not removed: ' + error.message); return; }
        items = items.filter(i => i.id !== row.dataset.editRow);
        done();
      };
    }
    const f = $('food-form');
    if (f) f.onsubmit = async e => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f));
      const num = x => x === '' || x == null ? null : Number(x);
      const ok = await save({ plan: v.plan || null, saturday: v.saturday, sunday: v.sunday, bed_time: v.bed_time || '22:00',
        weight_kg: num(v.weight_kg), height_cm: num(v.height_cm), birth_year: num(v.birth_year), sex: v.sex || null, activity: v.activity });
      if (ok){ WK.toast('Saved.'); part = set.plan ? 'today' : 'you'; render(); }
    };
  }
})();
