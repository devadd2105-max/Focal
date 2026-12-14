// Draws the coach's marks on top of the photo. Everything is in 0..1 image coordinates.
const CYAN = '#6ca6d9', AMBER = '#d6a45f', RED = '#ff6b7d', BLUE = '#b4c8ff';

function maskCanvas(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), d = x.createImageData(w, h); paint(d.data); x.putImageData(d, 0, 0); return c;
}

/** Clip mask: highlights red, shadows blue, from a small RGBA copy of the photo. */
export function zebraCanvas(work) {
  const { w, h, data } = work;
  return maskCanvas(w, h, (o) => {
    for (let i = 0, j = 0; i < w * h; i++, j += 4) {
      const L = 0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2];
      if (L >= 250) { o[j] = 255; o[j + 1] = 60; o[j + 2] = 90; o[j + 3] = (Math.floor(i / w) + (i % w)) % 6 < 3 ? 210 : 70; }
      else if (L <= 5) { o[j] = 90; o[j + 1] = 130; o[j + 2] = 255; o[j + 3] = (Math.floor(i / w) + (i % w)) % 6 < 3 ? 210 : 70; }
    }
  });
}
export function focusCanvas(m) {
  const { w, h, mask } = m.focus;
  return maskCanvas(w, h, (o) => { for (let i = 0; i < mask.length; i++) if (mask[i]) { const j = i * 4; o[j] = 95; o[j + 1] = 212; o[j + 2] = 196; o[j + 3] = 235; } });
}

/** Sharpness map: every tile of the photo coloured from soft (red) through amber to sharp (blue). */
export function heatCanvas(m) {
  const T = m.sharp.T, t = m.sharp.tiles, top = Math.max(m.sharp.p90, 1e-3);
  return maskCanvas(T, T, (o) => {
    for (let i = 0; i < T * T; i++) {
      const v = Math.min(1, t[i] / top), j = i * 4, c = v < 0.5 ? [255, 107, 125, 0.5 + (0.5 - v)] : v < 0.8 ? [255, 184, 74, 0.55] : [108, 166, 217, 0.5];
      o[j] = c[0]; o[j + 1] = c[1]; o[j + 2] = c[2]; o[j + 3] = Math.round(Math.min(c[3], 0.78) * 255 * (v < 0.04 ? 0.5 : 0.62));
    }
  });
}

function line(g, x0, y0, x1, y1) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
function tag(g, text, x, y, color, W, H) {
  g.font = '700 13px ui-sans-serif, system-ui, sans-serif';
  const pad = 6, tw = g.measureText(text).width + pad * 2, th = 22;
  const bx = Math.max(4, Math.min(W - tw - 4, x)), by = Math.max(4, Math.min(H - th - 4, y));
  g.fillStyle = 'rgba(16,17,19,.88)'; g.beginPath(); g.roundRect ? g.roundRect(bx, by, tw, th, 6) : g.rect(bx, by, tw, th); g.fill();
  g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, bx + pad, by + th / 2 + 0.5);
}

/**
 * state: { grid, subject, lines, horizon, focus, zebra, space, crop }
 * assets: { zebra, focus } cached canvases
 */
export function draw(canvas, m, ev, state, assets) {
  const cssW = canvas.clientWidth || canvas.width, cssH = canvas.clientHeight || canvas.height, dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
  const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, cssW, cssH);
  const W = cssW, H = cssH, X = (v) => v * W, Y = (v) => v * H;
  g.lineCap = 'round'; g.lineJoin = 'round';

  if (state.space && m.space.largest > 0.03) {
    const s = m.space; g.fillStyle = 'rgba(157,184,255,.18)'; g.strokeStyle = BLUE; g.lineWidth = 2; g.setLineDash([7, 5]);
    g.fillRect(X(s.x0), Y(s.y0), X(s.x1 - s.x0), Y(s.y1 - s.y0)); g.strokeRect(X(s.x0), Y(s.y0), X(s.x1 - s.x0), Y(s.y1 - s.y0)); g.setLineDash([]);
    tag(g, `Empty space ${Math.round(s.largest * 100)}%`, X(s.x0) + 6, Y(s.y0) + 6, BLUE, W, H);
  }
  if (state.zebra && assets.zebra) { g.imageSmoothingEnabled = false; g.drawImage(assets.zebra, 0, 0, W, H); g.imageSmoothingEnabled = true; }
  if (state.focus && assets.focus) { g.imageSmoothingEnabled = false; g.drawImage(assets.focus, 0, 0, W, H); g.imageSmoothingEnabled = true; }

  if (state.heat && assets.heat) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(assets.heat, 0, 0, W, H); }
  if (state.dust && assets.dust) {
    g.strokeStyle = AMBER; g.lineWidth = 2.5; g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 3;
    for (const d of assets.dust.spots) { g.beginPath(); g.arc(X(d.x), Y(d.y), Math.max(10, X(d.r) * 2.4), 0, 7); g.stroke(); }
    g.shadowBlur = 0; if (assets.dust.spots[0]) tag(g, `${assets.dust.count} possible dust spot${assets.dust.count === 1 ? '' : 's'}`, 10, 10, AMBER, W, H);
  }

  const grid = state.grid;
  if (grid && grid !== 'off') {
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,.72)'; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 2;
    const cuts = grid === 'thirds' ? [1 / 3, 2 / 3] : grid === 'golden' ? [0.382, 0.618] : [];
    for (const c of cuts) { line(g, X(c), 0, X(c), H); line(g, 0, Y(c), W, Y(c)); }
    if (grid === 'diagonals') { line(g, 0, 0, W, H); line(g, W, 0, 0, H); }
    if (grid === 'axis') { g.setLineDash([8, 6]); line(g, X(0.5), 0, X(0.5), H); g.setLineDash([]); }
    if (cuts.length) { g.fillStyle = CYAN; g.shadowBlur = 0; for (const a of cuts) for (const b of cuts) { g.beginPath(); g.arc(X(a), Y(b), 4.5, 0, 7); g.fill(); } }
    g.shadowBlur = 0;
  }
  if (state.lines) {
    g.lineWidth = 2.5; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 3;
    m.lines.list.slice(0, 8).forEach((l, i) => { g.strokeStyle = i < 3 ? AMBER : 'rgba(255,184,74,.55)'; line(g, X(l.x0), Y(l.y0), X(l.x1), Y(l.y1)); });
    const vp = m.lines.vanishing;
    if (vp) { g.shadowBlur = 0; g.strokeStyle = RED; g.lineWidth = 2.5; const x = Math.max(10, Math.min(W - 10, X(vp.x))), y = Math.max(10, Math.min(H - 10, Y(vp.y))); g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke(); line(g, x - 15, y, x + 15, y); line(g, x, y - 15, x, y + 15); tag(g, 'Vanishing point', x + 14, y - 11, RED, W, H); }
    g.shadowBlur = 0;
  }
  if (state.horizon && m.lines.horizon) {
    const hz = m.lines.horizon, a = hz.angle, ok = Math.abs(a) < 0.6;
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 3; g.lineWidth = 3; g.strokeStyle = ok ? CYAN : AMBER; line(g, X(hz.x0), Y(hz.y0), X(hz.x1), Y(hz.y1));
    if (!ok) { const my = (hz.y0 + hz.y1) / 2; g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.5; g.setLineDash([6, 6]); line(g, 0, Y(my), W, Y(my)); g.setLineDash([]); }
    g.shadowBlur = 0; tag(g, ok ? 'Level' : `${Math.abs(a).toFixed(1)}° ${a > 0 ? 'clockwise' : 'anticlockwise'}`, X(hz.x0) + 8, Y(Math.min(hz.y0, hz.y1)) - 30, ok ? CYAN : AMBER, W, H);
  }
  if (state.seen && assets.vision) {
    const v = assets.vision; g.lineWidth = 2; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 3;
    for (const t of v.objects.filter((t) => t.score >= 0.33 && !(t.label === 'person' && v.faces.length))) {
      g.strokeStyle = BLUE; g.setLineDash([6, 4]); g.strokeRect(X(t.x), Y(t.y), X(t.w), Y(t.h)); g.setLineDash([]); tag(g, t.label, X(t.x) + 4, Y(t.y) + 4, BLUE, W, H);
    }
    const people = m.people?.faces || [];
    v.faces.forEach((f, i) => {
      const p = people[i], shut = p?.closed;
      g.strokeStyle = shut ? AMBER : CYAN; g.strokeRect(X(f.x), Y(f.y), X(f.w), Y(f.h));
      for (const e of f.eyes) { g.beginPath(); g.ellipse(X(e.x), Y(e.y), Math.max(4, X(e.size) * 0.7), Math.max(3, X(e.size) * 0.45), 0, 0, 7); g.stroke(); }
      if (shut) tag(g, 'Eyes closed?', X(f.x), Y(f.y) - 26, AMBER, W, H);
    });
    g.shadowBlur = 0;
  }
  if (state.subject && m.subject) {
    const s = m.subject; g.shadowBlur = 0; g.lineWidth = 2.5; g.strokeStyle = CYAN; g.setLineDash([]);
    const x = X(s.x0), y = Y(s.y0), w = X(s.x1 - s.x0), h = Y(s.y1 - s.y0), c = Math.min(18, w / 3, h / 3);
    for (const [px, py, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { g.beginPath(); g.moveTo(px + dx * c, py); g.lineTo(px, py); g.lineTo(px, py + dy * c); g.stroke(); }
    g.fillStyle = CYAN; g.beginPath(); g.arc(X(s.cx), Y(s.cy), 4, 0, 7); g.fill();
    tag(g, s.label ? `Main subject: ${s.label}` : 'Main subject (estimate)', x, y - 28, CYAN, W, H);
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(108,166,217,.55)'; g.setLineDash([4, 4]);
    for (const b of m.blobs.slice(1, 4)) g.strokeRect(X(b.x0), Y(b.y0), X(b.x1 - b.x0), Y(b.y1 - b.y0)); g.setLineDash([]);
  }
  if (state.crop) {
    const r = state.crop; g.fillStyle = 'rgba(12,13,15,.62)';
    g.fillRect(0, 0, W, Y(r.y)); g.fillRect(0, Y(r.y + r.h), W, H - Y(r.y + r.h)); g.fillRect(0, Y(r.y), X(r.x), Y(r.h)); g.fillRect(X(r.x + r.w), Y(r.y), W - X(r.x + r.w), Y(r.h));
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(X(r.x), Y(r.y), X(r.w), Y(r.h));
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,.5)';
    for (const c of [1 / 3, 2 / 3]) { line(g, X(r.x + r.w * c), Y(r.y), X(r.x + r.w * c), Y(r.y + r.h)); line(g, X(r.x), Y(r.y + r.h * c), X(r.x + r.w), Y(r.y + r.h * c)); }
  }
}

/** Histogram with shaded clipping zones. */
/* red, green and blue spread of the picture, from a small copy of it */
function channelBins(source) {
  const c = document.createElement('canvas'); c.width = 160; c.height = Math.max(1, Math.round(160 * source.height / source.width));
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(source, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data, bins = [new Float32Array(64), new Float32Array(64), new Float32Array(64)];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) bins[k][d[i + k] >> 2] += 4 / d.length;
  return bins;
}
export function drawHist(canvas, L, source) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), W = canvas.clientWidth || 240, H = canvas.clientHeight || 72;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const bins = L.hist, max = Math.max(...bins.map((v) => Math.sqrt(v))) || 1;
  // one smooth curve through the square-rooted counts
  const curve = (values, top) => { const pts = Array.from(values, (v, i) => [(i / (values.length - 1)) * W, H - (Math.min(1, Math.sqrt(v) / top)) * (H - 5)]); g.beginPath(); g.moveTo(0, pts[0][1]); for (let i = 1; i < pts.length; i++) { const [px, py] = pts[i - 1], [x, y] = pts[i]; g.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2); } g.lineTo(W, pts.at(-1)[1]); };
  curve(bins, max); g.lineTo(W, H); g.lineTo(0, H); g.closePath();
  const shade = g.createLinearGradient(0, 0, 0, H); shade.addColorStop(0, 'rgba(236,236,232,.7)'); shade.addColorStop(1, 'rgba(236,236,232,.12)'); g.fillStyle = shade; g.fill();
  if (source) { g.lineWidth = 1; ['rgba(255,96,90,.85)', 'rgba(96,214,128,.8)', 'rgba(105,160,255,.85)'].forEach((colour, k) => { const b = channelBins(source)[k]; g.strokeStyle = colour; curve(b, Math.sqrt(Math.max(...b)) || 1); g.stroke(); }); }
  // ticks for pure black and pure white, and a dashed line at middle grey
  g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(0, H - 6, 1, 6); g.fillRect(W - 1, H - 6, 1, 6);
  const mid = Math.pow(0.18, 1 / 2.2); g.strokeStyle = 'rgba(108,166,217,.9)'; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(W * mid, 0); g.lineTo(W * mid, H); g.stroke(); g.setLineDash([]);
  if (L.clipHi > 0.01) { g.fillStyle = '#ff6b7d'; g.fillRect(W - 4, 0, 4, 4); }
  if (L.clipLo > 0.04) { g.fillStyle = '#b4c8ff'; g.fillRect(0, 0, 4, 4); }
}
