/* Pictures on anything you write (sql/18-attachments.sql), shared with the app.
   WK.pics.mount(el, kind, ref) draws the thumbnails and an "Add pictures" button;
   files go, made smaller (1600 px JPEG), into the private attachments bucket under <user id>/<kind>/<ref>/. */
(function(){
  'use strict';
  const { esc } = WK;
  const BUCKET = 'attachments';

  // A picture made at most 1600 px on its long side, as JPEG.
  function shrink(file){
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const big = Math.max(img.width, img.height), k = big > 1600 ? 1600 / big : 1;
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        c.toBlob(b => resolve(b || file), 'image/jpeg', 0.85);
      };
      img.onerror = () => resolve(file);
      img.src = URL.createObjectURL(file);
    });
  }

  async function list(kind, ref){
    const { data, error } = await WK.db.from('attachments').select('id,path').eq('kind', kind).eq('ref', ref).order('created_at');
    if (error) throw error;
    if (!data.length) return [];
    const { data: urls } = await WK.db.storage.from(BUCKET).createSignedUrls(data.map(a => a.path), 3600);
    const byPath = {};
    (urls || []).forEach(u => { if (u.signedUrl) byPath[u.path] = u.signedUrl; });
    return data.map(a => Object.assign(a, { url: byPath[a.path] || '' }));
  }

  async function add(kind, ref, file){
    const blob = await shrink(file);
    const path = WK.user.id + '/' + kind + '/' + ref + '/' + crypto.randomUUID() + '.jpg';
    const up = await WK.db.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
    if (up.error) throw up.error;
    const { error } = await WK.db.from('attachments').insert([{ kind, ref, path }]);
    if (error){ WK.db.storage.from(BUCKET).remove([path]); throw error; }
  }

  async function remove(a){
    const { error } = await WK.db.from('attachments').delete().eq('id', a.id);
    if (error) throw error;
    WK.db.storage.from(BUCKET).remove([a.path]);
  }

  /** Removes every picture on something deleted or never saved. */
  async function dropAll(kind, ref){
    const { data } = await WK.db.from('attachments').select('path').eq('kind', kind).eq('ref', ref);
    if (!data || !data.length) return;
    await WK.db.from('attachments').delete().eq('kind', kind).eq('ref', ref);
    WK.db.storage.from(BUCKET).remove(data.map(a => a.path));
  }

  function mount(el, kind, ref){
    let items = [], busy = 0, note = '';
    el.classList.add('pics');
    const draw = () => {
      el.innerHTML = `<div class="pics-head"><span class="field-label">Pictures</span>
          <label class="btn small">📷 Add pictures<input type="file" accept="image/*" multiple hidden></label></div>
        <div class="pics-row">${items.map((a, i) => `<span class="pic">
            <a href="${esc(a.url)}" target="_blank" rel="noopener"><img src="${esc(a.url)}" alt="Picture ${i + 1}" loading="lazy"></a>
            <button type="button" class="pic-x" data-i="${i}" title="Remove this picture" aria-label="Remove picture ${i + 1}">✕</button></span>`).join('')}
          ${'<span class="pic loading"></span>'.repeat(busy)}</div>
        ${note ? `<p class="muted">${esc(note)}</p>` : (!items.length && !busy ? '<p class="muted">None yet.</p>' : '')}`;
      el.querySelector('input[type=file]').onchange = async ev => {
        const files = [...ev.target.files]; ev.target.value = '';
        busy += files.length; draw();
        for (const f of files){
          try { await add(kind, ref, f); } catch (err){ WK.toast('Picture not added: ' + err.message); }
          busy--;
        }
        await reload();
      };
      el.querySelectorAll('.pic-x').forEach(b => {
        b.onclick = async () => {
          if (!confirm('Remove this picture?')) return;
          try { await remove(items[Number(b.dataset.i)]); await reload(); } catch (err){ WK.toast('Not removed: ' + err.message); }
        };
      });
    };
    async function reload(){
      try { items = await list(kind, ref); note = ''; }
      catch (err){ note = /attachments/.test(err.message || '') || err.code === 'PGRST205' ? 'Pictures need a one-time update: run sql/18-attachments.sql in Supabase.' : 'Pictures didn\'t load: ' + err.message; }
      draw();
    }
    draw(); reload();
  }

  WK.pics = { mount, dropAll, shrink };
})();
