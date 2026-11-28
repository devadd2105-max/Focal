// Turns findings into adjustments you can try. Every edit is a plain pixel function on { w, h, data }, applied to a
// copy, so the original is never touched and the before/after slider can show exactly what changed.
import { luma, boxBlur, percentile, clamp } from './pixels.js';

const map = (img, f) => { const o = new Uint8ClampedArray(img.data.length); for (let i = 0; i < o.length; i += 4) { const r = img.data[i] / 255, g = img.data[i + 1] / 255, b = img.data[i + 2] / 255, L = 0.2126 * r + 0.7152 * g + 0.0722 * b, k = f(L, r, g, b); o[i] = k[0] * 255; o[i + 1] = k[1] * 255; o[i + 2] = k[2] * 255; o[i + 3] = 255; } return { w: img.w, h: img.h, data: o }; };
const gain = (g) => (L, r, gg, b) => [r * g(L), gg * g(L), b * g(L)];
const toLin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055);

/** amount is 0..1 for every edit: 0 changes nothing, 1 is the strongest sensible change. */
export const EDITS = {
  exposure: { label: 'Exposure', unit: 'stops', fn: (img, a, ev = 1) => { const k = 2 ** (a * ev); return map(img, (L, r, g, b) => [toSrgb(toLin(r) * k), toSrgb(toLin(g) * k), toSrgb(toLin(b) * k)]); } },
  shadows: { label: 'Lift shadows', fn: (img, a) => map(img, gain((L) => 1 + a * 1.4 * (1 - L) ** 3)) },
  highlights: { label: 'Recover highlights', fn: (img, a) => map(img, gain((L) => 1 - a * 0.5 * L ** 3)) },
  contrast: { label: 'Add contrast', fn: (img, a) => { const k = a * 0.7; return map(img, (L, r, g, b) => { const f = (v) => v * (1 - k) + v * v * (3 - 2 * v) * k; return [f(r), f(g), f(b)]; }); } },
  levels: { label: 'Clear haze', fn: (img, a) => { const g = luma(img), lo = percentile(g, 0.01) / 255, hi = percentile(g, 0.995) / 255, b0 = lo * a, w0 = 1 - (1 - hi) * a, s = Math.max(w0 - b0, 0.2); return map(img, (L, r, gg, b) => [(r - b0) / s, (gg - b0) / s, (b - b0) / s]); } },
  saturation: { label: 'Boost colour', fn: (img, a) => map(img, (L, r, g, b) => { const k = 1 + a * 0.6; return [L + (r - L) * k, L + (g - L) * k, L + (b - L) * k]; }) },
  sharpen: { label: 'Sharpen', fn: (img, a) => { const g = luma(img), bl = boxBlur(g, img.w, img.h, 1), o = new Uint8ClampedArray(img.data.length), k = a * 1.6; for (let i = 0, j = 0; i < g.length; i++, j += 4) { const d = (g[i] - bl[i]) * k; o[j] = img.data[j] + d; o[j + 1] = img.data[j + 1] + d; o[j + 2] = img.data[j + 2] + d; o[j + 3] = 255; } return { w: img.w, h: img.h, data: o }; } },
};
export function applyEdit(img, id, amount, extra) { return EDITS[id].fn(img, clamp(amount, 0, 1), extra); }

/** Suggestions from the findings. Anything the photographer's goal marked as deliberate is left alone. */
export function suggestEdits(m, ev) {
  const issue = (id) => ev.findings.find((f) => f.id === id && f.state === 'issue'), out = [], L = m.light;
  const e = issue('exposure');
  if (e) { const stops = clamp(-L.evMid * 0.7, -1.5, 1.5); out.push({ id: 'exposure', label: stops > 0 ? 'Brighten' : 'Darken', extra: stops, amount: 1, why: `The picture sits ${Math.abs(L.evMid).toFixed(1)} stops ${L.evMid < 0 ? 'below' : 'above'} middle grey. This moves it ${Math.abs(stops).toFixed(1)} stop${Math.abs(stops) === 1 ? '' : 's'} ${stops > 0 ? 'up' : 'down'}.` }); }
  if (issue('clipHi')) out.push({ id: 'highlights', amount: 0.7, why: `${Math.round(L.clipHi * 100)}% of the picture is pure white. This pulls the brightest tones down, but pixels already pure white cannot be brought back.` });
  if ((issue('clipLo') || (L.fracDark > 0.45 && L.key !== 'low')) && !(e && L.evMid > 0)) out.push({ id: 'shadows', amount: 0.55, why: 'Opens up dark areas without touching the brights. Too much brings out noise.' });
  if (issue('haze')) out.push({ id: 'levels', amount: 0.8, why: 'The darkest tones are lifted, which flattens the picture. This sets a proper black and white point.' });
  else if (issue('contrast')) out.push({ id: 'contrast', amount: 0.55, why: 'The tones are bunched together. An S-curve adds punch to the middle.' });
  const f = issue('focus'); if (f && f.severity < 0.7 && m.sharp.acuity != null && (m.noise.sigma || 0) < 6) out.push({ id: 'sharpen', amount: 0.5, why: 'The edges are a little soft. Sharpening helps with mild softness but cannot rescue real blur or motion.' });
  if (m.colour.sat < 0.16 && !ev.findings.some((x) => x.id === 'saturation' && x.state === 'intent') && m.colour.harmony !== 'monochrome') out.push({ id: 'saturation', amount: 0.4, why: 'The colours are very muted. A small boost can bring them back if that is not the look you want.' });
  return out.map((s) => ({ ...s, label: s.label || EDITS[s.id].label }));
}
