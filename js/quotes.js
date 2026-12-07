/* Quotes you keep (sql/19-quotes.sql), shared with the app: words, a picture
   of them, or both. The Journal shows one each day (WK.quotes.card('day')),
   Today shows the newest (WK.quotes.card('latest')). The list and the editor
   are dialogs; pictures go, made smaller, into the private quotes bucket. */
(function(){
  'use strict';
  const { $, esc } = WK;
  const BUCKET = 'quotes';

  let quotes = [];          // newest first
  let missing = false;      // sql/19 not run yet
  const urls = {};          // image_path -> signed link

  async function load(){
    const { data, error } = await WK.db.from('quotes').select('*').order('created_at', { ascending: false });
    if (error){ missing = error.code === 'PGRST205' || error.code === '42P01'; if (missing){ quotes = []; return; } throw error; }
    missing = false;
    quotes = data || [];
    await sign();
  }

  async function sign(){
    const paths = quotes.map(q => q.image_path).filter(p => p && !urls[p]);
    if (!paths.length) return;
    const { data } = await WK.db.storage.from(BUCKET).createSignedUrls(paths, 86400);
    (data || []).forEach(r => { if (r.signedUrl) urls[r.path] = r.signedUrl; });
  }

  const latest = () => quotes[0] || null;
  // One quote all day, going round them all (the same pick as the app).
  function ofDay(){
    if (!quotes.length) return null;
    const list = quotes.slice().sort((a, b) => a.created_at < b.created_at ? -1 : 1);
    const day = Math.floor(Date.UTC(...WK.isoDate().split('-').map((x, i) => i === 1 ? x - 1 : +x)) / 86400000);
    return list[((day % list.length) + list.length) % list.length];
  }

  const credit = q => [q.by_whom, q.source].map(s => (s || '').trim()).filter(Boolean).join(', ');

  function body(q){
    return `<div class="quote-body" data-quote="${esc(q.id)}" role="button" tabindex="0" title="Change this quote">
      ${q.image_path && urls[q.image_path] ? `<img src="${esc(urls[q.image_path])}" alt="${esc(q.text || 'Quote picture')}" loading="lazy">` : ''}
      ${q.text ? `<p class="quote-text">“${esc(q.text.trim())}”</p>` : ''}
      ${credit(q) ? `<p class="quote-credit">— ${esc(credit(q))}</p>` : ''}
    </div>`;
  }

  /** The card: 'day' for the Journal, 'latest' for Today. */
  function card(kind){
    const q = kind === 'day' ? ofDay() : latest();
    const label = kind === 'day' ? 'Quote of the day' : 'Latest quote';
    return `<div class="prompt-card quote-card">
      <div class="quote-head"><span class="prompt-label">${label}</span>
        <span>${quotes.length ? `<button type="button" class="link" data-quotes-all>All ${quotes.length}</button>` : ''}</span></div>
      ${missing ? '<p class="muted">Run <code>sql/19-quotes.sql</code> in Supabase to start keeping quotes.</p>'
        : q ? body(q) : '<p class="muted">Keep the words that move you, typed out or as a picture. One shows in the Journal each day, and the newest sits on Today.</p>'}
      <div class="quote-actions">
        ${q && kind === 'day' ? '<button type="button" class="btn small" data-quote-write>Write about it</button>' : ''}
        ${missing ? '' : `<button type="button" class="btn small${q ? '' : ' primary'}" data-quote-add>+ Add a quote</button>`}
      </div>
    </div>`;
  }

  /** Wires a card (or the list) drawn into el. */
  function bind(el){
    el.querySelectorAll('[data-quote]').forEach(b => {
      const q = quotes.find(x => x.id === b.dataset.quote);
      b.onclick = () => openEditor(q);
      b.onkeydown = e => { if (e.key === 'Enter') openEditor(q); };
    });
    el.querySelectorAll('[data-quote-add]').forEach(b => { b.onclick = () => openEditor(null); });
    el.querySelectorAll('[data-quotes-all]').forEach(b => { b.onclick = openList; });
    el.querySelectorAll('[data-quote-write]').forEach(b => {
      b.onclick = () => {
        const q = ofDay(); if (!q) return;
        WK.openEntry(null, { kind: 'journal',
          title: (q.text || '').trim().slice(0, 80) || ('On a quote' + (q.by_whom ? ' by ' + q.by_whom : '')),
          body: q.text ? '“' + q.text.trim() + '”' + (credit(q) ? ' — ' + credit(q) : '') + '\n\n' : '' });
      };
    });
  }

  /* ------------------------------ the list ------------------------------ */
  function openList(){
    const dlg = $('quotes-dialog');
    const draw = () => {
      $('quotes-list').innerHTML = quotes.length ? quotes.map(q => `<div class="panel">${body(q)}</div>`).join('') : '<p class="empty">No quotes yet.</p>';
      bind($('quotes-list'));
    };
    draw();
    dlg.redraw = draw;
    if (!dlg.open) dlg.showModal();
  }

  /* ----------------------------- the editor ----------------------------- */
  let editing = null, file = null, clearImage = false;

  function preview(){
    const el = $('quote-preview');
    const src = file ? URL.createObjectURL(file) : (!clearImage && editing && editing.image_path ? urls[editing.image_path] : '');
    el.innerHTML = src ? `<img src="${esc(src)}" alt="The quote's picture">` : '<p class="muted">None. A screenshot or a photo of a page works well.</p>';
    $('quote-image-clear').hidden = !src;
  }

  function openEditor(q){
    const f = $('quote-form');
    editing = q || null; file = null; clearImage = false;
    $('quote-dialog-title').textContent = q ? 'Edit quote' : 'New quote';
    f.text.value = q ? q.text : '';
    f.by_whom.value = q ? q.by_whom : '';
    f.source.value = q ? q.source : '';
    f.note.value = q ? q.note : '';
    $('quote-delete').hidden = !q;
    $('quote-error').textContent = '';
    preview();
    $('quote-dialog').showModal();
    f.text.focus();
  }

  function redrawAll(){
    WK.refresh();
    const l = $('quotes-dialog'); if (l.open && l.redraw) l.redraw();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const dlg = $('quote-dialog'), f = $('quote-form');
    $('quotes-close').onclick = () => $('quotes-dialog').close();
    // Quotes and Hunt point at each other: one place keeps them, one finds more.
    $('quotes-hunt').onclick = () => { $('quotes-dialog').close(); WK.show('hunt'); };
    $('quotes-new').onclick = () => openEditor(null);
    $('quote-cancel').onclick = () => dlg.close();
    $('quote-file').onchange = e => { file = e.target.files[0] || null; e.target.value = ''; if (file) clearImage = false; preview(); };
    $('quote-image-clear').onclick = () => { file = null; clearImage = true; preview(); };

    f.onsubmit = async ev => {
      ev.preventDefault();
      const hasImage = file || (!clearImage && editing && editing.image_path);
      if (!f.text.value.trim() && !hasImage){ $('quote-error').textContent = 'Add the words, a picture, or both.'; return; }
      const btn = $('quote-save'); btn.disabled = true; btn.textContent = 'Saving…';
      $('quote-error').textContent = '';
      let uploaded = '';
      try {
        const fields = { text: f.text.value.trim(), by_whom: f.by_whom.value.trim(), source: f.source.value.trim(), note: f.note.value.trim(), updated_at: new Date().toISOString() };
        const old = editing ? editing.image_path : '';
        if (file){
          const blob = WK.pics ? await WK.pics.shrink(file) : file;
          uploaded = WK.user.id + '/' + crypto.randomUUID() + '.jpg';
          const up = await WK.db.storage.from(BUCKET).upload(uploaded, blob, { contentType: 'image/jpeg' });
          if (up.error) throw up.error;
          fields.image_path = uploaded;
        } else if (clearImage) fields.image_path = '';
        const q = editing ? WK.db.from('quotes').update(fields).eq('id', editing.id) : WK.db.from('quotes').insert([fields]);
        const { data, error } = await q.select().single();
        if (error) throw error;
        if (old && 'image_path' in fields && fields.image_path !== old) WK.db.storage.from(BUCKET).remove([old]);
        quotes = [data].concat(quotes.filter(x => x.id !== data.id)).sort((a, b) => a.created_at < b.created_at ? 1 : -1);
        await sign();
        dlg.close();
        redrawAll();
        WK.toast(editing ? 'Saved.' : 'Quote saved. It’s on Today.');
      } catch (err){
        if (uploaded) WK.db.storage.from(BUCKET).remove([uploaded]);
        $('quote-error').textContent = 'Not saved: ' + err.message;
      } finally { btn.disabled = false; btn.textContent = 'Save'; }
    };

    $('quote-delete').onclick = async () => {
      if (!editing || !confirm('Delete this quote? It’s removed from the app too.')) return;
      const { error } = await WK.db.from('quotes').delete().eq('id', editing.id);
      if (error){ $('quote-error').textContent = 'Not deleted: ' + error.message; return; }
      if (editing.image_path) WK.db.storage.from(BUCKET).remove([editing.image_path]);
      quotes = quotes.filter(x => x.id !== editing.id);
      dlg.close();
      redrawAll();
      WK.toast('Deleted.');
    };
  });

  WK.quotes = { load, card, bind, openList, all: () => quotes, reset(){ quotes = []; missing = false; } };
})();
