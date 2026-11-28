/* Shopping list: a running list on a notebook page, like the Wishlist.
   Each line is the thing, how many, and roughly what it costs. Tick it in
   the shop and it drops to "In the basket"; untick it next time to put it
   back on the list, or clear the basket when the shop's done.
   Shared with the app (sql/15-shopping.sql). */
(function(){
  const { $, esc } = WK;

  let items = [];
  let missing = false;        // the table isn't there yet (sql/15-shopping.sql)
  const saveTimers = {};

  WK.section({ name: 'shopping', label: 'Shopping', load, render, reset(){ items = []; missing = false; } });

  // Read by Home: what's on the list, and a way to show lines Home just added.
  WK.shopNames = () => items.filter(i => !i.got).map(i => i.name || '');
  WK.shopReload = async () => { try { await load(); render(); } catch (e) {} };

  async function load(){
    const { data, error } = await WK.db.from('shopping_items').select('*').order('sort').order('created_at');
    if (error){ missing = error.code === 'PGRST205' || error.code === '42P01'; if (missing) return; throw error; }
    missing = false;
    items = data || [];
  }

  const kes = n => 'KES ' + Math.round(Number(n) || 0).toLocaleString('en-KE');
  const sum = l => l.reduce((t, i) => t + (Number(i.price) || 0), 0);

  function render(){
    const el = $('section-shopping');
    if (missing){
      el.innerHTML = '<div class="section-head"><h1>Shopping</h1></div><p class="empty">Run <code>sql/15-shopping.sql</code> in Supabase to start your shopping list.</p>';
      return;
    }
    const want = items.filter(i => !i.got);
    const got = items.filter(i => i.got).sort((a, b) => String(b.got_on || '').localeCompare(String(a.got_on || '')));
    const unpriced = want.filter(i => i.price == null).length;
    el.innerHTML = `
      <div class="section-head">
        <h1>Shopping</h1>
        <div class="toolbar"><button type="button" class="btn primary" id="shop-add">+ Item</button></div>
      </div>
      <div class="bud-sum">
        <div><span class="muted small">To buy</span><b>${want.length}</b></div>
        <div><span class="muted small">About</span><b>${kes(sum(want))}</b>${unpriced && want.length ? `<span class="muted small">${unpriced} not priced yet</span>` : ''}</div>
        <div><span class="muted small">In the basket</span><b>${got.length}</b></div>
      </div>

      <div class="notebook">
        <section class="nb-box wish-box">
          <h2>To buy</h2>
          ${want.length ? `<ul class="nb-lines">${want.map(line).join('')}</ul>`
            : `<p class="nb-empty">${got.length ? "Everything's in the basket. Untick a line below to buy it again." : 'Nothing to buy yet. Keep the list going and the shop is quick.'}</p>`}
          <div class="nb-foot">
            <button type="button" class="btn ghost small" data-add>+ Add</button>
            <span class="muted small">${want.length ? kes(sum(want)) : ''}</span>
          </div>
        </section>
        ${got.length ? `
        <section class="nb-box wish-box wish-got">
          <h2>In the basket <span class="muted small">${got.length}</span>
            <button type="button" class="btn ghost small shop-clear" id="shop-clear">Clear</button></h2>
          <ul class="nb-lines">${got.map(line).join('')}</ul>
        </section>` : ''}
      </div>
      <p class="muted small bud-key">Tick a line when it's in the basket; untick it to put it back on the list. Enter starts the next line.</p>`;

    $('shop-add').onclick = add;
    el.querySelector('[data-add]').onclick = add;
    const clear = $('shop-clear');
    if (clear) clear.onclick = clearBasket;
    bind(el);
  }

  function line(i){
    return `
      <li data-item="${i.id}" class="${i.got ? 'paid' : ''}">
        <div class="wish-row">
          <input type="checkbox" ${i.got ? 'checked' : ''} aria-label="In the basket">
          <input class="nb-name" value="${esc(i.name)}" placeholder="Something to buy" aria-label="Item">
          <input class="shop-qty" value="${esc(i.qty || '')}" placeholder="how many" maxlength="30" aria-label="How many">
          <span class="nb-dash">—</span>
          <input class="nb-amt" inputmode="numeric" value="${i.price == null ? '' : esc(i.price)}" placeholder="…" aria-label="Price in KES">
          <button type="button" class="nb-x" aria-label="Remove">✕</button>
        </div>
      </li>`;
  }

  function bind(el){
    el.querySelectorAll('[data-item]').forEach(li => {
      const it = items.find(x => x.id === li.dataset.item);
      li.querySelector('input[type=checkbox]').onchange = e => {
        it.got = e.target.checked;
        it.got_on = it.got ? WK.isoDate() : null;
        save(it, true);
      };
      const name = li.querySelector('.nb-name');
      name.oninput = () => { it.name = name.value; save(it); };
      name.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); add(); } };
      const qty = li.querySelector('.shop-qty');
      qty.oninput = () => { it.qty = qty.value; save(it); };
      qty.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); add(); } };
      const amt = li.querySelector('.nb-amt');
      // Digits only (a text box: number boxes clip the last handwritten digit).
      amt.oninput = () => {
        const digits = amt.value.replace(/\D/g, '');
        if (digits !== amt.value) amt.value = digits;
        it.price = digits === '' ? null : Number(digits);
        save(it);
      };
      amt.onchange = () => render();
      li.querySelector('.nb-x').onclick = () => remove(it);
    });
  }

  // Typing saves after a pause; ticks save and redraw at once.
  function save(it, now){
    clearTimeout(saveTimers[it.id]);
    const run = async () => {
      const { error } = await WK.db.from('shopping_items')
        .update({ name: it.name, qty: it.qty || '', price: it.price, note: it.note || '', got: it.got, got_on: it.got_on, updated_at: new Date().toISOString() }).eq('id', it.id);
      if (error) WK.toast('Not saved: ' + error.message);
    };
    if (now){ run(); render(); } else saveTimers[it.id] = setTimeout(run, 600);
  }

  async function add(){
    const sort = items.reduce((m, i) => Math.max(m, i.sort || 0), 0) + 1;
    const { data, error } = await WK.db.from('shopping_items').insert([{ name: '', sort }]).select().single();
    if (error){ WK.toast('Not added: ' + error.message); return; }
    items.push(data);
    render();
    const inp = $('section-shopping').querySelector(`[data-item="${data.id}"] .nb-name`);
    if (inp) inp.focus();
  }

  async function remove(it){
    const { error } = await WK.db.from('shopping_items').delete().eq('id', it.id);
    if (error){ WK.toast('Not removed: ' + error.message); return; }
    items = items.filter(x => x !== it);
    render();
  }

  async function clearBasket(){
    const got = items.filter(i => i.got);
    if (!got.length || !confirm(`Delete the ${got.length} ticked line${got.length === 1 ? '' : 's'}? To keep them for next time, leave them and untick them when you need them.`)) return;
    const { error } = await WK.db.from('shopping_items').delete().in('id', got.map(i => i.id));
    if (error){ WK.toast('Not cleared: ' + error.message); return; }
    items = items.filter(i => !i.got);
    render();
  }
})();
