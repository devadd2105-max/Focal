// On-device detection of faces, eyes, bodies and everyday objects. The models are served from ./vision and run in the
// browser, so photos never leave the device. normalise() is pure and tested in node; the rest needs a browser.

import { rate } from './aesthetic.js';

const EYE_A = { l: 33, r: 133, pairs: [[159, 145], [158, 153]] }, EYE_B = { l: 362, r: 263, pairs: [[386, 374], [385, 380]] };
const KP_MIN = 0.35;
// A partly hidden person is easily taken for an animal, so animals need more certainty than other things.
const ANIMAL = new Set(['bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe']);

/** Turns the library's pixel results into 0..1 image coordinates and the few things Focal uses. */
export function normalise(raw, W, H) {
  const faces = (raw.face || []).filter((f) => (f.score ?? f.boxScore ?? 0) >= 0.5 && f.box[2] > 0).map((f) => {
    const [bx, by, bw, bh] = f.box, mesh = f.mesh && f.mesh.length >= 468 ? f.mesh : null;
    const out = { x: bx / W, y: by / H, w: bw / W, h: bh / H, px: Math.round(bw), score: f.score ?? f.boxScore, eyes: [], turn: 0, chin: (by + bh) / H, crown: (by - 0.2 * bh) / H };
    if (mesh) {
      const d = (a, b) => Math.hypot(mesh[a][0] - mesh[b][0], mesh[a][1] - mesh[b][1]);
      for (const e of [EYE_A, EYE_B]) {
        const width = d(e.l, e.r) || 1;
        out.eyes.push({ x: (mesh[e.l][0] + mesh[e.r][0]) / 2 / W, y: (mesh[e.l][1] + mesh[e.r][1]) / 2 / H, size: width / W, open: e.pairs.reduce((a, [t, b]) => a + d(t, b), 0) / e.pairs.length / width });
      }
      // How far the head is turned: where the nose tip sits between the two sides of the face. Positive faces image-left.
      const left = Math.abs(mesh[1][0] - mesh[234][0]), right = Math.abs(mesh[454][0] - mesh[1][0]);
      out.turn = (right - left) / (right + left || 1);
      out.chin = mesh[152][1] / H;
      out.crown = (mesh[10][1] - 0.3 * (mesh[152][1] - mesh[10][1])) / H; // hairline to top of the head, roughly
    }
    return out;
  }).sort((a, b) => b.w * b.h - a.w * a.h);
  const objects = (raw.object || []).filter((o) => o.score >= (ANIMAL.has(o.label) ? 0.45 : 0.35)).map((o) => {
    const [x, y, w, h] = o.box, x0 = Math.max(0, x / W), y0 = Math.max(0, y / H);
    return { label: o.label, score: o.score, x: x0, y: y0, w: Math.min(1 - x0, w / W), h: Math.min(1 - y0, h / H) };
  }).filter((o) => o.w > 0.02 && o.h > 0.02).sort((a, b) => b.score - a.score);
  const bodies = (raw.body || []).filter((b) => b.score >= 0.4).map((b) => {
    const kp = {};
    for (const k of b.keypoints) if (k.score >= KP_MIN) kp[k.part] = { x: k.position[0] / W, y: k.position[1] / H };
    return { score: b.score, kp };
  });
  return { faces, objects, bodies };
}

let loading = null;
async function load(base) {
  const lib = await import('../vision/human.esm.js'), Human = lib.Human || lib.default;
  const human = new Human({
    modelBasePath: base, debug: false, cacheSensitivity: 0, filter: { enabled: false }, gesture: { enabled: false }, hand: { enabled: false }, segmentation: { enabled: false },
    face: { enabled: true, detector: { rotation: false, maxDetected: 30, minConfidence: 0.5 }, mesh: { enabled: true }, iris: { enabled: true }, emotion: { enabled: false }, description: { enabled: false }, antispoof: { enabled: false }, liveness: { enabled: false } },
    body: { enabled: true, modelPath: 'movenet-lightning.json', maxDetected: 1 },
    object: { enabled: true, modelPath: 'centernet.json', minConfidence: 0.25, maxDetected: 30 },
  });
  await human.load();
  return human;
}

/** True where the models can run at a sensible speed. */
export const visionSupported = () => typeof document !== 'undefined' && typeof WebAssembly === 'object';

let queue = Promise.resolve();
/** Looks at a canvas and returns { faces, objects, bodies, rating }, or null if the models cannot load or run here. */
export function look(canvas) {
  if (!visionSupported()) return Promise.resolve(null);
  const job = queue.then(async () => {
    try {
      loading ||= load(new URL('../vision/models/', import.meta.url).href);
      const human = await loading, raw = await human.detect(canvas);
      if (raw.error) throw new Error(raw.error);
      return { ...normalise(raw, canvas.width, canvas.height), rating: await rate(human.tf, canvas) };
    } catch (e) { console.warn('Focal: detection unavailable', e); loading = null; return null; }
  });
  queue = job.catch(() => null);
  return job;
}
