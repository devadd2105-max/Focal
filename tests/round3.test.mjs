import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/analyze.js';
import { evaluate, TECH } from '../js/checks.js';
import { EDITS, applyEdit, suggestEdits } from '../js/edits.js';
import { vignette, fringing, distortionHint } from '../js/lens.js';
import { hasFaceDetector, detectFaces, portraitChecks, faceCrop, eyeDetail } from '../js/faces.js';
import { zipBytes, crc32 } from '../js/zip.js';
import { DRILLS, dailyDrill, gradeDrill } from '../js/drills.js';
import { LESSONS } from '../js/lessons.js';
import { CHECKLISTS } from '../js/checklists.js';
import { landscape, blurImg, grade, render, symmetric, silhouette } from '../js/scenes.js';

const mean = (img) => { let s = 0; for (let i = 0; i < img.data.length; i += 4) s += 0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2]; return s / (img.data.length / 4); };
const issues = (img) => evaluate(analyze(img)).findings.filter((f) => f.state === 'issue').map((f) => f.id);

/* ------------------------------------------------------------------ edits */
test('edits: every adjustment leaves the size alone, amount 0 changes nothing, and results stay in range', () => {
  const img = landscape({ w: 120, h: 80 });
  for (const id of Object.keys(EDITS)) {
    const o = applyEdit(img, id, 0.6, 0.5); assert.equal(o.data.length, img.data.length, id);
    const z = applyEdit(img, id, 0, 0); let d = 0; for (let i = 0; i < z.data.length; i += 4) d = Math.max(d, Math.abs(z.data[i] - img.data[i]), Math.abs(z.data[i + 1] - img.data[i + 1]));
    assert.ok(d <= 1, `${id} at 0 moved pixels by ${d}`);
  }
});
test('edits: brightening, shadow lift and highlight recovery move brightness the right way', () => {
  const img = landscape({ w: 120, h: 80 }), m0 = mean(img);
  assert.ok(mean(applyEdit(img, 'exposure', 1, 1)) > m0 + 10); assert.ok(mean(applyEdit(img, 'exposure', 1, -1)) < m0 - 10);
  assert.ok(mean(applyEdit(img, 'shadows', 0.8)) > m0); assert.ok(mean(applyEdit(img, 'highlights', 0.8)) < m0);
});
test('edits: sharpen raises edge strength of a soft photo', () => {
  const soft = blurImg(landscape({}), 3), a = analyze(soft).sharp.top, b = analyze(applyEdit(soft, 'sharpen', 0.8)).sharp.top; assert.ok(b > a * 1.2, `${a} -> ${b}`);
});
test('edits: suggestions fix what the findings flagged, and the fix improves the score', () => {
  const dark = grade(landscape({}), [1, 1, 1], 0.2), m = analyze(dark), ev = evaluate(m), s = suggestEdits(m, ev), exp = s.find((x) => x.id === 'exposure');
  assert.ok(exp && exp.extra > 0); const fixed = evaluate(analyze(applyEdit(dark, 'exposure', exp.amount, exp.extra)));
  assert.ok(fixed.overall > ev.overall + 8, `${ev.overall} -> ${fixed.overall}`);
  const bright = grade(landscape({}), [1, 1, 1], 2.6), bm = analyze(bright), bs = suggestEdits(bm, evaluate(bm));
  assert.ok(bs.some((x) => x.id === 'exposure' && x.extra < 0)); assert.deepEqual(suggestEdits(analyze(landscape({})), evaluate(analyze(landscape({})))), []);
});
test('edits: a deliberate silhouette is not offered a shadow lift', () => {
  const m = analyze(silhouette({})), ev = evaluate(m, { goals: [] });
  const withGoal = suggestEdits(m, { ...ev, findings: ev.findings.map((f) => ({ ...f, state: f.state === 'issue' ? 'intent' : f.state })) });
  assert.equal(withGoal.length, 0);
});

/* ------------------------------------------------------------------- lens */
test('lens: vignetting is detected in a darkened-corner photo and not in an even one', () => {
  const even = render(240, 160, () => [150, 150, 150]), vig = render(240, 160, (u, v) => { const r = Math.hypot(u - 0.5, (v - 0.5) * 0.7) / 0.62, k = 1 - 0.7 * Math.min(1, r) ** 2.2; return [150 * k, 150 * k, 150 * k]; });
  assert.equal(vignette(even).likely, false); const v = vignette(vig); assert.equal(v.likely, true); assert.ok(v.stops > 0.6);
});
test('lens: colour fringes on a neutral edge are found, coloured objects are not mistaken for them', () => {
  const edge = (fringe) => render(420, 300, (u, v) => { const x = u * 420, bright = x < 200 + 70 * Math.sin(v * 8) * 0; if (x < 198) return [230, 230, 230]; if (fringe && x < 200) return [225, 90, 225]; if (fringe && x < 201.5) return [90, 225, 120]; return [30, 30, 30]; });
  assert.equal(fringing(edge(true)).likely, true); assert.equal(fringing(edge(false)).likely, false);
  assert.equal(fringing(render(420, 300, (u) => (u < 0.5 ? [220, 40, 40] : [40, 40, 220]))).likely, false);
});
test('lens: distortion hint appears only for wide lenses', () => {
  assert.match(distortionHint({ focal35: 16 }), /bends straight lines/); assert.equal(distortionHint({ focal35: 50 }), null); assert.equal(distortionHint(null), null);
});

/* ------------------------------------------------------------------ faces */
const face = (x, y, w, h, eyes = [{ x: x + w * 0.3, y: y + h * 0.38 }, { x: x + w * 0.7, y: y + h * 0.38 }]) => ({ box: { x, y, w, h }, eyes });
test('faces: is feature-detected, and works through an injected detector', async () => {
  assert.equal(hasFaceDetector(undefined), false);
  class Fake { async detect() { return [{ boundingBox: { x: 100, y: 40, width: 80, height: 100 }, landmarks: [{ type: 'eye', locations: [{ x: 120, y: 70 }] }, { type: 'eye', locations: [{ x: 160, y: 70 }] }] }]; } }
  const f = await detectFaces({}, 400, 400, Fake); assert.equal(f.length, 1); assert.ok(Math.abs(f[0].box.x - 0.25) < 1e-9 && f[0].eyes.length === 2);
  assert.equal(await detectFaces({}, 400, 400, undefined), null);
  class Broken { async detect() { throw new Error('x'); } } assert.equal(await detectFaces({}, 400, 400, Broken), null);
});
test('faces: tight headroom, loose headroom, off-line eyes and edge contact are told apart from a good portrait', () => {
  const id = (fs, W = 400, H = 500) => portraitChecks(fs, W, H).map((x) => x.id);
  assert.ok(id([face(0.3, 0.02, 0.3, 0.3)]).includes('faceHeadroom'));
  assert.ok(id([face(0.3, 0.55, 0.3, 0.3)]).includes('faceHeadroom'));
  assert.ok(id([face(0.3, 0.4, 0.3, 0.3)]).includes('eyeLine'));
  assert.ok(id([face(0.0, 0.22, 0.3, 0.3)]).includes('faceEdge'));
  assert.deepEqual(id([face(0.3, 0.22, 0.3, 0.3)]), ['portrait']);
  assert.deepEqual(portraitChecks([], 400, 400), []);
});
test('faces: the face crop has the exact ratio, stays inside the picture, keeps the face and puts the eyes near the top third', () => {
  const f = face(0.55, 0.3, 0.18, 0.22), W = 3000, H = 2000;
  for (const r of [4 / 5, 1, 9 / 16, 3 / 2]) {
    const c = faceCrop(f, W, H, r); const { x, y, w, h } = c.rect;
    assert.ok(x >= 0 && y >= 0 && x + w <= 1 + 1e-9 && y + h <= 1 + 1e-9); assert.ok(Math.abs((w * W) / (h * H) / r - 1) < 0.01, `ratio ${r}`);
    assert.equal(c.keepsFace, true); assert.ok(c.eyeLine > 0.2 && c.eyeLine < 0.48, `eye line ${c.eyeLine}`);
  }
});
test('faces: an eye patch with an iris has detail, a flat patch does not', () => {
  const open = render(200, 200, (u, v) => (Math.hypot(u - 0.35, v - 0.4) < 0.025 ? [20, 20, 20] : Math.hypot(u - 0.65, v - 0.4) < 0.025 ? [20, 20, 20] : [200, 160, 140]));
  const closed = render(200, 200, () => [200, 160, 140]), fc = face(0.2, 0.2, 0.6, 0.6, [{ x: 0.35, y: 0.4 }, { x: 0.65, y: 0.4 }]);
  assert.equal(eyeDetail(open, fc).maybeClosed, false); assert.equal(eyeDetail(closed, fc).maybeClosed, true);
});

/* -------------------------------------------------------------------- zip */
test('zip: crc32 matches the standard check value and the archive parses back', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const files = [{ name: 'a.txt', data: new TextEncoder().encode('hello') }, { name: 'b/é.jpg', data: new Uint8Array(1000).map((_, i) => i % 251) }], z = zipBytes(files);
  const dv = new DataView(z.buffer); assert.equal(dv.getUint32(0, true), 0x04034b50); assert.equal(dv.getUint16(z.length - 22 + 10, true), 2);
  let off = 0; for (const f of files) { assert.equal(dv.getUint32(off, true), 0x04034b50); assert.equal(dv.getUint32(off + 14, true), crc32(f.data)); const n = dv.getUint16(off + 26, true); off += 30 + n + f.data.length; }
});

/* ---------------------------------------------------- drills and lessons */
test('drills: every challenge targets a real technique, and grading follows the engine', () => {
  for (const d of DRILLS) assert.ok(TECH[d.tech], d.tech);
  const sym = DRILLS.find((d) => d.id === 'sym'), ev = evaluate(analyze(symmetric({})));
  assert.equal(gradeDrill(sym, ev).pass, true); assert.equal(gradeDrill(DRILLS.find((d) => d.id === 'sil'), evaluate(analyze(landscape({})))).pass, false);
  assert.equal(dailyDrill(new Date('2026-11-28')).id, dailyDrill(new Date('2026-11-28T20:00:00Z')).id);
});
test('lessons and checklists: content is present and each lesson matches a real finding id', () => {
  const ev = evaluate(analyze(landscape({ angle: 4 }))); assert.ok(LESSONS.horizon.text.length > 40);
  for (const [k, v] of Object.entries(LESSONS)) { assert.ok(v.text.length > 30, k); if (v.fig) assert.match(v.fig, /<svg/); }
  for (const c of CHECKLISTS) assert.ok(c.steps.length >= 5, c.id); assert.ok(ev.findings.some((f) => LESSONS[f.id]));
});
