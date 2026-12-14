// Shooting habits: reads only the camera data from many photos and shows what you actually shoot. Pictures are never
// decoded, and location is never read. The maths is pure and tested in node; initHabits() draws it.
import { parseExif, shootingMode, formatShutter } from './exif.js';

export const MAX_FILES = 20000;
const band = (value, edges, labels) => labels[edges.findIndex((e) => value < e) < 0 ? labels.length - 1 : edges.findIndex((e) => value < e)];
const FOCAL = ['Under 20 mm', '20–34 mm', '35–49 mm', '50–84 mm', '85–134 mm', '135–299 mm', '300 mm and up'];
const SHUTTER = ['1/1000 s or faster', '1/250 to 1/1000 s', '1/60 to 1/250 s', '1/15 to 1/60 s', 'Slower than 1/15 s'];
const ISO = ['ISO 100 or less', '101–400', '401–1600', '1601–6400', 'Above 6400'];
const f1 = (v) => +v.toFixed(1);

/** One row per chart. of() gives the label a record falls under, or null; order sorts the labels. */
export const DIMS = [
  { id: 'camera', title: 'Camera', of: (r) => r.camera },
  { id: 'lens', title: 'Lens', of: (r) => r.lens },
  { id: 'focal', title: 'Focal length (35 mm equivalent where recorded)', order: FOCAL, of: (r) => { const v = r.focal35 || r.focal; return v ? band(v, [20, 35, 50, 85, 135, 300], FOCAL) : null; } },
  { id: 'aperture', title: 'Aperture', numeric: true, of: (r) => (r.aperture ? `f/${f1(r.aperture)}` : null) },
  { id: 'shutter', title: 'Shutter speed', order: SHUTTER, of: (r) => (r.shutter ? band(r.shutter, [1 / 999, 1 / 249, 1 / 59, 1 / 14], SHUTTER) : null) },
  { id: 'iso', title: 'ISO', order: ISO, of: (r) => (r.iso ? band(r.iso, [101, 401, 1601, 6401], ISO) : null) },
  { id: 'mode', title: 'Shooting mode', of: (r) => shootingMode(r) },
  { id: 'hour', title: 'Time of day (camera clock)', order: ['Night (0–5)', 'Morning (5–11)', 'Midday (11–15)', 'Afternoon (15–18)', 'Evening (18–21)', 'Late (21–24)'], of: (r) => { const m = /^\d{4}:\d\d:\d\d (\d\d)/.exec(r.date || ''); if (!m) return null; const h = +m[1]; return h < 5 ? 'Night (0–5)' : h < 11 ? 'Morning (5–11)' : h < 15 ? 'Midday (11–15)' : h < 18 ? 'Afternoon (15–18)' : h < 21 ? 'Evening (18–21)' : 'Late (21–24)'; } },
  { id: 'month', title: 'Month', sortByName: true, of: (r) => { const m = /^(\d{4}):(\d\d)/.exec(r.date || ''); return m && +m[1] > 0 && +m[2] > 0 ? `${m[1]}-${m[2]}` : null; } },
];

/** Keeps the records that match every chosen value. */
export function applyFilters(records, filters) {
  const active = Object.entries(filters);
  return records.filter((r) => active.every(([id, value]) => DIMS.find((d) => d.id === id).of(r) === value));
}

export function tally(records, dim) {
  const counts = new Map();
  for (const r of records) { const k = dim.of(r); if (k != null) counts.set(k, (counts.get(k) || 0) + 1); }
  const rows = [...counts].map(([label, n]) => ({ label, n }));
  if (dim.order) return rows.sort((a, b) => dim.order.indexOf(a.label) - dim.order.indexOf(b.label));
  if (dim.numeric) return rows.sort((a, b) => parseFloat(a.label.slice(2)) - parseFloat(b.label.slice(2)));
  if (dim.sortByName) return rows.sort((a, b) => a.label.localeCompare(b.label));
  return rows.sort((a, b) => b.n - a.n);
}

/** Median and the middle half of one number across the records. */
export function quartiles(values) {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b); if (!v.length) return null;
  const at = (q) => { const i = (v.length - 1) * q, lo = Math.floor(i); return v[lo] + (v[Math.min(v.length - 1, lo + 1)] - v[lo]) * (i - lo); };
  return { q1: at(0.25), median: at(0.5), q3: at(0.75), n: v.length };
}

export function typical(records) {
  const rows = [
    ['Focal length', quartiles(records.map((r) => r.focal35 || r.focal)), (v) => `${Math.round(v)} mm`],
    ['Aperture', quartiles(records.map((r) => r.aperture)), (v) => `f/${f1(v)}`],
    ['Shutter', quartiles(records.map((r) => r.shutter)), (v) => formatShutter(v)],
    ['ISO', quartiles(records.map((r) => r.iso)), (v) => `${Math.round(v)}`],
  ];
  return rows.filter(([, q]) => q).map(([name, q, show]) => ({ name, median: show(q.median), from: show(q.q1), to: show(q.q3), n: q.n }));
}

/** Spreadsheet-safe CSV: a cell that could be read as a formula is kept as text. */
export function toCsv(records) {
  const cell = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ['file', 'camera', 'lens', 'date', 'focal_mm', 'focal_35mm', 'aperture', 'shutter_s', 'iso', 'exposure_comp', 'mode'];
  return [head.join(','), ...records.map((r) => [r.file, r.camera, r.lens, r.date, r.focal, r.focal35, r.aperture, r.shutter, r.iso, r.ev, shootingMode(r)].map(cell).join(','))].join('\r\n');
}

export const NUMERIC = { focal: (r) => r.focal35 || r.focal, aperture: (r) => r.aperture, shutter: (r) => r.shutter, iso: (r) => r.iso };
const SHOW = { focal: (v) => `${Math.round(v)} mm`, aperture: (v) => `f/${f1(v)}`, shutter: (v) => formatShutter(v), iso: (v) => `${Math.round(v)}` };

/** A normal curve fitted in stops (powers of two), which is how camera settings are spaced. */
export function bell(values, points = 41) {
  const v = values.filter((x) => x > 0).map(Math.log2); if (v.length < 2) return null;
  const mean = v.reduce((a, x) => a + x, 0) / v.length, sd = Math.sqrt(v.reduce((a, x) => a + (x - mean) ** 2, 0) / v.length);
  if (!sd) return null;
  return Array.from({ length: points }, (_, i) => { const x = mean - 3 * sd + (i * 6 * sd) / (points - 1); return { value: 2 ** x, height: Math.exp(-((x - mean) ** 2) / (2 * sd * sd)) }; });
}

let chartLib = null;
const loadCharts = () => (chartLib ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../vendor/chart.umd.min.js', import.meta.url).href; s.onload = () => ok(window.Chart); s.onerror = () => { chartLib = null; no(new Error('chart library')); }; document.head.append(s); }));
const COLOURS = ['#e2a84b', '#4f9bff', '#ff6b7d', '#5fd3a6', '#b48cff', '#6fd6ff', '#f2e266', '#ff9d6b', '#9aa7c2', '#d96fd0'];

export async function readDetails(file) {
  // The camera data sits near the start of the file. HEIC, PNG and WebP can keep it further in.
  const head = async (n) => parseExif(await file.slice(0, n).arrayBuffer());
  const wide = /\.(heic|heif|png|webp)$/i.test(file.name);
  try { return await head(wide ? 8e6 : 512 * 1024); } catch { return null; }
}

export function initHabits({ root, esc, toast, pickFiles, pickFolder }) {
  let records = [], failed = [], filters = {}, seen = new Set(), run = 0, type = 'bars', live = [];
  const $ = (s) => root.querySelector(s);

  function hide() { run++; document.body.classList.remove('multi-mode'); root.hidden = true; }
  function shell() {
    root.innerHTML = `<div class="multi-head"><button type="button" class="btn ghost small" data-h="back">← Back to Focal</button><h2>My shooting habits</h2><p class="srcnote">Only the camera data inside each file is read, on this device. Pictures are not opened and location is never read.</p>
      <div class="row"><button type="button" class="btn small" data-h="files">Add photos</button><button type="button" class="btn ghost small" data-h="folder">Add a folder</button></div></div><div id="habit-body" aria-live="polite"></div>`;
  }
  root.addEventListener('click', (e) => {
    if (root.dataset.view !== 'habits') return;
    const act = e.target.closest('[data-h]')?.dataset.h, bar = e.target.closest('[data-dim]');
    if (bar) { const { dim, value } = bar.dataset; filters[dim] === value ? delete filters[dim] : (filters[dim] = value); draw(); root.querySelector(`[data-dim="${dim}"]`)?.focus(); }
    else if (act === 'back') hide();
    else if (e.target.closest('[data-type]')) { type = e.target.closest('[data-type]').dataset.type; draw(); root.querySelector(`[data-type="${type}"]`)?.focus(); }
    else if (act === 'files') pickFiles();
    else if (act === 'folder') pickFolder();
    else if (act === 'clear') { filters = {}; draw(); }
    else if (act === 'reset') { records = []; failed = []; filters = {}; seen = new Set(); draw(); }
    else if (act === 'stop') run++;
    else if (act === 'csv') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + toCsv(applyFilters(records, filters))], { type: 'text/csv' })); a.download = 'focal-shooting-habits.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  });

  function open() { run++; root.dataset.view = 'habits'; document.body.classList.add('multi-mode'); root.hidden = false; window.scrollTo({ top: 0 }); shell(); draw(); }

  async function add(list) {
    const fresh = list.filter((f) => !seen.has(`${f.name}|${f.size}|${f.lastModified}`));
    if (!fresh.length) return toast(list.length ? 'Those photos are already counted.' : 'No photos found there.');
    const room = MAX_FILES - seen.size, files = fresh.slice(0, room), mine = ++run;
    if (fresh.length > room) toast(`Focal counts up to ${MAX_FILES} photos.`);
    const body = $('#habit-body');
    for (let i = 0; i < files.length; i++) {
      if (mine !== run) break;
      if (i % 25 === 0) { body.innerHTML = `<p class="srcnote">Reading camera data: ${i} of ${files.length}…</p><button type="button" class="btn ghost small" data-h="stop">Stop and show what is read</button>`; await new Promise((r) => setTimeout(r, 0)); }
      const f = files[i], d = await readDetails(f);
      seen.add(`${f.name}|${f.size}|${f.lastModified}`);
      if (d) records.push({ ...d, file: f.webkitRelativePath || f.name }); else failed.push(f.name);
    }
    if (root.dataset.view === 'habits' && !root.hidden) draw();
  }

  function draw() {
    const body = $('#habit-body'); if (!body) return;
    live.forEach((c) => c.destroy()); live = [];
    if (!records.length) { body.innerHTML = failed.length ? `<p class="notice-inline">None of those ${failed.length} files carry camera data. Screenshots and pictures from chat apps usually have it removed.</p>` : '<p>Add the originals from your camera or gallery. The more you add, the clearer the pattern.</p>'; return; }
    const shown = applyFilters(records, filters), dates = shown.map((r) => r.date).filter((d) => /^[12]/.test(d || '')).sort();
    const day = (d) => d.slice(0, 10).replaceAll(':', '-'), chosen = Object.values(filters);
    const charts = DIMS.map((dim) => {
      // A chart ignores its own filter, so the other choices stay visible to switch to.
      const others = { ...filters }; delete others[dim.id];
      const rows = tally(applyFilters(records, others), dim); if (!rows.length) return '';
      const max = Math.max(...rows.map((r) => r.n)), total = rows.reduce((a, r) => a + r.n, 0);
      const fitted = type === 'bell' && NUMERIC[dim.id] && bell(applyFilters(records, others).map(NUMERIC[dim.id]));
      if (type === 'pie' || type === 'line' || fitted) return `<section class="card habit"><h3>${esc(dim.title)}</h3><div class="cbox"><canvas data-chart="${dim.id}" role="img" aria-label="${esc(dim.title)}: ${esc(rows.map((r) => `${r.label} ${r.n}`).join(', '))}"></canvas></div>${fitted ? '<p class="srcnote">A smooth curve fitted in stops. It summarises the spread and hides separate peaks.</p>' : ''}</section>`;
      return `<section class="card habit"><h3>${esc(dim.title)}</h3>${rows.map((r) => `<button type="button" class="hbar" data-dim="${dim.id}" data-value="${esc(r.label)}" aria-pressed="${filters[dim.id] === r.label}"><span class="hl">${esc(r.label)}</span><span class="ht"><i style="width:${(r.n / max) * 100}%"></i></span><span class="hn">${r.n} · ${Math.round((r.n / total) * 100)}%</span></button>`).join('')}</section>`;
    }).join('');
    body.innerHTML = `<div class="card sumline"><p><b>${shown.length} photo${shown.length === 1 ? '' : 's'}</b>${chosen.length ? ` matching ${esc(chosen.join(', '))} (of ${records.length})` : ''}${dates.length ? `, taken ${day(dates[0])} to ${day(dates.at(-1))}` : ''}.</p>
      <dl class="details">${typical(shown).map((t) => `<div><dt>Typical ${t.name.toLowerCase()}</dt><dd>${esc(t.median)}</dd><dd class="srcnote">middle half ${esc(t.from)} to ${esc(t.to)}</dd></div>`).join('')}</dl>
      <p class="srcnote">Tap a bar to see only those photos in every other chart. Tap it again to undo.</p>
      <div class="row">${chosen.length ? '<button type="button" class="btn ghost small" data-h="clear">Clear filters</button>' : ''}<button type="button" class="btn ghost small" data-h="csv">Download CSV</button><button type="button" class="btn ghost small" data-h="reset">Start over</button></div></div>
      <div class="chips" role="group" aria-label="Chart type">${[['bars', 'Bars'], ['pie', 'Pie'], ['line', 'Line'], ['bell', 'Bell curve']].map(([k, l]) => `<button type="button" class="chip" data-type="${k}" aria-pressed="${type === k}">${l}</button>`).join('')}</div>
      <div class="hgrid">${charts}</div>
      ${failed.length ? `<details class="batch"><summary>${failed.length} file${failed.length === 1 ? '' : 's'} without readable camera data</summary><p class="srcnote">${failed.slice(0, 200).map(esc).join(', ')}${failed.length > 200 ? ' and more' : ''}</p></details>` : ''}`;
    if (type !== 'bars') paint();
  }

  async function paint() {
    const canvases = [...root.querySelectorAll('[data-chart]')], mine = type;
    let Chart; try { Chart = await loadCharts(); } catch { return toast('The chart library could not load.'); }
    for (const el of canvases) {
      if (!el.isConnected || mine !== type) return;
      const dim = DIMS.find((d) => d.id === el.dataset.chart), others = { ...filters }; delete others[dim.id];
      const set = applyFilters(records, others), rows = tally(set, dim), curve = type === 'bell' ? bell(set.map(NUMERIC[dim.id])) : null;
      const labels = curve ? curve.map((p) => SHOW[dim.id](p.value)) : rows.map((r) => r.label);
      const data = curve ? { data: curve.map((p) => p.height), borderColor: COLOURS[0], backgroundColor: '#e2a84b33', fill: true, pointRadius: 0, tension: 0.3 }
        : type === 'pie' ? { data: rows.map((r) => r.n), backgroundColor: rows.map((r, i) => COLOURS[i % COLOURS.length]), borderColor: '#151517' }
          : { data: rows.map((r) => r.n), borderColor: COLOURS[0], backgroundColor: COLOURS[0], pointRadius: 4, pointHitRadius: 12 };
      const grid = { color: '#ffffff14' }, ticks = { color: '#9aa7c2', maxRotation: 60, autoSkip: true };
      live.push(new Chart(el, { type: type === 'pie' ? 'pie' : 'line', data: { labels, datasets: [data] }, options: {
        maintainAspectRatio: false, animation: false,
        plugins: { legend: { display: type === 'pie', position: 'right', labels: { color: '#c7d0e4', boxWidth: 10 } }, tooltip: { enabled: !curve } },
        scales: type === 'pie' ? {} : { x: { grid, ticks }, y: { grid, ticks: { ...ticks, precision: 0 }, beginAtZero: true, display: !curve } },
        onClick: (ev, hit) => { if (curve || !hit.length) return; const value = rows[hit[0].index].label; filters[dim.id] === value ? delete filters[dim.id] : (filters[dim.id] = value); draw(); },
      } }));
    }
  }

  return { open, add };
}
