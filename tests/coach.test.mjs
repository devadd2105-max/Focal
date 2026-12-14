import test from 'node:test';
import assert from 'node:assert/strict';
import { layout, halfToFloat, summarise } from '../js/aesthetic.js';
import { buildPrompt, parseReply, critique } from '../js/gemini.js';
import { peopleFindings } from '../js/people.js';
import { classify, detectedSubject } from '../js/scene.js';
import { normalise } from '../js/vision.js';
import { parseExif, deviceType, shootingMode } from '../js/exif.js';
import { readFileSync } from 'node:fs';

test('the rating model file matches the network it is read into', () => {
  const count = layout().reduce((a, s) => a + s.reduce((x, y) => x * y, 1), 0);
  assert.equal(readFileSync(new URL('../vision/aesthetic/weights.bin', import.meta.url)).length, count * 2);
});

test('half floats and rating summaries', () => {
  assert.deepEqual([...halfToFloat(new Uint16Array([0x3c00, 0xc000, 0, 0x3800]).buffer)], [1, -2, 0, 0.5]);
  const r = summarise([0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
  assert.equal(r.mean, 6); assert.equal(r.spread, 0); assert.equal(r.band, 'stands out');
});

test('Gemini is called once, with the key in a header and never in the address', async () => {
  const seen = [];
  const reply = { candidates: [{ content: { parts: [{ text: '{"summary":"s","strengths":["a"],"improvements":[{"issue":"i","how":"h"}],"nextShot":"n"}' }] } }] };
  const out = await critique({ key: 'SECRET', jpegBase64: 'AAAA', prompt: 'p', fetchFn: async (url, init) => { seen.push([url, init]); return { ok: true, json: async () => reply }; } });
  assert.equal(seen.length, 1);
  assert.ok(!seen[0][0].includes('SECRET'));
  assert.equal(seen[0][1].headers['x-goog-api-key'], 'SECRET');
  assert.equal(out.improvements[0].how, 'h');
});

test('Gemini problems become plain messages', async () => {
  const fail = (status) => critique({ key: 'k', jpegBase64: '', prompt: '', fetchFn: async () => ({ ok: false, status, json: async () => ({ error: { message: 'x' } }) }) });
  await assert.rejects(fail(403), /API key/);
  await assert.rejects(fail(429), /limit/);
  await assert.rejects(critique({ key: '', jpegBase64: '', prompt: '' }), /Add your/);
  await assert.rejects(critique({ key: 'k', model: '../x?y', jpegBase64: '', prompt: '' }), /model name/);
  assert.throws(() => parseReply({ promptFeedback: { blockReason: 'SAFETY' } }), /declined/);
  assert.match(buildPrompt({ intent: 'moody', scores: { light: 80 } }), /moody[\s\S]*light 80/);
});

const face = (open) => ({ x: 0.4, y: 0.2, w: 0.2, h: 0.3, px: 200, score: 0.9, turn: 0, chin: 0.5, crown: 0.14, eyes: [{ x: 0.45, y: 0.3, size: 0.04, open }, { x: 0.55, y: 0.3, size: 0.04, open }] });

test('a detected face makes a portrait', () => {
  const vision = { faces: [face(0.3)], objects: [], bodies: [] };
  const people = { faces: vision.faces, main: vision.faces, body: null };
  const subject = detectedSubject(vision, people);
  assert.ok(subject);
  assert.equal(classify({ night: false }, vision, people, subject).kind, 'portrait');
});

test('closed eyes are flagged and open eyes are not', () => {

  const p = (closed) => { const f = { ...face(closed ? 0.08 : 0.3), main: true, closed, around: 120, luma: 120, clip: 0, lr: 0, sharp: 10 }; return peopleFindings({ faces: [f], main: [f], body: null }, { acuity: 10 }).find((x) => x.id === 'eyesClosed')?.state; };
  assert.equal(p(true), 'issue');
  assert.notEqual(p(false), 'issue');
});

test('pixel results become 0..1 coordinates', () => {
  const v = normalise({ face: [], object: [{ label: 'dog', score: 0.9, box: [50, 50, 100, 100] }], body: [] }, 200, 200);
  assert.deepEqual([v.objects[0].x, v.objects[0].w], [0.25, 0.5]);
});

test('phones, cameras and Pro mode', () => {
  assert.equal(deviceType('Apple', 'iPhone 15'), 'phone');
  assert.equal(deviceType('Canon', 'Canon EOS R6'), 'camera');
  assert.match(shootingMode({ device: 'phone', program: 'manual' }) || '', /Pro|Manual/);
  assert.equal(parseExif(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer), null);
});

test('shooting habits: charts, filters, typical values and CSV', async () => {
  const { DIMS, tally, applyFilters, quartiles, toCsv } = await import('../js/habits.js');
  const rec = (camera, focal35, iso, date) => ({ camera, focal35, iso, date, aperture: 2, shutter: 1 / 500, file: 'a.jpg' });
  const all = [rec('A', 24, 100, '2026:01:02 08:00:00'), rec('A', 24, 800, '2026:02:02 19:00:00'), rec('B', 85, 100, '2026:02:03 09:00:00')];
  const dim = (id) => DIMS.find((d) => d.id === id);
  assert.deepEqual(tally(all, dim('camera')), [{ label: 'A', n: 2 }, { label: 'B', n: 1 }]);
  assert.deepEqual(tally(all, dim('focal')).map((r) => r.label), ['20–34 mm', '85–134 mm']);
  assert.equal(applyFilters(all, { camera: 'A', iso: '401–1600' }).length, 1);
  assert.equal(tally(all, dim('shutter'))[0].label, '1/250 to 1/1000 s');
  assert.equal(quartiles([1, 2, 3, 4, 5]).median, 3);
  assert.match(toCsv([{ file: '=cmd(),x', camera: 'A' }]), /"'=cmd\(\),x",A/);
});

test('a copied patch is found and an untouched texture is not', async () => {
  const { cloneRegions } = await import('../js/forensics.js');
  const w = 200, h = 150; let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const g = Float32Array.from({ length: w * h }, () => Math.floor(rand() * 256));
  assert.equal(cloneRegions(g, w, h).length, 0);
  for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) g[(y + 81) * w + x + 123] = g[(y + 10) * w + x + 14];
  const [found] = cloneRegions(g, w, h);
  assert.ok(found, 'copy not found');
  assert.ok(Math.abs(found.to.x * w - 123) < 8 && Math.abs(found.from.y * h - 10) < 8);
});

test('file flags, sidecars and bell curve', async () => {
  const { metadataFlags, sidecarXmp } = await import('../js/forensics.js');
  const { bell } = await import('../js/habits.js');
  const flags = metadataFlags(new Uint8Array(4), { camera: 'A', software: 'Adobe Photoshop 25', date: '2026:01:01 10:00:00', modified: '2026:01:02 10:00:00' });
  assert.equal(flags.filter((f) => f.level === 'look').length, 2);
  assert.match(sidecarXmp({ rating: 4, keywords: ['a<b'] }), /xmp:Rating="4"[\s\S]*a&lt;b/);
  const curve = bell([100, 200, 400]);
  assert.ok(Math.abs(curve[20].value - 200) < 1e-6 && curve[20].height === 1);
});

test('spectrum finds a regular pattern, channels and Lab', async () => {
  const { spectrum, channelValue, rgbToLab } = await import('../js/forensics.js');
  const n = 64, stripes = Float32Array.from({ length: n * n }, (_, k) => 128 + 100 * Math.sin(2 * Math.PI * 8 * (k % n) / n));
  const s = spectrum(stripes, n), mid = n / 2;
  assert.ok(s[mid * n + mid + 8] > 240 && s[mid * n + mid - 8] > 240 && s[mid * n + mid + 20] < 120);
  assert.equal(channelValue('bit7', 200, 200, 200), 255);
  assert.ok(Math.abs(rgbToLab(255, 255, 255)[0] - 100) < 0.1);
});

test('a question for Ask Focal is sent with the prompt, and only when one is typed', () => {
  assert.match(buildPrompt({ question: 'Why is it flat?' }), /photographer asks: "Why is it flat\?"/);
  assert.doesNotMatch(buildPrompt({}), /photographer asks/);
});

test('the Library search matches name, note and problem titles', async () => {
  const { matches } = await import('../js/library.js');
  const row = { name: 'harbour.jpg', note: 'slow shutter', kind: 'landscape', fix: [{ title: 'Horizon is tilted' }], goalLabels: ['Street'], savedAt: 0 };
  assert.ok(matches(row, 'harbour tilted'));
  assert.ok(matches(row, 'SHUTTER street'));
  assert.ok(!matches(row, 'portrait'));
});
