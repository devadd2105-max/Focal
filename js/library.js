// The Library: photographs the person chose to save, with their report and notes, kept in this browser's own
// database (IndexedDB). Nothing is saved unless they press "Save to library", and nothing is ever uploaded.
const DB = 'focal-library', STORE = 'photos';
let opening;
const db = () => (opening ||= new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
  r.onsuccess = () => res(r.result); r.onerror = () => { opening = null; rej(r.error); };
}));
async function run(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode), req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req?.result); t.onerror = t.onabort = () => rej(t.error);
  });
}
export const save = (record) => run('readwrite', (s) => s.put(record));
export const get = (id) => run('readonly', (s) => s.get(id));
export const remove = (id) => run('readwrite', (s) => s.delete(id));
export const all = async () => (await run('readonly', (s) => s.getAll())).sort((a, b) => b.savedAt - a.savedAt);

/** Does a saved photo match the words typed in the search box? */
export function matches(r, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  const hay = [r.name, r.note, r.kind, r.camera, ...(r.goalLabels || []), ...(r.fix || []).map((f) => f.title), new Date(r.savedAt).toDateString()].join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

const day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function initLibrary({ root, recent, esc, toast, onOpen, onCompare }) {
  let query = ''; const picked = new Set();

  async function renderRecent() {
    let rows = []; try { rows = await all(); } catch { /* storage blocked */ }
    recent.innerHTML = rows.length ? rows.slice(0, 4).map((r) => `<button type="button" data-lib-open="${r.id}"><img src="${r.thumb}" alt=""><span><b>${esc(r.name)}</b><small>${esc(r.kind || 'photo')} · ${r.score}/100 · ${day(r.savedAt)}</small></span></button>`).join('')
      : '<p class="empty-note">Nothing saved yet. After an analysis, press “Save to library” to keep a photo and its feedback on this device.</p>';
  }

  const cardHtml = (r) => `<article class="libcard" data-id="${r.id}"><img src="${r.thumb}" alt="${esc(r.name)}"><div class="body">
    <b>${esc(r.name)}</b><p class="meta">${day(r.savedAt)} · ${r.score}/100 · ${esc(r.kind || 'photo')}${r.camera ? ` · ${esc(r.camera)}` : ''}</p>
    <details><summary>Feedback</summary>${r.goalLabels?.length ? `<p>Judged as ${esc(r.goalLabels.join(', '))}.</p>` : ''}<ul>${Object.entries(r.scores).map(([k, v]) => `<li>${esc(k)}: ${v}</li>`).join('')}</ul>
      <p><b>To improve</b></p><ul>${r.fix.length ? r.fix.map((f) => `<li>${esc(f.title)}${f.fix ? `: ${esc(f.fix)}` : ''}</li>`).join('') : '<li>Nothing big stood out.</li>'}</ul>
      <p><b>Working well</b></p><ul>${r.good.length ? r.good.map((g) => `<li>${esc(g)}</li>`).join('') : '<li>Nothing stood out.</li>'}</ul></details>
    <textarea data-note aria-label="Your notes on ${esc(r.name)}" placeholder="Your notes: what you tried, what you would change">${esc(r.note || '')}</textarea>
    <div class="row"><button type="button" class="btn small" data-lib-open="${r.id}">Reopen</button><button type="button" class="btn ghost small" data-lib-del="${r.id}">Delete</button><label class="pick"><input type="checkbox" data-pick="${r.id}" ${picked.has(r.id) ? 'checked' : ''}> Compare</label></div></div></article>`;

  async function list() {
    let rows = []; try { rows = await all(); } catch { root.querySelector('.lib-grid').innerHTML = '<p>This browser is blocking saved data, so the Library cannot be used here.</p>'; return; }
    const shown = rows.filter((r) => matches(r, query));
    root.querySelector('.lib-grid').innerHTML = shown.length ? shown.map(cardHtml).join('') : `<p class="empty-note">${rows.length ? 'No saved photo matches that search.' : 'Your Library is empty. Analyse a photo, then press “Save to library”.'}</p>`;
  }
  async function show() {
    root.innerHTML = `<h2>Library</h2><p class="empty-note">Saved on this device only, without the original file’s location data. Clearing this browser’s site data removes it.</p>
      <div class="lib-tools"><input type="search" aria-label="Search your Library" placeholder="Search by name, note, genre or problem" value="${esc(query)}"><button type="button" class="btn ghost" id="lib-compare" disabled>Compare two</button></div><div class="lib-grid"></div>`;
    picked.clear(); await list();
  }

  root.addEventListener('input', async (e) => {
    if (e.target.type === 'search') { query = e.target.value; list(); }
    if (e.target.matches('[data-note]')) { const r = await get(+e.target.closest('.libcard').dataset.id); if (r) await save({ ...r, note: e.target.value }); }
  });
  root.addEventListener('change', (e) => {
    const p = e.target.closest('[data-pick]'); if (!p) return;
    p.checked ? picked.add(+p.dataset.pick) : picked.delete(+p.dataset.pick);
    root.querySelector('#lib-compare').disabled = picked.size !== 2;
  });
  document.addEventListener('click', async (e) => {
    const o = e.target.closest('[data-lib-open]'), d = e.target.closest('[data-lib-del]');
    if (o) { const r = await get(+o.dataset.libOpen); if (r) onOpen(r); }
    if (d && confirm('Delete this photo and its feedback from the Library?')) { await remove(+d.dataset.libDel); picked.delete(+d.dataset.libDel); await list(); renderRecent(); toast('Deleted from this device.'); }
    if (e.target.id === 'lib-compare' && picked.size === 2) onCompare(await Promise.all([...picked].map(get)));
  });

  return { show, renderRecent };
}
