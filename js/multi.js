// Works on several photos at once: ranks a whole shoot, and compares two shots. Loaded only when needed.
// Everything is analysed in the browser. Only small thumbnails are kept in memory, not the photos.
import { analyze } from './analyze.js';
import { evaluate, GROUP_LABEL } from './checks.js';
import { dHash, rankSeries, compareShots } from './extras.js';

const MAX_SET = 100;

export function initMulti(D) {
  const root = document.getElementById('multi'), esc = D.esc;
  let run = 0, items = [], sel = new Set(), filter = 'all';

  const clone = (src) => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); c.setAttribute('aria-hidden', 'true'); return c; };
  const tick = () => new Promise((r) => setTimeout(r, 0));

  async function analyseOne(file, id) {
    const { bmp } = await D.openBitmap(file), c = D.canvasFrom(bmp, 1000);
    const g = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height), img = { w: c.width, h: c.height, data: g.data };
    const m = analyze(img), ev = evaluate(m, { goals: D.currentGoals() });
    const out = { id, name: file.name, file, m, ev, hash: dHash(img), thumb: D.canvasFrom(c, 280) };
    bmp.close?.(); return out;
  }

  function shell(title, intro) {
    root.innerHTML = `<div class="multi-head"><button type="button" class="btn ghost small" id="multi-back">← Back to Focal</button><h2>${esc(title)}</h2><p class="srcnote">${esc(intro)}</p></div><div id="multi-body"></div>`;
    root.querySelector('#multi-back').addEventListener('click', hide);
  }
  const body = () => root.querySelector('#multi-body');

  function show(files) {
    run++; document.body.classList.add('multi-mode'); root.hidden = false; window.scrollTo({ top: 0 });
    return files.length === 2 ? startCompare(files) : startSeries(files);
  }
  function hide() { run++; document.body.classList.remove('multi-mode'); root.hidden = true; }

  /* ------------------------------------------------------------ series */
  async function startSeries(files) {
    const my = run, capped = files.length > MAX_SET; files = files.slice(0, MAX_SET);
    shell('Cull a shoot', `Ranking ${files.length} photos. Each one is checked on this device and nothing is uploaded. Photos closer than a few points are a judgement call, so use the order as a first pass, not a verdict.`);
    const b = body(); b.innerHTML = `<div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="${files.length}" aria-valuenow="0"><span id="prog-bar"></span></div><p class="srcnote" id="prog-t">Reading photo 1 of ${files.length}…</p>${files.length > 12 ? '<button type="button" class="btn ghost small" id="prog-stop">Stop and rank what is read so far</button>' : ''}`;
    items = []; sel = new Set(); filter = 'all'; const failed = []; let stop = false;
    b.querySelector('#prog-stop')?.addEventListener('click', () => { stop = true; });
    for (let i = 0; i < files.length; i++) {
      if (my !== run || stop) break;
      b.querySelector('#prog-t').textContent = `Reading photo ${i + 1} of ${files.length}…`;
      await tick();
      try { items.push(await analyseOne(files[i], i)); } catch { failed.push(files[i].name); }
      const bar = b.querySelector('#prog-bar'); if (bar) { bar.style.width = `${Math.round(((i + 1) / files.length) * 100)}%`; bar.parentElement.setAttribute('aria-valuenow', i + 1); }
    }
    if (my !== run) return;
    if (items.length < 2) { b.innerHTML = '<p class="notice-inline">Focal could not read enough of those files. Try JPEG or PNG copies.</p>'; return; }
    renderSeries(failed, capped);
  }

  function renderSeries(failed = [], capped = false) {
    const R = rankSeries(items), b = body(), by = Object.fromEntries(R.ranked.map((x) => [x.id, x]));
    const kinds = { all: 'All', keep: 'Keep', dup: 'Near-duplicates', rej: 'Probably reject' };
    const show = R.ranked.filter((x) => filter === 'all' || (filter === 'keep' && /Keep|Best/.test(x.verdict)) || (filter === 'dup' && x.dupOf != null) || (filter === 'rej' && x.verdict === 'Probably reject'));
    b.innerHTML = `<div class="card sumline"><p><b>${R.best ? `Best frame: ${esc(R.best.name)}` : 'No clear best frame'}</b> (${R.best ? R.best.quality : ''}/100).</p><p class="srcnote">${R.keep} to keep, ${R.dupes} near-duplicate${R.dupes === 1 ? '' : 's'}, ${R.rejects} probably reject. Focal reads sharpness, exposure, framing and colour. It cannot see closed eyes, expressions or the moment, so check faces yourself.${capped ? ` Only the first ${MAX_SET} photos were ranked.` : ''}${failed.length ? ` Could not read: ${esc(failed.join(', '))}.` : ''}</p></div>
      <div class="chips mfilter" role="group" aria-label="Show">${Object.entries(kinds).map(([k, l]) => `<button type="button" class="chip" data-f="${k}" aria-pressed="${filter === k}">${l}</button>`).join('')}</div>
      <div class="mgrid">${show.map((x) => `<article class="mcard ${/Best/.test(x.verdict) ? 'best' : x.dupOf != null ? 'dup' : x.verdict === 'Probably reject' ? 'rej' : ''}"><div class="mthumb" data-t="${x.id}"><span class="mrank">${x.rank}</span><span class="mscore">${x.quality}</span></div><div class="mbody"><h3 title="${esc(x.name)}">${esc(x.name)}</h3><p class="mverdict">${esc(x.verdict)}${x.dupOf != null ? ` of ${esc(by[x.dupOf].name)}` : ''}${x.dups ? ` (${x.dups} similar)` : ''}</p>${x.flags.length ? `<ul class="mflags">${x.flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : '<p class="srcnote">No big problems found.</p>'}<div class="row"><label class="mpick"><input type="checkbox" data-pick="${x.id}" ${sel.has(x.id) ? 'checked' : ''}> Compare</label><button type="button" class="btn ghost small" data-open="${x.id}">Open in coach</button></div></div></article>`).join('') || '<p>Nothing in this group.</p>'}</div>
      <div class="mbar" id="mbar"><span id="mbar-t"></span><button type="button" class="btn small" id="mbar-go" disabled>Compare the two selected</button></div><div id="cmp-out"></div>`;
    b.querySelectorAll('[data-t]').forEach((el) => el.prepend(clone(by[el.dataset.t].thumb)));
    b.querySelectorAll('[data-f]').forEach((x) => x.addEventListener('click', () => { filter = x.dataset.f; renderSeries(failed, capped); }));
    b.querySelectorAll('[data-open]').forEach((x) => x.addEventListener('click', () => D.openSingle(by[x.dataset.open].file)));
    const sync = () => { const n = sel.size, go = b.querySelector('#mbar-go'); go.disabled = n !== 2; b.querySelector('#mbar-t').textContent = n === 2 ? '2 photos selected.' : `Tick two photos to compare them (${n} of 2).`; };
    b.querySelectorAll('[data-pick]').forEach((x) => x.addEventListener('change', () => {
      const id = +x.dataset.pick; if (x.checked) { if (sel.size >= 2) { x.checked = false; return D.toast('Two photos at a time. Untick one first.'); } sel.add(id); } else sel.delete(id); sync();
    }));
    b.querySelector('#mbar-go').addEventListener('click', () => { const [a, c] = [...sel].map((i) => by[i]); const out = b.querySelector('#cmp-out'); out.innerHTML = compareHtml(a, c); wire(out, a, c); out.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    sync();
  }

  /* ----------------------------------------------------------- compare */
  async function startCompare(files) {
    const my = run;
    shell('Compare two shots', 'Both photos are checked on this device and nothing is uploaded. Best for two versions of the same scene.');
    const b = body(); b.innerHTML = '<div class="busy"><span class="spin" aria-hidden="true"></span><span>Reading both photos…</span></div>';
    try {
      const a = await analyseOne(files[0], 0), c = await analyseOne(files[1], 1);
      if (my !== run) return;
      b.innerHTML = compareHtml(a, c); wire(b, a, c);
    } catch { if (my === run) b.innerHTML = '<p class="notice-inline">Focal could not read one of those files. Try JPEG or PNG copies.</p>'; }
  }

  function bars(ev) {
    return Object.entries(ev.scores).map(([g, v]) => `<div class="bar"><b>${esc(GROUP_LABEL[g])}</b><span class="track"><span class="fill" style="width:${v}%"></span></span><em>${v}</em></div>`).join('');
  }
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
