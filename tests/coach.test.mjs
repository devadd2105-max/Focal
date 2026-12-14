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
