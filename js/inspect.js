// The Inspect tab: a colour scope and the edit-detection views from forensics.js.
import { cloneRegions, noiseBlocks, errorLevel, metadataFlags, spectrum, channelValue, rgbToLab, VIEWS } from './forensics.js';
import { parseExif } from './exif.js';

const fit = (src, max) => { const s = Math.min(1, max / Math.max(src.width, src.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(src.width * s)); c.height = Math.max(1, Math.round(src.height * s)); c.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, c.width, c.height); return c; };
const grayOf = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, g = new Float32Array(c.width * c.height); for (let i = 0; i < g.length; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; return g; };

/** Colour spread on a Cb/Cr plane. Distance from the middle is saturation; the line marks where skin usually falls. */
export function vectorscope(canvas, size = 260) {
  const src = fit(canvas, 400), d = src.getContext('2d').getImageData(0, 0, src.width, src.height).data, out = document.createElement('canvas');
  out.width = out.height = size; const g = out.getContext('2d'), mid = size / 2;
  g.fillStyle = '#05060a'; g.fillRect(0, 0, size, size);
  g.strokeStyle = '#2b3550'; g.beginPath(); g.arc(mid, mid, mid - 4, 0, 7); g.moveTo(mid, 4); g.lineTo(mid, size - 4); g.moveTo(4, mid); g.lineTo(size - 4, mid); g.stroke();
  const skin = 123 * Math.PI / 180; g.strokeStyle = '#ffb84a'; g.beginPath(); g.moveTo(mid, mid); g.lineTo(mid + Math.cos(skin) * (mid - 6), mid - Math.sin(skin) * (mid - 6)); g.stroke();
  g.globalAlpha = 0.25;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gr = d[i + 1], b = d[i + 2], cb = -0.1687 * r - 0.3313 * gr + 0.5 * b, cr = 0.5 * r - 0.4187 * gr - 0.0813 * b;
    g.fillStyle = `rgb(${r},${gr},${b})`; g.fillRect(mid + cb * (size / 256) - 1, mid - cr * (size / 256) - 1, 2, 2);
  }
  return out;
}

const greyCanvas = (w, h, value) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), d = g.createImageData(w, h); for (let k = 0; k < w * h; k++) { const v = value(k); d.data[k * 4] = d.data[k * 4 + 1] = d.data[k * 4 + 2] = v; d.data[k * 4 + 3] = 255; } g.putImageData(d, 0, 0); return c; };

/** The photo with a magnifier: point at it, or tap, to read the exact colour. */
function pixelTool(box, canvas) {
  const view = fit(canvas, 640), data = view.getContext('2d').getImageData(0, 0, view.width, view.height).data;
  const zoom = document.createElement('canvas'), read = document.createElement('p'); zoom.width = zoom.height = 132; zoom.className = 'zoom'; read.className = 'readpx srcnote'; read.textContent = 'Point at the photo, or tap it. Arrow keys move one pixel.';
  view.tabIndex = 0; view.setAttribute('aria-label', 'Photo for reading pixel colours');
  const z = zoom.getContext('2d'); let x = view.width >> 1, y = view.height >> 1;
  const show = () => {
    z.imageSmoothingEnabled = false; z.clearRect(0, 0, 132, 132); z.drawImage(view, x - 5, y - 5, 11, 11, 0, 0, 132, 132); z.strokeStyle = '#fff'; z.strokeRect(60, 60, 12, 12);
    const i = (y * view.width + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2], lab = rgbToLab(r, g, b).map((v) => Math.round(v));
    read.textContent = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')} · RGB ${r}, ${g}, ${b} · Lab ${lab.join(', ')} · brightness ${Math.round(0.299 * r + 0.587 * g + 0.114 * b)}`;
  };
  const at = (e) => { const q = view.getBoundingClientRect(); x = Math.max(0, Math.min(view.width - 1, Math.floor((e.clientX - q.left) * view.width / q.width))); y = Math.max(0, Math.min(view.height - 1, Math.floor((e.clientY - q.top) * view.height / q.height))); show(); };
  view.addEventListener('pointermove', at); view.addEventListener('pointerdown', at);
  view.addEventListener('keydown', (e) => { const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!step) return; e.preventDefault(); e.stopPropagation(); x = Math.max(0, Math.min(view.width - 1, x + step[0])); y = Math.max(0, Math.min(view.height - 1, y + step[1])); show(); });
  box.append(view, zoom, read);
}

function channelTool(box, canvas) {
  const view = fit(canvas, 640), d = view.getContext('2d').getImageData(0, 0, view.width, view.height).data, select = box.querySelector('select'), out = box.querySelector('.f-chan');
  const draw = () => { const v = select.value; if (!v) return out.replaceChildren(); out.replaceChildren(greyCanvas(view.width, view.height, (k) => channelValue(v, d[k * 4], d[k * 4 + 1], d[k * 4 + 2]))); };
  select.addEventListener('change', draw);
}

/** Spectrum of a square cut from the middle at full resolution, so fine patterns are not smoothed away. */
function spectrumView(canvas) {
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true });
  const side = Math.min(canvas.width, canvas.height, n);
  g.drawImage(canvas, (canvas.width - side) / 2, (canvas.height - side) / 2, side, side, 0, 0, n, n);
  const s = spectrum(grayOf(c), n);
  return greyCanvas(n, n, (k) => s[k]);
}

export function renderInspect(el, { canvas, file, palette, harmony, esc, token, stale }) {
  el.innerHTML = `<div class="setcard"><h4>Colour scope</h4><div class="scope"></div><p class="srcnote">Further from the middle means more saturated. Skin tones of every shade usually sit near the orange line.</p>
      <div class="swatches">${palette.map((p) => `<span class="swatch"><i style="background:${p.hex}"></i>${p.hex} · ${Math.round(p.share * 100)}%</span>`).join('')}</div>${harmony ? `<p class="srcnote">Harmony: ${esc(harmony)}.</p>` : ''}</div>
    <div class="setcard"><h4>Pixel inspector</h4><div class="pix"></div></div>
    <div class="setcard chan"><h4>Channels and patterns</h4><label class="sel"><span>View</span><select><option value="">Choose a view</option>${VIEWS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label><div class="f-chan forensic"></div>
      <button type="button" class="btn ghost small" data-spectrum>Show frequency spectrum</button><div class="f-fft forensic" aria-live="polite"></div></div>
    <div class="setcard"><h4>Has it been edited?</h4><p class="srcnote">These are hints, not proof. Sharp edges, text and resaving can all look odd in an honest photo.</p><button type="button" class="btn small" data-check>Run the checks</button><div class="forensic f-results" aria-live="polite"></div></div>`;
  const scope = vectorscope(canvas); scope.setAttribute('role', 'img'); scope.setAttribute('aria-label', 'Colour spread of the photo'); el.querySelector('.scope').append(scope);
  pixelTool(el.querySelector('.pix'), canvas); channelTool(el.querySelector('.chan'), canvas);
  el.querySelector('[data-spectrum]').addEventListener('click', (e) => { e.target.disabled = true; const out = el.querySelector('.f-fft'); out.replaceChildren(spectrumView(canvas)); out.insertAdjacentHTML('beforeend', '<p class="srcnote">The centre holds slow changes and the edges fine detail. Separate bright dots away from the centre mean a repeating pattern, such as moiré, a printing screen or banding.</p>'); });
  el.querySelector('[data-check]').addEventListener('click', async (e) => {
    const box = el.querySelector('.f-results'); e.target.disabled = true; box.innerHTML = '<p class="srcnote">Checking…</p>'; await new Promise((r) => setTimeout(r, 30));
    try {
      const view = fit(canvas, 640), gray = grayOf(view), clones = cloneRegions(gray, view.width, view.height);
      const bytes = file ? new Uint8Array(await file.slice(0, 8e6).arrayBuffer()) : null;
      const flags = bytes ? metadataFlags(bytes, parseExif(bytes), file.name) : [{ level: 'note', text: 'This is a sample or an edited copy, so there is no original file to read.' }];
      const marked = fit(view, 640), m = marked.getContext('2d');
      clones.forEach((c) => [['from', '#ffb84a'], ['to', '#ff6b7d']].forEach(([k, colour]) => { m.strokeStyle = colour; m.lineWidth = 3; m.strokeRect(c[k].x * view.width, c[k].y * view.height, c[k].w * view.width, c[k].h * view.height); }));
      const ela = await errorLevel(fit(canvas, 1600));
      const n = noiseBlocks(gray, view.width, view.height), top = [...n.v].sort((a, b) => a - b)[Math.floor(n.v.length * 0.98)] || 1, noise = fit(view, 640), k = noise.getContext('2d');
      n.v.forEach((v, i) => { const t = Math.min(1, v / top); k.fillStyle = `rgba(${Math.round(255 * t)},${Math.round(90 + 80 * t)},${Math.round(255 * (1 - t))},.75)`; k.fillRect((i % n.cols) * 16, Math.floor(i / n.cols) * 16, 16, 16); });
      if (stale(token)) return;
      box.innerHTML = `<h5>File details</h5><ul class="plain">${flags.map((f) => `<li class="f-${f.level}">${esc(f.text)}</li>`).join('')}</ul>
        <h5>Copied patches</h5><p class="srcnote">${clones.length ? 'Areas that match each other closely are boxed. Repeating things such as windows or tiles also do this.' : 'No copied patch found. Resized, rotated or blended copies are missed.'}</p><div class="f-clone"></div>
        <h5>Error levels</h5><p class="srcnote">The photo saved again as JPEG, with the change brightened. A pasted area can glow differently from surfaces like it around it.</p><div class="f-ela"></div>
        <h5>Grain</h5><p class="srcnote">Blue is smooth, orange is grainy. Look for a patch that does not fit its surroundings.</p><div class="f-noise"></div>`;
      if (clones.length) box.querySelector('.f-clone').append(marked);
      box.querySelector('.f-ela').append(ela); box.querySelector('.f-noise').append(noise);
    } catch (err) { console.warn(err); box.innerHTML = '<p class="srcnote warn">The checks could not run on this photo.</p>'; e.target.disabled = false; }
  });
}
