// A neural network's guess at how photographers would rate the picture: MobileNet trained on the AVA photo-contest
// ratings (NIMA). See vision/aesthetic/NOTICE.md. It runs on the device, with the TensorFlow.js inside the detector.

export const SIZE = 224;
const BLOCKS = [[1, 64], [2, 128], [1, 128], [2, 256], [1, 256], [2, 512], [1, 512], [1, 512], [1, 512], [1, 512], [1, 512], [2, 1024], [1, 1024]];

/** Shapes of every weight, in the order they are stored. */
export function layout() {
  const shapes = [], bn = (c) => shapes.push([c], [c], [c], [c]);
  shapes.push([3, 3, 3, 32]); bn(32);
  let inC = 32;
  for (const [, outC] of BLOCKS) { shapes.push([3, 3, inC, 1]); bn(inC); shapes.push([1, 1, inC, outC]); bn(outC); inC = outC; }
  shapes.push([1024, 10], [10]);
  return shapes;
}

export function halfToFloat(buf) {
  const u = new Uint16Array(buf), out = new Float32Array(u.length);
  for (let i = 0; i < u.length; i++) {
    const h = u[i], e = (h >> 10) & 31, m = h & 1023, v = e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15);
    out[i] = h & 0x8000 ? -v : v;
  }
  return out;
}

/** Ten probabilities (ratings 1 to 10) to the mean rating and how much raters would be likely to disagree. */
export function summarise(p) {
  const mean = p.reduce((a, v, i) => a + v * (i + 1), 0), spread = Math.sqrt(p.reduce((a, v, i) => a + v * (i + 1 - mean) ** 2, 0));
  // Contest ratings bunch around 5.4, so the bands are set around that and not around the middle of the scale.
  const band = mean >= 6 ? 'stands out' : mean >= 5.4 ? 'above average' : mean >= 4.8 ? 'about average' : 'below average';
  return { mean, spread, band };
}

export function predict(tf, weights, pixels) {
  return tf.tidy(() => {
    const shapes = layout(); let at = 0, s = 0;
    const next = () => { const shape = shapes[s++], n = shape.reduce((a, b) => a * b, 1), t = tf.tensor(weights.subarray(at, at + n), shape); at += n; return t; };
    const norm = (x) => { const gamma = next(), beta = next(), mean = next(), variance = next(); return tf.clipByValue(tf.batchNorm(x, mean, variance, beta, gamma, 0.001), 0, 6); };
    // The network was trained with one pixel of padding on every side of each 3x3 filter.
    const pad = (x) => tf.pad(x, [[0, 0], [1, 1], [1, 1], [0, 0]]);
    let x = tf.sub(tf.div(tf.expandDims(tf.cast(pixels, 'float32'), 0), 127.5), 1);
    x = norm(tf.conv2d(pad(x), next(), 2, 'valid'));
    for (const [stride] of BLOCKS) {
      x = norm(tf.depthwiseConv2d(pad(x), next(), stride, 'valid'));
      x = norm(tf.conv2d(x, next(), 1, 'valid'));
    }
    const pooled = tf.mean(x, [1, 2]);
    return Array.from(tf.softmax(tf.add(tf.matMul(pooled, next()), next())).dataSync());
  });
}

let weights = null;
/** Rates a canvas. tf is the TensorFlow.js instance from the detector. Resolves to null if the model cannot run. */
export async function rate(tf, canvas) {
  try {
    weights ||= fetch(new URL('../vision/aesthetic/weights.bin', import.meta.url)).then((r) => { if (!r.ok) throw new Error(`model ${r.status}`); return r.arrayBuffer(); }).then(halfToFloat);
    const w = await weights;
    // Prepared the way the training pictures were: about 640 px across, then squashed to a square by picking the
    // nearest pixel. A smoother resize here gives noticeably lower ratings than the model's authors get.
    const scale = Math.min(1, 640 / Math.max(canvas.width, canvas.height));
    const mid = document.createElement('canvas'); mid.width = Math.max(1, Math.round(canvas.width * scale)); mid.height = Math.max(1, Math.round(canvas.height * scale));
    const m = mid.getContext('2d'); m.imageSmoothingQuality = 'high'; m.drawImage(canvas, 0, 0, mid.width, mid.height);
    const c = document.createElement('canvas'); c.width = c.height = SIZE;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(mid, 0, 0, SIZE, SIZE);
    const pixels = tf.browser.fromPixels(c);
    try { return summarise(predict(tf, w, pixels)); } finally { pixels.dispose(); }
  } catch (e) { console.warn('Focal: rating unavailable', e); weights = null; return null; }
}
