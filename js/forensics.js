// Hints that a picture may have been edited. None of these prove anything: they show where to look closer.
// cloneRegions, noiseBlocks, metadataFlags and sidecarXmp are pure and tested in node; errorLevel needs a browser.

const EDITORS = /photoshop|lightroom|gimp|affinity|snapseed|pixelmator|canva|picsart|capture one|darktable|luminar|facetune|meitu|paint\.net|photopea/i;

/** Things about the file itself that are worth knowing. d is the result of parseExif (or null). */
export function metadataFlags(bytes, d, name = '') {
  const out = [], text = new TextDecoder('latin1').decode(bytes.subarray(0, 4e6));
  if (!d) out.push({ level: 'note', text: 'No camera data. Screenshots, chat apps and many websites remove it, so this alone says little.' });
  if (d?.software && EDITORS.test(d.software)) out.push({ level: 'look', text: `The file says it was last saved by ${d.software}.` });
  const history = /photoshop:|xmpMM:History|GIMP:|crs:Version/.exec(text);
  if (history) out.push({ level: 'look', text: 'Editing history from an image editor is stored in the file.' });
  if (/c2pa|contentauth/i.test(text)) out.push({ level: 'note', text: 'The file carries Content Credentials. A C2PA checker can show who made or changed it.' });
  if (/trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia/.test(text)) out.push({ level: 'look', text: 'The file is labelled as made or changed with generative AI.' });
  const stamp = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/, at = (s) => { const m = stamp.exec(s || ''); return m ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]) : null; };
  const taken = at(d?.date), saved = at(d?.modified);
  if (taken && saved && saved - taken > 120000) out.push({ level: 'look', text: 'It was saved again some time after it was taken.' });
  if (d && !d.camera && /\.jpe?g$/i.test(name)) out.push({ level: 'note', text: 'No camera make or model is recorded.' });
  if (!out.some((f) => f.level === 'look')) out.push({ level: 'ok', text: 'Nothing in the file details points to editing. Details can be removed or rewritten, so this is weak evidence.' });
  return out;
}

/**
 * Looks for one patch copied and pasted elsewhere in the same picture. Textured 16px blocks are matched exactly enough
 * (mean-removed, coarsely quantised 4x4 cell averages, then a pixel comparison) and only counted when many of them
 * moved by the same offset.
 */
export function cloneRegions(gray, w, h, { step = 4, minShift = 24, minBlocks = 12 } = {}) {
  const B = 16, blocks = new Map(), feat = new Float32Array(16);
  const difference = (ax, ay, bx, by) => { let s = 0; for (let y = 0; y < B; y += 2) for (let x = 0; x < B; x += 2) s += Math.abs(gray[(ay + y) * w + ax + x] - gray[(by + y) * w + bx + x]); return s / 64; };
  const shifts = new Map();
  for (let y = 0; y + B <= h; y++) for (let x = 0; x + B <= w; x++) {
    // every pixel position is a candidate, but only those on the grid are remembered
    const onGrid = x % step === 0 && y % step === 0;
    let mean = 0, sq = 0;
    for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
      let s = 0; for (let j = 0; j < 4; j += 2) for (let i = 0; i < 4; i += 2) s += gray[(y + cy * 4 + j) * w + x + cx * 4 + i];
      const v = s / 4; feat[cy * 4 + cx] = v; mean += v; sq += v * v;
    }
    mean /= 16; if (sq / 16 - mean * mean < 80) continue; // flat areas match everything
    let key = ''; for (let i = 0; i < 16; i++) key += `${Math.round((feat[i] - mean) / 6)},`;
    const found = blocks.get(key);
    if (found) for (let i = 0; i < found.length; i++) {
      const [px, py] = found[i], dx = x - px, dy = y - py;
      if (Math.hypot(dx, dy) < minShift || difference(x, y, px, py) > 3) continue;
      const id = `${dx},${dy}`, list = shifts.get(id) || [];
      if (!list.length) shifts.set(id, list);
      list.push({ ax: px, ay: py, bx: x, by: y });
    }
    if (onGrid) { if (!found) blocks.set(key, [[x, y]]); else if (found.length < 6) found.push([x, y]); }
  }
  // Keep matches that are spread over an area, thinned to one per 8px cell.
  const groups = [...shifts.values()].map((list) => [...new Map(list.map((m) => [`${m.bx >> 3},${m.by >> 3}`, m])).values()]).filter((l) => l.length >= minBlocks).sort((a, b) => b.length - a.length);
  const box = (list, kx, ky) => { const xs = list.map((m) => m[kx]), ys = list.map((m) => m[ky]); return { x: Math.min(...xs) / w, y: Math.min(...ys) / h, w: (Math.max(...xs) - Math.min(...xs) + B) / w, h: (Math.max(...ys) - Math.min(...ys) + B) / h }; };
  return groups.slice(0, 3).map((l) => ({ blocks: l.length, from: box(l, 'ax', 'ay'), to: box(l, 'bx', 'by') }));
}

/** Grain strength per block, so a pasted area with different grain stands out. */
export function noiseBlocks(gray, w, h, size = 16) {
  const cols = Math.floor(w / size), rows = Math.floor(h / size), v = new Float32Array(cols * rows);
  for (let by = 0; by < rows; by++) for (let bx = 0; bx < cols; bx++) {
    const d = [];
    for (let y = by * size + 1; y < (by + 1) * size - 1; y++) for (let x = bx * size + 1; x < (bx + 1) * size - 1; x++) {
      const i = y * w + x; d.push(Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w]));
    }
    // the median ignores the few strong edges that would otherwise swamp the grain
    d.sort((a, b) => a - b); v[by * cols + bx] = d[d.length >> 1];
  }
  return { cols, rows, v };
}

/* in-place radix-2 FFT of one line */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len;
    for (let k = 0; k < len / 2; k++) {
      const wr = Math.cos(a * k), wi = Math.sin(a * k);
      for (let i = k; i < n; i += len) { const j = i + len / 2, r = re[j] * wr - im[j] * wi, m = re[j] * wi + im[j] * wr; re[j] = re[i] - r; im[j] = im[i] - m; re[i] += r; im[i] += m; }
    }
  }
}

/**
 * Log-scaled 2D spectrum of an n by n square (n a power of two), 0..255 with slow changes in the middle. Regular
 * patterns such as moire or a printing screen show as bright dots away from the centre.
 */
export function spectrum(gray, n) {
  const re = new Float64Array(n * n), im = new Float64Array(n * n), r = new Float64Array(n), i = new Float64Array(n);
  let mean = 0; for (let k = 0; k < n * n; k++) mean += gray[k]; mean /= n * n;
  // a soft window stops the picture's edges drawing a bright cross through the middle
  const hann = Float64Array.from({ length: n }, (_, k) => 0.5 - 0.5 * Math.cos(2 * Math.PI * k / (n - 1)));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) re[y * n + x] = (gray[y * n + x] - mean) * hann[x] * hann[y];
  for (let y = 0; y < n; y++) { for (let x = 0; x < n; x++) { r[x] = re[y * n + x]; i[x] = 0; } fft(r, i); for (let x = 0; x < n; x++) { re[y * n + x] = r[x]; im[y * n + x] = i[x]; } }
  for (let x = 0; x < n; x++) { for (let y = 0; y < n; y++) { r[y] = re[y * n + x]; i[y] = im[y * n + x]; } fft(r, i); for (let y = 0; y < n; y++) { re[y * n + x] = r[y]; im[y * n + x] = i[y]; } }
  const out = new Float32Array(n * n); let top = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = Math.log1p(Math.hypot(re[y * n + x], im[y * n + x])); out[((y + n / 2) % n) * n + ((x + n / 2) % n)] = v; if (v > top) top = v; }
  for (let k = 0; k < out.length; k++) out[k] = (out[k] / (top || 1)) * 255;
  return out;
}

export const VIEWS = [['r', 'Red channel'], ['g', 'Green channel'], ['b', 'Blue channel'], ['luma', 'Brightness'], ['cb', 'Blue-yellow (Cb)'], ['cr', 'Red-green (Cr)'], ...[7, 6, 5, 4, 3, 2, 1, 0].map((k) => [`bit${k}`, `Bit ${k} of brightness`])];
/** One channel or one bit of a pixel, as a grey level. */
export function channelValue(view, r, g, b) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  if (view === 'r') return r; if (view === 'g') return g; if (view === 'b') return b; if (view === 'luma') return y;
  if (view === 'cb') return 128 - 0.1687 * r - 0.3313 * g + 0.5 * b;
  if (view === 'cr') return 128 + 0.5 * r - 0.4187 * g - 0.0813 * b;
  return (Math.round(y) >> +view.slice(3)) & 1 ? 255 : 0;
}

/** sRGB to CIE L*a*b* (D65). */
export function rgbToLab(r, g, b) {
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const R = lin(r), G = lin(g), B = lin(b), f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389 / 27 + 16) / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Error level analysis: save again as JPEG and show how much each pixel changed. */
export async function errorLevel(canvas, quality = 0.9, gain = 18) {
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
  const again = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  const a = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  g.drawImage(again, 0, 0); again.close();
  const b = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < a.length; i += 4) { for (let k = 0; k < 3; k++) b.data[i + k] = Math.abs(a[i + k] - b.data[i + k]) * gain; b.data[i + 3] = 255; }
  g.putImageData(b, 0, 0);
  return c;
}

const xml = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
/** An XMP sidecar that Lightroom and darktable read: star rating, colour label and keywords. */
export function sidecarXmp({ rating = 0, label = '', keywords = [] } = {}) {
  return `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmp:Rating="${rating | 0}"${label ? ` xmp:Label="${xml(label)}"` : ''}>
   <dc:subject><rdf:Bag>${keywords.map((k) => `<rdf:li>${xml(k)}</rdf:li>`).join('')}</rdf:Bag></dc:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>
`;
}
