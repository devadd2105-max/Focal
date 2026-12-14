// Works on several photos at once: ranks a whole shoot (up to 100), lets you override the verdicts, compares bursts and
// pairs, exports the result and writes the keepers to a ZIP. Loaded only when needed. Everything runs in the browser, and
// only small thumbnails are kept in memory, not the photos.
import { analyze } from './analyze.js';
import { evaluate, GROUP_LABEL } from './checks.js';
import { dHash, rankSeries, compareShots } from './extras.js';
import { look } from './vision.js';
import { RATIOS, cropForRatio, straightenSize } from './crops.js';
import { zipBytes } from './zip.js';
import { sidecarXmp } from './forensics.js';

const MAX_SET = 100;

export function initMulti(D) {
  const root = document.getElementById('multi'), esc = D.esc;
  let query = '', run = 0, items = [], sel = new Set(), filter = 'all', over = new Map(), meta = { failed: [], capped: false }, R = null;

  const clone = (src) => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); c.setAttribute('aria-hidden', 'true'); return c; };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

  async function analyseOne(file, id) {
    const { bmp } = await D.openBitmap(file), c = D.canvasFrom(bmp, 1000);
    const g = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height), img = { w: c.width, h: c.height, data: g.data };
    const vision = await look(c), m = analyze(img, { vision }), ev = evaluate(m, { goals: D.currentGoals() }), extra = [];
    const flagged = (id) => ev.findings.find((f) => f.id === id && f.state === 'issue');
    if (flagged('eyesClosed')) extra.push('Eyes may be closed');
    if (flagged('eyeFocus')) extra.push('Eyes are soft');
    const out = { id, name: file.name, file, m, ev, hash: dHash(img), thumb: D.canvasFrom(c, 280), extra, rating: vision?.rating || null, words: [...new Set([...(vision?.objects || []).map((o) => o.label), ...(vision?.faces.length ? ['face', 'person'] : []), m.scene.label.toLowerCase()])] };
    bmp.close?.(); return out;
  }

  function shell(title, intro) {
    root.innerHTML = `<div class="multi-head"><button type="button" class="btn ghost small" id="multi-back">← Back to Focal</button><h2>${esc(title)}</h2><p class="srcnote">${esc(intro)}</p></div><div id="multi-body"></div>`;
    root.querySelector('#multi-back').addEventListener('click', hide);
  }
  const body = () => root.querySelector('#multi-body');

  function show(files) { run++; document.body.classList.add('multi-mode'); root.hidden = false; window.scrollTo({ top: 0 }); return files.length === 2 ? startCompare(files) : startSeries(files); }
  function hide() { run++; document.body.classList.remove('multi-mode'); root.hidden = true; }

  /* ------------------------------------------------------------ series */
  async function startSeries(files) {
    const my = run, capped = files.length > MAX_SET; files = files.slice(0, MAX_SET);
    shell('Cull a shoot', `Ranking ${files.length} photos. Each one is checked on this device and nothing is uploaded. Photos closer than a few points are a judgement call, so use the order as a first pass, then change any verdict you disagree with.`);
    const b = body(); b.innerHTML = `<div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="${files.length}" aria-valuenow="0"><span id="prog-bar"></span></div><p class="srcnote" id="prog-t">Reading photo 1 of ${files.length}…</p>${files.length > 12 ? '<button type="button" class="btn ghost small" id="prog-stop">Stop and rank what is read so far</button>' : ''}`;
    items = []; sel = new Set(); query = ''; filter = 'all'; over = new Map(); const failed = []; let stop = false;
    b.querySelector('#prog-stop')?.addEventListener('click', () => { stop = true; });
    for (let i = 0; i < files.length; i++) {
      if (my !== run || stop) break;
      b.querySelector('#prog-t').textContent = `Reading photo ${i + 1} of ${files.length}…`; await tick();
      try { items.push(await analyseOne(files[i], i)); } catch { failed.push(files[i].name); }
      const bar = b.querySelector('#prog-bar'); if (bar) { bar.style.width = `${Math.round(((i + 1) / files.length) * 100)}%`; bar.parentElement.setAttribute('aria-valuenow', i + 1); }
    }
    if (my !== run) return;
    if (items.length < 2) { b.innerHTML = '<p class="notice-inline">Focal could not read enough of those files. Try JPEG or PNG copies.</p>'; return; }
    meta = { failed, capped }; R = rankSeries(items); renderSeries();
  }

  const status = (x) => over.get(x.id) || (/Keep|Best/.test(x.verdict) ? 'keep' : x.verdict === 'Probably reject' ? 'reject' : 'dup');
  const label = (x) => (over.get(x.id) === 'keep' ? 'Keep (your pick)' : over.get(x.id) === 'reject' ? 'Reject (your pick)' : x.verdict);
  const groupOf = (x) => R.ranked.filter((y) => (y.dupOf ?? y.id) === (x.dupOf ?? x.id));

  function renderSeries(keepFocus) {
    const b = body(), by = Object.fromEntries(R.ranked.map((x) => [x.id, x])), counts = { keep: 0, dup: 0, reject: 0 }; R.ranked.forEach((x) => counts[status(x)]++);
    const kinds = { all: `All ${R.ranked.length}`, keep: `Keep ${counts.keep}`, dup: `Near-duplicates ${counts.dup}`, reject: `Reject ${counts.reject}` };
    const q = query.trim().toLowerCase(), list = R.ranked.filter((x) => (filter === 'all' || status(x) === filter) && (!q || `${x.name} ${x.words.join(' ')}`.toLowerCase().includes(q))), yours = over.size;
    b.innerHTML = `<div class="card sumline"><p><b>${R.best ? `Best frame: ${esc(R.best.name)}` : 'No clear best frame'}</b> (${R.best ? R.best.quality : ''}/100).</p><p class="srcnote">${counts.keep} to keep, ${counts.dup} near-duplicate${counts.dup === 1 ? '' : 's'}, ${counts.reject} to reject${yours ? `, ${yours} changed by you` : ''}. Focal reads sharpness, exposure, framing and colour.${items.some((i) => i.rating) ? ' It looks for blinks and soft eyes and shows a neural-network rating, but cannot judge expressions, so check faces yourself.' : ' It cannot see closed eyes or expressions here, so check faces yourself.'}${meta.capped ? ` Only the first ${MAX_SET} photos were ranked.` : ''}${meta.failed.length ? ` Could not read: ${esc(meta.failed.join(', '))}.` : ''}</p></div>
      <div class="exportbar"><button type="button" class="btn ghost small" id="x-csv">Download list (CSV)</button><button type="button" class="btn ghost small" id="x-copy">Copy keeper names</button><button type="button" class="btn ghost small" id="x-xmp" title="Star ratings and keywords for Lightroom or darktable">Download XMP sidecars</button></div>
      <label class="msearch">Find in this shoot <input type="search" id="x-find" value="${esc(query)}" placeholder="dog, car, portrait, file name"></label>
      <details class="batch"><summary>Download the keepers as a ZIP, with edits</summary><div class="batch-in"><label class="sel"><span>Shape</span><select id="b-ratio"><option value="">Keep original shape</option>${RATIOS.map((r) => `<option value="${r.r}">${esc(r.label)}</option>`).join('')}</select></label><label class="mpick"><input type="checkbox" id="b-straight" checked> Straighten tilted horizons</label><button type="button" class="btn small" id="b-go">Make ZIP of ${counts.keep} keeper${counts.keep === 1 ? '' : 's'}</button></div><p class="srcnote" id="b-note">Photos are re-read at full size here and saved as JPEG. Nothing leaves your device.</p></details>
      <div class="chips mfilter" role="group" aria-label="Show">${Object.entries(kinds).map(([k, l]) => `<button type="button" class="chip" data-f="${k}" aria-pressed="${filter === k}">${l}</button>`).join('')}</div>
      <p class="srcnote keyhint">Keys on a photo: K keep, X reject, U clear, B burst, C compare, Enter open, arrows to move.</p>
      <div class="mgrid" id="mgrid">${list.map((x) => { const st = status(x), g = groupOf(x); return `<article class="mcard s-${st} ${/Best/.test(x.verdict) ? 'best' : ''}" tabindex="0" data-id="${x.id}" aria-label="${esc(x.name)}, rank ${x.rank}, ${esc(label(x))}"><div class="mthumb" data-t="${x.id}"><span class="mrank">${x.rank}</span><span class="mscore">${x.quality}</span></div><div class="mbody"><h3 title="${esc(x.name)}">${esc(x.name)}</h3><p class="mverdict">${esc(label(x))}${x.dupOf != null && !over.has(x.id) ? ` of ${esc(by[x.dupOf].name)}` : ''}</p>${x.rating ? `<p class="srcnote">Network rating ${x.rating.mean.toFixed(1)} / 10</p>` : ''}${x.flags.length ? `<ul class="mflags">${x.flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}<div class="mact"><button type="button" class="btn ghost small" data-k="keep" aria-pressed="${st === 'keep' && over.get(x.id) === 'keep'}">Keep</button><button type="button" class="btn ghost small" data-k="reject" aria-pressed="${over.get(x.id) === 'reject'}">Reject</button></div><div class="row"><label class="mpick"><input type="checkbox" data-pick="${x.id}" ${sel.has(x.id) ? 'checked' : ''}> Compare</label>${g.length > 1 ? `<button type="button" class="btn ghost small" data-burst="${x.id}">Burst (${g.length})</button>` : ''}<button type="button" class="btn ghost small" data-open="${x.id}">Open</button></div></div></article>`; }).join('') || '<p>Nothing in this group.</p>'}</div>
      <div class="mbar" id="mbar"><span id="mbar-t"></span><button type="button" class="btn small" id="mbar-go" disabled>Compare the two selected</button></div><div id="cmp-out"></div>`;
    b.querySelectorAll('[data-t]').forEach((el) => el.prepend(clone(by[el.dataset.t].thumb)));
    wireSeries(b, by);
    b.querySelector('#x-find').addEventListener('input', (e) => { query = e.target.value; const at = e.target.selectionStart; renderSeries(); const f = body().querySelector('#x-find'); f.focus(); try { f.setSelectionRange(at, at); } catch { /* search fields may not allow it */ } });
    b.querySelector('#x-xmp').addEventListener('click', () => {
      // Named after the photo so that editors pick them up when unzipped beside the originals.
      const used = new Set(), enc = new TextEncoder(), files = R.ranked.map((x) => {
        const st = status(x); let name = `${x.name.replace(/\.[^.]+$/, '')}.xmp`; if (used.has(name)) name = `${x.name}.xmp`; used.add(name);
        return { name, data: enc.encode(sidecarXmp({ rating: st === 'reject' ? -1 : st === 'keep' ? (/Best/.test(x.verdict) ? 5 : 4) : 2, label: st === 'reject' ? 'Red' : st === 'keep' ? 'Green' : 'Yellow', keywords: x.words })) };
      });
      download(new Blob([zipBytes(files)], { type: 'application/zip' }), 'focal-xmp-sidecars.zip');
    });
    if (keepFocus != null) b.querySelector(`.mcard[data-id="${keepFocus}"]`)?.focus({ preventScroll: true });
  }

  function setChoice(id, k) { if (k === 'clear' || over.get(id) === k) over.delete(id); else over.set(id, k); renderSeries(id); }

  function wireSeries(b, by) {
    b.querySelectorAll('[data-f]').forEach((x) => x.addEventListener('click', () => { filter = x.dataset.f; renderSeries(); }));
    b.querySelectorAll('[data-open]').forEach((x) => x.addEventListener('click', () => D.openSingle(by[x.dataset.open].file)));
    b.querySelectorAll('[data-k]').forEach((x) => x.addEventListener('click', () => setChoice(+x.closest('.mcard').dataset.id, x.dataset.k)));
    b.querySelectorAll('[data-burst]').forEach((x) => x.addEventListener('click', () => burst(by[x.dataset.burst])));
    const sync = () => { const n = sel.size; b.querySelector('#mbar-go').disabled = n !== 2; b.querySelector('#mbar-t').textContent = n === 2 ? '2 photos selected.' : `Tick two photos to compare them (${n} of 2).`; };
    const pick = (id, on) => { if (on) { if (sel.size >= 2) return false; sel.add(id); } else sel.delete(id); sync(); return true; };
    b.querySelectorAll('[data-pick]').forEach((x) => x.addEventListener('change', () => { if (!pick(+x.dataset.pick, x.checked)) { x.checked = false; D.toast('Two photos at a time. Untick one first.'); } }));
    b.querySelector('#mbar-go').addEventListener('click', () => { const [a, c] = [...sel].map((i) => by[i]), out = b.querySelector('#cmp-out'); out.innerHTML = compareHtml(a, c); wire(out, a, c); out.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    b.querySelector('#x-csv').addEventListener('click', exportCsv);
    b.querySelector('#x-copy').addEventListener('click', async () => { const names = R.ranked.filter((x) => status(x) === 'keep').map((x) => x.name).join('\n'); try { await navigator.clipboard.writeText(names); D.toast(`Copied ${names.split('\n').filter(Boolean).length} file names.`); } catch { D.toast('Could not copy. Use the CSV instead.'); } });
    b.querySelector('#b-go').addEventListener('click', batchZip);
    // keyboard on a photo card
    b.querySelector('#mgrid').addEventListener('keydown', (e) => {
      const card = e.target.closest('.mcard'); if (!card || e.target.matches('input, button, select')) return;
      const id = +card.dataset.id, k = e.key.toLowerCase(), cards = [...card.parentElement.querySelectorAll('.mcard')], i = cards.indexOf(card);
      const cols = Math.max(1, cards.filter((c) => c.offsetTop === card.offsetTop).length), move = { arrowright: 1, arrowleft: -1, arrowdown: cols, arrowup: -cols }[k];
      if (move) { e.preventDefault(); cards[Math.min(cards.length - 1, Math.max(0, i + move))].focus(); }
      else if (k === 'k') { e.preventDefault(); setChoice(id, 'keep'); } else if (k === 'x') { e.preventDefault(); setChoice(id, 'reject'); } else if (k === 'u') { e.preventDefault(); setChoice(id, 'clear'); }
      else if (k === 'enter') { e.preventDefault(); D.openSingle(by[id].file); }
      else if (k === 'c') { e.preventDefault(); const cb = card.querySelector('[data-pick]'); cb.checked = !cb.checked; cb.dispatchEvent(new Event('change')); }
      else if (k === 'b') { const g = groupOf(by[id]); if (g.length > 1) { e.preventDefault(); burst(by[id]); } }
    });
    sync();
  }

  /* ----------------------------------------------------------- export */
  function exportCsv() {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`, by = Object.fromEntries(R.ranked.map((x) => [x.id, x]));
    const rows = [['file', 'rank', 'score', 'focal_verdict', 'final_decision', 'your_choice', 'duplicate_of', 'flags'], ...R.ranked.map((x) => [x.name, x.rank, x.quality, x.verdict, { keep: 'keep', reject: 'reject', dup: 'duplicate' }[status(x)], over.get(x.id) || '', x.dupOf != null ? by[x.dupOf].name : '', x.flags.join('; ')])];
    download(new Blob(['﻿' + rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }), 'focal-cull.csv'); D.toast('Saved focal-cull.csv.');
  }

  /* ------------------------------------------------------------ burst */
  async function burst(x) {
    const g = groupOf(x).sort((a, b) => b.quality - a.quality).slice(0, 6), out = root.querySelector('#cmp-out');
    out.innerHTML = `<div class="card verdictbox"><h3>Burst: ${g.length} similar photos</h3><p class="srcnote">Each shows the whole frame and its sharpest area, enlarged. Pick the one you want and Focal keeps it and rejects the rest.</p></div><div class="cgrid" id="burst-grid">${g.map((y) => `<article class="card cside burst" data-b="${y.id}"><div class="cthumb"><span class="busy-l">Loading…</span></div><div class="zoom" aria-label="Sharpest area, enlarged"></div><h3>${esc(y.name)}</h3><p class="srcnote">Score ${y.quality}. Sharpest-area strength ${y.m.sharp.top.toFixed(1)}.${y.flags.length ? ` ${esc(y.flags.join(', '))}.` : ''}</p><button type="button" class="btn small" data-win="${y.id}">Keep this one</button></article>`).join('')}</div>`;
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    out.querySelectorAll('[data-win]').forEach((bt) => bt.addEventListener('click', () => { const win = +bt.dataset.win; g.forEach((y) => over.set(y.id, y.id === win ? 'keep' : 'reject')); D.toast('Kept one, rejected the rest.'); renderSeries(win); }));
    const my = run;
    for (const y of g) {
      try {
        const { bmp } = await D.openBitmap(y.file), c = D.canvasFrom(bmp, 1500); if (my !== run) return;
        const card = out.querySelector(`[data-b="${y.id}"]`); if (!card) return;
        const big = D.canvasFrom(c, 560); card.querySelector('.cthumb').replaceChildren(big);
        const T = y.m.sharp.T, t = y.m.sharp.tiles, best = t.indexOf(Math.max(...t)), tx = best % T, ty = Math.floor(best / T), s = Math.round(c.width * 0.2), z = document.createElement('canvas'); z.width = z.height = 260;
        z.getContext('2d').drawImage(c, Math.min(c.width - s, Math.max(0, (tx + 0.5) / T * c.width - s / 2)), Math.min(c.height - s, Math.max(0, (ty + 0.5) / T * c.height - s / 2)), s, s, 0, 0, 260, 260);
        card.querySelector('.zoom').replaceChildren(z); bmp.close?.();
      } catch { /* leave the placeholder */ }
      await tick();
    }
  }

  /* ------------------------------------------------------ batch zip */
  async function batchZip() {
    const keep = R.ranked.filter((x) => status(x) === 'keep'), note = root.querySelector('#b-note'), btn = root.querySelector('#b-go');
    if (!keep.length) return D.toast('No photos are marked keep.');
    const ratio = +root.querySelector('#b-ratio').value || 0, straight = root.querySelector('#b-straight').checked, my = run, files = [], used = new Set();
    btn.disabled = true;
    try {
      for (let i = 0; i < keep.length; i++) {
        if (my !== run) return;
        note.textContent = `Preparing ${i + 1} of ${keep.length}: ${keep[i].name}`; await tick();
        const { bmp } = await D.openBitmap(keep[i].file); let c = D.canvasFrom(bmp, 3000); bmp.close?.();
        const hz = straight && keep[i].ev.findings.find((f) => f.id === 'horizon' && f.state === 'issue' && f.rotate && Math.abs(f.rotate) >= 0.5 && Math.abs(f.rotate) <= 12) && !keep[i].m.lines.horizon?.converging && keep[i].ev.findings.find((f) => f.id === 'horizon');
        if (hz) { const { w, h } = straightenSize(c.width, c.height, hz.rotate), n = document.createElement('canvas'); n.width = Math.max(1, Math.floor(w)); n.height = Math.max(1, Math.floor(h)); const g = n.getContext('2d'); g.imageSmoothingQuality = 'high'; g.translate(n.width / 2, n.height / 2); g.rotate(hz.rotate * Math.PI / 180); g.drawImage(c, -c.width / 2, -c.height / 2); c = n; }
        if (ratio) { const m2 = analyze(D.rgbaOf(c)), r = cropForRatio(m2, ratio).rect, n = document.createElement('canvas'); n.width = Math.max(1, Math.round(r.w * c.width)); n.height = Math.max(1, Math.round(r.h * c.height)); n.getContext('2d').drawImage(c, r.x * c.width, r.y * c.height, r.w * c.width, r.h * c.height, 0, 0, n.width, n.height); c = n; }
        const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92)), base = keep[i].name.replace(/\.[^.]+$/, '');
        let name = `${base}.jpg`, k = 2; while (used.has(name)) name = `${base}-${k++}.jpg`; used.add(name);
        files.push({ name, data: new Uint8Array(await blob.arrayBuffer()) });
      }
      download(new Blob([zipBytes(files)], { type: 'application/zip' }), 'focal-keepers.zip'); note.textContent = `Saved focal-keepers.zip with ${files.length} photo${files.length === 1 ? '' : 's'}.`;
    } catch (e) { console.error(e); note.textContent = 'Something went wrong while making the ZIP. Try fewer photos at a time.'; } finally { btn.disabled = false; }
  }

  /* ----------------------------------------------------------- compare */
  async function startCompare(files) {
    const my = run;
    shell('Compare two shots', 'Both photos are checked on this device and nothing is uploaded. Best for two versions of the same scene.');
    const b = body(); b.innerHTML = '<div class="busy"><span class="spin" aria-hidden="true"></span><span>Reading both photos…</span></div>';
    try { const a = await analyseOne(files[0], 0), c = await analyseOne(files[1], 1); if (my !== run) return; b.innerHTML = compareHtml(a, c); wire(b, a, c); }
    catch { if (my === run) b.innerHTML = '<p class="notice-inline">Focal could not read one of those files. Try JPEG or PNG copies.</p>'; }
  }
  const bars = (ev) => Object.entries(ev.scores).map(([g, v]) => `<div class="bar"><b>${esc(GROUP_LABEL[g])}</b><span class="track"><span class="fill" style="width:${v}%"></span></span><em>${v}</em></div>`).join('');
  function compareHtml(a, b) {
    const r = compareShots(a, b, 'Photo A', 'Photo B'), side = (x, l, win) => `<article class="card cside ${win ? 'win' : ''}"><div class="cthumb" data-ct="${l}"></div><h3>${l === 'A' ? 'Photo A' : 'Photo B'}: ${esc(x.name)}</h3><div class="cscore">${x.ev.overall}<small>/100</small>${win ? '<span class="crown">Stronger</span>' : ''}</div><div class="bars">${bars(x.ev)}</div><button type="button" class="btn ghost small" data-copen="${l}">Open in coach</button></article>`;
    return `<div class="card verdictbox"><h3>${esc(r.headline)}</h3>${r.reasons.length ? `<ul class="why">${r.reasons.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}<p class="srcnote">Scores come from measured sharpness, light, framing and colour, so they miss feeling and story.</p></div><div class="cgrid">${side(a, 'A', r.winner === 'A')}${side(b, 'B', r.winner === 'B')}</div>`;
  }
  function wire(scope, a, b) {
    scope.querySelectorAll('[data-ct]').forEach((el) => el.append(clone((el.dataset.ct === 'A' ? a : b).thumb)));
    scope.querySelectorAll('[data-copen]').forEach((x) => x.addEventListener('click', () => D.openSingle((x.dataset.copen === 'A' ? a : b).file)));
  }

  return { show, hide };
}
