import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/analyze.js';
import { evaluate } from '../js/checks.js';
import { cropForRatio, RATIOS } from '../js/crops.js';
import { dustSpots, whiteBalance, applyGains, simulateCB, cbSeparation, dHash, hamming, rankSeries, compareShots, embeddedJpeg, isHeic, RAW_EXT } from '../js/extras.js';
import * as hist from '../js/history.js';
import { landscape, minimal, symmetric, blurImg, grade, render, addNoise } from '../js/scenes.js';

const sky = (spots = []) => render(640, 420, (u, v) => {
  const base = 190 - 40 * v; let c = base;
  for (const [x, y, r] of spots) if (Math.hypot((u - x) * 640, (v - y) * 420) <= r) c -= 34;
  return [c * 0.8, c * 0.9, c];
});
const memStore = () => { const d = {}; return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = String(v); } }; };

/* ------------------------------------------------------------------- dust */
test('dust: dark round blobs in smooth sky are found, a clean sky is not flagged', () => {
  const dusty = dustSpots(sky([[0.2, 0.25, 6], [0.55, 0.4, 8], [0.8, 0.7, 5], [0.35, 0.8, 7]]));
  assert.ok(dusty.usable); assert.ok(dusty.count >= 3 && dusty.count <= 5, `found ${dusty.count}`);
  assert.equal(dustSpots(sky()).count, 0);
});
test('dust: a textured scene is not reported as dusty', () => {
  const d = dustSpots(addNoise(landscape({}), 18));
  assert.ok(d.count <= 2, `found ${d.count} in a textured scene`);
});
test('dust: refuses to judge when there is no smooth area', () => {
  const busy = render(400, 300, (u, v) => { const c = 128 + 90 * Math.sin(u * 220) * Math.sin(v * 190); return [c, c, c]; });
  assert.equal(dustSpots(busy).usable, false);
});

/* ---------------------------------------------------------- white balance */
test('white balance: a warm cast gets gains that cool it, a neutral photo needs none', () => {
  const warm = whiteBalance(analyze(grade(landscape({}), [1.8, 1, 0.4], 1)));
  assert.equal(warm.neutral, false); assert.ok(warm.gains.r < warm.gains.b); assert.match(warm.summary, /warm/);
  assert.equal(whiteBalance(analyze(landscape({}))).neutral, true);
});
test('white balance: applying the gains reduces the measured cast', () => {
  const img = grade(landscape({}), [1.8, 1, 0.4], 1), before = analyze(img).colour.warm, w = whiteBalance(analyze(img));
  const after = analyze(applyGains(img, w.gains)).colour.warm;
  assert.ok(Math.abs(after) < Math.abs(before) * 0.5, `${before} -> ${after}`);
});

/* ------------------------------------------------------- colour blindness */
test('colour-blind simulation: greys are unchanged, red and green converge for deuteranopia', () => {
  const grey = { w: 1, h: 1, data: new Uint8ClampedArray([128, 128, 128, 255]) }, g2 = simulateCB(grey, 'deutan').data;
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(g2[i] - 128) <= 3);
  const rg = { w: 2, h: 1, data: new Uint8ClampedArray([200, 60, 40, 255, 60, 150, 40, 255]) }, s = simulateCB(rg, 'deutan').data;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  assert.ok(dist(s.slice(0, 3), s.slice(4, 7)) < dist([200, 60, 40], [60, 150, 40]) * 0.6);
});
test('colour-blind check: a red subject on a green field blends, a bright one on dark does not', () => {
  const redOnGreen = render(200, 200, (u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.2 ? [190, 80, 40] : [90, 150, 40]));
  const box = { x0: 0.3, y0: 0.3, x1: 0.7, y1: 0.7 };
  assert.equal(cbSeparation(redOnGreen, box, 'deutan').blends, true);
  const lum = render(200, 200, (u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.2 ? [240, 240, 240] : [20, 20, 20]));
  assert.equal(cbSeparation(lum, box, 'deutan').blends, false);
});

/* --------------------------------------------------------------- ratios */
test('ratio crops have the exact shape, stay inside the frame and keep a small subject', () => {
  const m = analyze(minimal({ w: 480, h: 320 }));
  for (const r of RATIOS) {
    const c = cropForRatio(m, r.r), { x, y, w, h } = c.rect;
    assert.ok(x >= -1e-9 && y >= -1e-9 && x + w <= 1 + 1e-9 && y + h <= 1 + 1e-9, r.id);
    assert.ok(Math.abs((c.px.w / c.px.h) / r.r - 1) < 0.015, `${r.id} got ${c.px.w}x${c.px.h}`);
    assert.equal(c.keepsSubject, true, r.id);
    const s = m.subject; assert.ok(s.x0 >= x - 0.02 && s.x1 <= x + w + 0.02 && s.y0 >= y - 0.02 && s.y1 <= y + h + 0.02, `${r.id} cut the subject`);
  }
});

/* ------------------------------------------------- duplicates and series */
const item = (id, img, goals = []) => { const m = analyze(img); return { id, name: `p${id}.jpg`, m, ev: evaluate(m, { goals }), hash: dHash(img) }; };
test('dHash: near-identical frames are close, different scenes are far', () => {
  const L = landscape({}), a = dHash(L), c = dHash(symmetric({}));
  for (const twin of [blurImg(L, 3), grade(L, [1, 1, 1], 1.15), landscape({ w: 960, h: 640 })]) assert.ok(hamming(a, dHash(twin)) <= 6, `${hamming(a, dHash(twin))}`);
  assert.ok(hamming(a, c) > 15, `${hamming(a, c)}`);
});
test('series: a duplicate of the photo with id 0 is still recognised as a duplicate', () => {
  const R = rankSeries([item(0, landscape({})), item(1, blurImg(landscape({}), 2))]);
  assert.equal(R.dupes, 1); assert.equal(R.ranked.find((x) => x.id === 1).verdict, 'Near-duplicate');
});
test('series: ranks the sharp frame above its blurred twin, groups the twin as a duplicate, flags the blur', () => {
  const R = rankSeries([item(0, blurImg(landscape({}), 5)), item(1, landscape({})), item(2, symmetric({}))]);
  const by = Object.fromEntries(R.ranked.map((x) => [x.id, x]));
  assert.ok(by[1].rank < by[0].rank); assert.equal(by[0].dupOf, 1); assert.ok(by[0].flags.includes('Soft or blurry')); assert.equal(by[2].dupOf, undefined);
  assert.equal(R.best.id === 1 || R.best.id === 2, true); assert.equal(R.dupes, 1);
});

/* --------------------------------------------------------------- compare */
test('compare: explains why the straight, sharp shot beats the tilted, soft one', () => {
  const good = item(0, landscape({})), bad = item(1, blurImg(landscape({ angle: 5 }), 4));
  const r = compareShots(bad, good, 'A', 'B');
  assert.equal(r.winner, 'B'); assert.ok(r.delta >= 3); assert.ok(r.reasons.length >= 1); assert.match(r.reasons.join(' '), /A has|stronger/);
  assert.equal(compareShots(good, good).winner, null);
});

/* -------------------------------------------------------- RAW and HEIC */
function fakeJpeg(n, tag = 0x41) { // SOI, APP0, SOS header, n bytes of entropy data (no 0xFF), EOI
  const b = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 63, 0];
  for (let i = 0; i < n; i++) b.push(tag + (i % 5));
  b.push(0xff, 0xd9); return b;
}
test('RAW preview: pulls the biggest embedded JPEG out of a container and ignores small thumbnails', () => {
  const thumb = fakeJpeg(3000), big = fakeJpeg(60000, 0x50), pad = new Array(500).fill(7);
  const file = new Uint8Array([0x49, 0x49, 0x2a, 0, ...pad, ...thumb, ...pad, ...big, ...pad]);
  const got = embeddedJpeg(file);
  assert.ok(got); assert.equal(got.length, big.length); assert.equal(got[0], 0xff); assert.equal(got[got.length - 1], 0xd9);
  assert.equal(embeddedJpeg(new Uint8Array([...pad, ...thumb])), null);
});
test('file kinds are recognised', () => {
  assert.ok(RAW_EXT.test('IMG_0001.CR2') && RAW_EXT.test('x.dng') && !RAW_EXT.test('x.jpg'));
  const head = Uint8Array.from([0, 0, 0, 24, ...Buffer.from('ftypheic')]);
  assert.ok(isHeic('a', '', head) && isHeic('a.HEIC', '', null) && !isHeic('a.jpg', 'image/jpeg', Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])));
});

/* --------------------------------------------------------------- history */
const ev = (overall, ids = []) => ({ overall, scores: { light: 70, focus: 70, comp: 70, colour: 70, impact: 70 }, findings: ids.map((id) => ({ id, title: id === 'horizon' ? 'Tilted horizon' : id, state: 'issue' })) });
test('history: does nothing until switched on, then keeps entries and survives bad storage', () => {
  const s = memStore(); hist.record(s, 'a.jpg', ev(60)); assert.equal(hist.load(s).entries.length, 0);
  hist.setOn(s, true); hist.record(s, 'a.jpg', ev(60)); assert.equal(hist.load(s).entries.length, 1);
  s.setItem(hist.KEY, '{broken'); assert.deepEqual(hist.load(s), { on: false, entries: [] });
  assert.equal(hist.load({ getItem() { throw new Error('blocked'); } }).entries.length, 0);
});
test('history: reports a 60% drop in tilted horizons, and says when it has too little data', () => {
  const e = []; for (let i = 0; i < 10; i++) e.push({ t: i, name: 'x', overall: 60 + i, scores: {}, issues: i < 5 ? [['horizon', 'Tilted horizon']] : i === 7 ? [['horizon', 'Tilted horizon']] : [] });
  const t = hist.trends(e); assert.ok(t.ready); assert.equal(t.k, 5);
  const line = t.lines.find((l) => l.id === 'horizon'); assert.ok(line && line.kind === 'better'); assert.match(line.text, /down from 5 of the 5 before \(80% fewer\)/);
  assert.ok(t.overallDelta > 0);
  const few = hist.trends(e.slice(0, 4)); assert.equal(few.ready, false); assert.equal(few.need, 2);
  const worse = []; for (let i = 0; i < 8; i++) worse.push({ t: i, name: 'x', overall: 70, scores: {}, issues: i >= 4 ? [['focus', 'Soft']] : [] });
  assert.equal(hist.trends(worse).lines[0].kind, 'worse');
});
