// Extra analysis that sits beside the main engine: dust spots, white balance, colour-blind
// simulation, near-duplicate hashing, ranking a set of photos, comparing two shots and
// pulling a preview out of RAW files. Pure functions on { w, h, data } images, so it all runs in node tests too.
import { luma, downscale, boxBlur, components, clamp } from './pixels.js';

/* ------------------------------------------------------------ dust spots */
/**
 * Looks for small, dark, round blobs sitting in smooth areas (sky, walls, studio backdrops), which is
 * what sensor dust looks like at small apertures. A blob has to be isolated: a textured area
 * (leaves, gravel) is skipped because its neighbourhood is busy. Returns normalised positions.
 */
export function dustSpots(img, noiseSigma = 0) {
  const s = downscale(img, 1000), { w, h } = s, g = luma(s);
  const R = Math.max(8, Math.round(w / 55)), bg = boxBlur(g, w, h, R);
  const dev = new Float32Array(w * h); for (let i = 0; i < dev.length; i++) dev[i] = Math.abs(g[i] - bg[i]);
  const busy = boxBlur(dev, w, h, Math.max(14, Math.round(w / 30)));
  const T = Math.max(10, 3.5 * (noiseSigma || 0)), mask = new Uint8Array(w * h);
  let flat = 0;
  for (let i = 0; i < mask.length; i++) { const isFlat = busy[i] < 4; if (isFlat) flat++; if (isFlat && bg[i] - g[i] >= T) mask[i] = 1; }
  const flatShare = flat / (w * h), edge = Math.round(w * 0.015), maxSide = w * 0.045, spots = [];
  for (const c of components(mask, w, h).comps) {
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
    if (c.area < 6 || bw > maxSide || bh > maxSide) continue;
    if (Math.max(bw, bh) / Math.min(bw, bh) > 2.2 || c.area / (bw * bh) < 0.42) continue;
    if (c.x0 < edge || c.y0 < edge || c.x1 > w - edge || c.y1 > h - edge) continue;
    let dark = 0, n = 0; for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) { const k = y * w + x; if (mask[k]) { dark += bg[k] - g[k]; n++; } }
    spots.push({ x: (c.cx + 0.5) / w, y: (c.cy + 0.5) / h, r: Math.max(bw, bh) / 2 / w, contrast: dark / n });
  }
  spots.sort((a, b) => b.contrast - a.contrast);
  return { spots: spots.slice(0, 20), count: spots.length, flatShare, usable: flatShare >= 0.12 };
}

/* --------------------------------------------------------- white balance */
/** From the colour cast measured by analyze(), the per-channel gains that would neutralise it. */
export function whiteBalance(m) {
  const { warm, tint, neutralShare } = m.colour;
  const strength = Math.max(Math.abs(warm), Math.abs(tint) * 1.2);
  let r = 2 ** (-warm / 2), b = 2 ** (warm / 2), g = 2 ** (-tint);
  const norm = 0.2126 * r + 0.7152 * g + 0.0722 * b; r /= norm; g /= norm; b /= norm;
  const word = strength < 0.12 ? 'none' : strength < 0.3 ? 'slight' : strength < 0.6 ? 'clear' : 'strong';
  const parts = [];
  if (Math.abs(warm) >= 0.12) parts.push(warm > 0 ? 'too warm (orange)' : 'too cool (blue)');
  if (Math.abs(tint) >= 0.1) parts.push(tint > 0 ? 'a green tint' : 'a magenta tint');
  const move = [];
  if (Math.abs(warm) >= 0.12) move.push(warm > 0 ? 'Move Temperature toward blue' : 'Move Temperature toward yellow');
  if (Math.abs(tint) >= 0.1) move.push(tint > 0 ? 'Tint toward magenta' : 'Tint toward green');
  return {
    neutral: word === 'none', strength: word, gains: { r, g, b }, confident: neutralShare >= 0.03,
    summary: word === 'none' ? 'The white balance looks neutral.' : `The picture leans ${parts.join(' with ')} (${word}).`,
    advice: move.length ? `${move.join('. ')}. In a raw editor this is the Temperature and Tint pair.` : '',
    warning: neutralShare >= 0.03 ? '' : 'There are few neutral greys to judge by, so this is a rough guess. A warm sunset or coloured light may be intended.',
  };
}
export function applyGains(img, { r, g, b }) {
  const out = new Uint8ClampedArray(img.data.length);
  for (let i = 0; i < out.length; i += 4) { out[i] = img.data[i] * r; out[i + 1] = img.data[i + 1] * g; out[i + 2] = img.data[i + 2] * b; out[i + 3] = 255; }
  return { w: img.w, h: img.h, data: out };
}

/* -------------------------------------------------- colour-blind preview */
// Machado, Oliveira and Fernandes (2009), full severity, applied in linear light.
export const CB = {
  protan: { label: 'Red-weak (protanopia)', m: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]] },
  deutan: { label: 'Green-weak (deuteranopia)', m: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]] },
  tritan: { label: 'Blue-weak (tritanopia)', m: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]] },
};
const TO_LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const toSrgb = (v) => { v = clamp(v, 0, 1); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); };
export function simulateCB(img, kind) {
  const M = CB[kind].m, out = new Uint8ClampedArray(img.data.length);
  for (let i = 0; i < out.length; i += 4) {
    const r = TO_LIN[img.data[i]], g = TO_LIN[img.data[i + 1]], b = TO_LIN[img.data[i + 2]];
    out[i] = toSrgb(M[0][0] * r + M[0][1] * g + M[0][2] * b); out[i + 1] = toSrgb(M[1][0] * r + M[1][1] * g + M[1][2] * b); out[i + 2] = toSrgb(M[2][0] * r + M[2][1] * g + M[2][2] * b); out[i + 3] = 255;
  }
  return { w: img.w, h: img.h, data: out };
}
function labOf([R, G, B]) {
  const r = TO_LIN[Math.round(R)], g = TO_LIN[Math.round(G)], b = TO_LIN[Math.round(B)], f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
function meanColours(img, box) {
  const { w, h, data } = img, x0 = Math.floor(box.x0 * w), x1 = Math.ceil(box.x1 * w), y0 = Math.floor(box.y0 * h), y1 = Math.ceil(box.y1 * h), a = [0, 0, 0], o = [0, 0, 0]; let na = 0, no = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const j = (y * w + x) * 4, inside = x >= x0 && x < x1 && y >= y0 && y < y1, t = inside ? a : o;
    t[0] += data[j]; t[1] += data[j + 1]; t[2] += data[j + 2]; inside ? na++ : no++;
  }
  return na && no ? [a.map((v) => v / na), o.map((v) => v / no)] : null;
}
/** How much of the subject-to-background colour difference survives a colour-vision deficiency. */
export function cbSeparation(img, subject, kind) {
  if (!subject) return null;
  const small = downscale(img, 240), sim = simulateCB(small, kind), a = meanColours(small, subject), b = meanColours(sim, subject);
  if (!a || !b) return null;
  const dE = (p, q) => Math.hypot(...labOf(p).map((v, i) => v - labOf(q)[i])), before = dE(a[0], a[1]), after = dE(b[0], b[1]);
  return { before, after, kept: before > 1 ? after / before : 1, blends: before >= 14 && after / before < 0.55 };
}

/* ------------------------------------------------ near-duplicate hashing */
/** 64-bit difference hash over a 9x8 grid. Robust to resizing and small tonal changes. */
export function dHash(img) {
  const { w, h, data } = img, W = 9, H = 8, g = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor(x * w / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / W)), y0 = Math.floor(y * h / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / H));
    let s = 0, n = 0; for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const j = (yy * w + xx) * 4; s += 0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2]; n++; }
    g[y * W + x] = s / n;
  }
  const bits = new Uint8Array(64); let k = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W - 1; x++) bits[k++] = g[y * W + x] > g[y * W + x + 1] ? 1 : 0;
  return bits;
}
export const hamming = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d; };

/* ----------------------------------------------------- ranking a series */
const issueIds = (ev) => ev.findings.filter((f) => f.state === 'issue').map((f) => f.id);
/**
 * items: [{ id, name, ev, hash }]. Ranks by overall score, groups near-duplicates (the best of each group is
 * the pick), and flags the ones that are probably rejects. It does not detect closed eyes or expressions.
 */
export function rankSeries(items, { dupDistance = 9 } = {}) {
  const list = items.map((it) => {
    const ids = issueIds(it.ev), find = (id) => it.ev.findings.find((f) => f.id === id && f.state === 'issue');
    const flags = [];
    const f = find('focus'); if (f && f.severity >= 0.4) flags.push('Soft or blurry');
    if (find('exposure') && find('exposure').severity >= 0.4) flags.push('Badly exposed');
    if (find('clipHi') && find('clipHi').severity >= 0.5) flags.push('Blown highlights');
    if (find('horizon') && find('horizon').severity >= 0.4) flags.push('Tilted horizon');
    flags.push(...(it.extra || []));
    return { ...it, quality: it.ev.overall, flags, issues: ids };
  }).sort((a, b) => b.quality - a.quality);
  const leaders = [];
  for (const it of list) {
    const lead = leaders.find((l) => hamming(l.hash, it.hash) <= dupDistance);
    if (lead) { it.dupOf = lead.id; lead.dups = (lead.dups || 0) + 1; } else leaders.push(it);
  }
  list.forEach((it, i) => {
    it.rank = i + 1;
    it.verdict = it.dupOf != null ? 'Near-duplicate' : it.flags.includes('Soft or blurry') || it.flags.includes('Badly exposed') || it.flags.includes('Eyes may be closed') || it.quality < 45 ? 'Probably reject' : 'Keep';
  });
  const best = list.find((it) => it.verdict === 'Keep') || list[0] || null;
  if (best) best.verdict = 'Best of the set';
  return { ranked: list, best, keep: list.filter((i) => /Keep|Best/.test(i.verdict)).length, dupes: list.filter((i) => i.dupOf != null).length, rejects: list.filter((i) => i.verdict === 'Probably reject').length };
}

/* ---------------------------------------------------- compare two shots */
const GROUPS = { light: 'light', focus: 'sharpness', comp: 'composition', colour: 'colour', impact: 'impact' };
/** Explains which of two photos is stronger and why, in terms of the scores and findings. */
export function compareShots(A, B, la = 'Photo A', lb = 'Photo B') {
  const d = B.ev.overall - A.ev.overall;
  if (Math.abs(d) < 3) return { winner: null, delta: d, headline: `${la} and ${lb} score within ${Math.abs(d) < 1 ? 'a point' : 'a few points'} of each other.`, reasons: groupReasons(A, B, la, lb, true) };
  const w = d > 0 ? B : A, l = d > 0 ? A : B, wn = d > 0 ? lb : la, ln = d > 0 ? la : lb, reasons = [];
  const lose = issueIds(l.ev).filter((id) => !issueIds(w.ev).includes(id)), win = issueIds(w.ev).filter((id) => !issueIds(l.ev).includes(id));
  const title = (ev, id) => ev.findings.find((f) => f.id === id)?.title || id;
  for (const id of lose.slice(0, 3)) reasons.push(`${ln} has "${title(l.ev, id)}"; ${wn} does not.`);
  reasons.push(...groupReasons(w, l, wn, ln, false));
  if (win.length) reasons.push(`${wn} has its own weak points: ${win.slice(0, 2).map((id) => title(w.ev, id)).join(', ')}.`);
  return { winner: d > 0 ? 'B' : 'A', delta: Math.abs(d), headline: `${wn} wins by ${Math.abs(d)} points.`, reasons };
}
function groupReasons(a, b, an, bn, both) {
  const out = [];
  for (const [g, word] of Object.entries(GROUPS)) {
    const x = a.ev.scores[g], y = b.ev.scores[g]; if (x == null || y == null || Math.abs(x - y) < 6) continue;
    out.push(`${x > y ? an : bn} is stronger on ${word} (${Math.max(x, y)} against ${Math.min(x, y)}).`);
  }
  if (!out.length && both) out.push('No single area separates them. Judge by story and feeling, which Focal cannot measure.');
  return out.slice(0, 4);
}

/* ------------------------------------------------- RAW embedded preview */
/** Camera RAW files (DNG, CR2, NEF, ARW and others) carry full-size JPEG previews. Returns the largest one as bytes. */
export function embeddedJpeg(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let best = null;
  for (let i = 0; i < b.length - 3; i++) {
    if (b[i] !== 0xff || b[i + 1] !== 0xd8 || b[i + 2] !== 0xff) continue;
    let j = i + 2, ok = false;
    while (j + 3 < b.length) { // walk the JPEG segments so that thumbnails nested inside EXIF are skipped over correctly
      if (b[j] !== 0xff) break;
      const mk = b[j + 1];
      if (mk === 0xd9) { ok = true; break; }
      if (mk === 0xff) { j++; continue; }
      if (mk === 0xda) { // start of scan: entropy data runs until the next real marker
        j += 2 + ((b[j + 2] << 8) | b[j + 3]);
        while (j + 1 < b.length && !(b[j] === 0xff && b[j + 1] !== 0 && !(b[j + 1] >= 0xd0 && b[j + 1] <= 0xd7))) j++;
        continue;
      }
      if (mk >= 0xd0 && mk <= 0xd8 || mk === 0x01) { j += 2; continue; }
      j += 2 + ((b[j + 2] << 8) | b[j + 3]);
    }
    if (ok) { const len = j + 2 - i; if (!best || len > best.len) best = { start: i, len }; i = j; }
  }
  return best && best.len > 20000 ? b.slice(best.start, best.start + best.len) : null;
}
export const RAW_EXT = /\.(dng|cr2|cr3|nef|nrw|arw|srf|sr2|orf|rw2|raf|pef|srw|3fr|erf|kdc|mrw)$/i;
export const isHeic = (name, type, head) => /\.(heic|heif)$/i.test(name || '') || /image\/hei[cf]/i.test(type || '') || (head && head.length >= 12 && String.fromCharCode(...head.slice(4, 8)) === 'ftyp' && /^(heic|heix|hevc|mif1|msf1|heim|heis)/.test(String.fromCharCode(...head.slice(8, 12))));
