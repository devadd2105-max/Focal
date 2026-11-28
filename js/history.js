// Progress tracking kept in this browser only (localStorage). It stores numbers and file names, never pictures.
export const KEY = 'focal.history.v1', MAX = 300;

const empty = () => ({ on: false, entries: [] });
export function load(store) {
  try { const v = JSON.parse(store.getItem(KEY)); return v && Array.isArray(v.entries) ? { on: !!v.on, entries: v.entries } : empty(); } catch { return empty(); }
}
function save(store, h) { try { store.setItem(KEY, JSON.stringify(h)); return true; } catch { return false; } }
export function setOn(store, on) { const h = load(store); h.on = !!on; return save(store, h) ? h : null; }
export function clear(store) { const h = load(store); h.entries = []; save(store, h); return h; }

/** Adds one analysed photo. `ev` is the result of evaluate(). Does nothing unless tracking is switched on. */
export function record(store, name, ev, when = Date.now()) {
  const h = load(store); if (!h.on) return h;
  h.entries.push({ t: when, name: String(name || 'photo').slice(0, 60), overall: ev.overall, scores: { ...ev.scores }, issues: ev.findings.filter((f) => f.state === 'issue').map((f) => [f.id, f.title]) });
  if (h.entries.length > MAX) h.entries = h.entries.slice(-MAX);
  save(store, h); return h;
}

/**
 * Compares your recent photos with the ones before them. Needs at least six photos. The recent window is up to `span`
 * photos and the earlier window is the same size, so the two rates are comparable.
 */
export function trends(entries, { span = 20 } = {}) {
  const n = entries.length; if (n < 6) return { ready: false, need: 6 - n, lines: [], n };
  const k = Math.min(span, Math.floor(n / 2)), recent = entries.slice(-k), earlier = entries.slice(-2 * k, -k);
  const mean = (arr, f) => arr.reduce((a, e) => a + f(e), 0) / arr.length;
  const lines = [], titles = {}, count = (arr) => { const c = {}; for (const e of arr) for (const [id, t] of e.issues) { c[id] = (c[id] || 0) + 1; titles[id] = t; } return c; };
  const cr = count(recent), ce = count(earlier);
  for (const id of new Set([...Object.keys(cr), ...Object.keys(ce)])) {
    const a = cr[id] || 0, b = ce[id] || 0;
    if (b >= 2 && a < b && (b - a) / b >= 0.3) lines.push({ kind: 'better', id, text: `${titles[id]} was flagged in ${a} of your last ${k} photos, down from ${b} of the ${k} before (${Math.round(((b - a) / b) * 100)}% fewer).`, size: (b - a) / b });
    else if (a >= 2 && a > b && (b === 0 || (a - b) / b >= 0.5)) lines.push({ kind: 'worse', id, text: `${titles[id]} was flagged in ${a} of your last ${k} photos, up from ${b} of the ${k} before.`, size: b ? (a - b) / b : 1 });
  }
  lines.sort((x, y) => y.size - x.size);
  const d = mean(recent, (e) => e.overall) - mean(earlier, (e) => e.overall);
  return { ready: true, n, k, lines, overallDelta: Math.round(d * 10) / 10, recentMean: Math.round(mean(recent, (e) => e.overall)), earlierMean: Math.round(mean(earlier, (e) => e.overall)), series: entries.slice(-40).map((e) => e.overall) };
}
