// A fixed set of reference photos with known ground truth. Each row says which findings must be raised,
// which must NOT be raised, and a score band. If a change to the engine moves any of these, a test fails
// and the change has to be explained. The photos are generated, so there is nothing to download.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/analyze.js';
import { evaluate } from '../js/checks.js';
import { parseIntent } from '../js/intent.js';
import * as S from '../js/scenes.js';

const L = () => S.landscape({});
const REFERENCE = [
  { name: 'clean seaside', img: () => L(), flag: [], clear: ['horizon', 'exposure', 'focus', 'noise', 'clipHi', 'cast'], score: [80, 100] },
  { name: 'horizon tilted 4 degrees', img: () => S.landscape({ angle: 4 }), flag: ['horizon'], clear: ['exposure', 'focus'], score: [65, 90] },
  { name: 'horizon tilted -6 degrees', img: () => S.landscape({ angle: -6 }), flag: ['horizon'], clear: ['exposure', 'focus'], score: [65, 90] },
  { name: 'underexposed', img: () => S.grade(L(), [1, 1, 1], 0.2), flag: ['exposure'], clear: ['horizon', 'focus'], score: [25, 65] },
  { name: 'overexposed', img: () => S.grade(L(), [1, 1, 1], 2.6), flag: ['exposure', 'clipHi'], clear: ['horizon', 'focus'], score: [20, 62] },
  { name: 'out of focus', img: () => S.blurImg(L(), 4), flag: ['focus'], clear: ['horizon', 'exposure', 'noise'], score: [60, 90] },
  { name: 'grainy', img: () => S.addNoise(L(), 25), flag: ['noise'], clear: ['horizon', 'exposure'], score: [60, 90] },
  { name: 'strong warm cast', img: () => S.grade(L(), [1.8, 1, 0.4], 1), flag: ['cast'], clear: ['horizon', 'exposure', 'focus'], score: [65, 92] },
  { name: 'strong cool cast', img: () => S.grade(L(), [0.6, 1, 1.6], 1), flag: ['cast'], clear: ['horizon', 'exposure', 'focus'], score: [62, 92] },
  { name: 'centred symmetry', img: () => S.symmetric({}), flag: [], clear: ['horizon', 'focus', 'noise'], score: [65, 100], uses: ['symmetry'] },
  { name: 'open road', img: () => S.road({}), flag: [], clear: ['exposure', 'focus', 'noise'], score: [65, 100], uses: ['leadingLines'] },
];

for (const r of REFERENCE) {
  test(`reference photo: ${r.name}`, () => {
    const ev = evaluate(analyze(r.img())), raised = ev.findings.filter((f) => f.state === 'issue').map((f) => f.id);
    for (const id of r.flag) assert.ok(raised.includes(id), `expected "${id}" to be raised, got [${raised}]`);
    for (const id of r.clear) assert.ok(!raised.includes(id), `"${id}" should not be raised, got [${raised}]`);
    assert.ok(ev.overall >= r.score[0] && ev.overall <= r.score[1], `score ${ev.overall} outside ${r.score}`);
    for (const id of r.uses || []) assert.ok(ev.techniques.find((t) => t.id === id)?.used, `technique "${id}" should be found`);
  });
}

test('reference order: each fault lowers the score of the clean photo', () => {
  const clean = evaluate(analyze(L())).overall;
  for (const r of REFERENCE.filter((x) => x.flag.length && x.name !== 'centred symmetry' && x.name !== 'open road')) assert.ok(evaluate(analyze(r.img())).overall < clean, r.name);
});

test('reference goal: a deliberate dark, low-key picture is not marked underexposed once the goal says so', () => {
  const m = analyze(S.lowKey({})), plain = evaluate(m), goal = evaluate(m, { goals: parseIntent('a dark moody low key portrait').goals });
  assert.ok(plain.findings.some((f) => f.id === 'exposure' && f.state === 'issue'));
  const exp = goal.findings.find((f) => f.id === 'exposure');
  assert.ok(!exp || exp.state !== 'issue', `exposure state with goal: ${exp?.state}`);
  assert.ok(goal.overall >= plain.overall);
});

test('reference stability: the same photo always gets the same result', () => {
  const a = evaluate(analyze(S.landscape({ angle: 4 }))), b = evaluate(analyze(S.landscape({ angle: 4 })));
  assert.equal(a.overall, b.overall); assert.deepEqual(a.scores, b.scores);
});
