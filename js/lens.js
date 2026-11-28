// Lens hints. Vignetting and colour fringing are read from the pixels (as estimates: a dark sky or a coloured
// object can imitate them). Distortion cannot be measured from one photo, so it comes from the focal length only.
import { luma, downscale, sobel, rgbToHsv } from './pixels.js';

export function vignette(img) {
  const s = downscale(img, 160), { w, h } = s, g = luma(s), box = (x0, y0, x1, y1) => { let t = 0, n = 0; for (let y = Math.floor(y0 * h); y < Math.ceil(y1 * h); y++) for (let x = Math.floor(x0 * w); x < Math.ceil(x1 * w); x++) { t += g[y * w + x]; n++; } return t / Math.max(n, 1); };
  const c = box(0.35, 0.35, 0.65, 0.65), k = [box(0, 0, 0.15, 0.15), box(0.85, 0, 1, 0.15), box(0, 0.85, 0.15, 1), box(0.85, 0.85, 1, 1)];
  const cm = k.reduce((a, b) => a + b, 0) / 4, stops = Math.log2(Math.max(c, 1) / Math.max(cm, 1)), spread = Math.max(...k) / Math.max(Math.min(...k), 1);
  return { stops, symmetric: spread < 1.3, likely: stops >= 0.6 && spread < 1.3 && c > 40 };
}

/** Pixels on a hard edge that are strongly coloured while both sides of the edge are nearly neutral. Real fringes look like that; coloured objects do not. */
export function fringing(img) {
  const s = downscale(img, 1000), { w, h, data } = s, g = luma(s), { mag, gx, gy } = sobel(g, w, h), sat = (x, y) => { const j = (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4; return rgbToHsv(data[j], data[j + 1], data[j + 2])[1]; };
  let edges = 0, fringe = 0;
  for (let y = 6; y < h - 6; y += 1) for (let x = 6; x < w - 6; x += 1) {
    const i = y * w + x; if (mag[i] < 260) continue; edges++;
    const m = mag[i] || 1, dx = Math.round((gx[i] / m) * 6), dy = Math.round((gy[i] / m) * 6);
    if (sat(x + dx, y + dy) < 0.16 && sat(x - dx, y - dy) < 0.16 && sat(x, y) > 0.32) fringe++;
  }
  const share = edges ? fringe / edges : 0; return { edges, fringe, share, likely: edges >= 80 && fringe >= 40 && share > 0.1 };
}

export function distortionHint(settings) {
  const f = settings && (settings.focal35 || settings.focal); if (!f) return null;
  if (f <= 20) return `At ${Math.round(f)} mm equivalent a lens usually bends straight lines near the edges and stretches things at the corners. Keep the horizon in the middle third, keep important faces away from the edges, and use the lens-correction profile when you edit.`;
  if (f <= 28) return `At ${Math.round(f)} mm equivalent some edge stretch is normal. Keep people away from the corners and watch the verticals.`;
  return null;
}
