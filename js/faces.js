// Faces, where the browser can find them. The built-in Shape Detection API (FaceDetector) exists in some Chromium
// builds only, so everything here checks first and never assumes it. Geometry is in 0..1 image coordinates.
export const hasFaceDetector = (D = globalThis.FaceDetector) => typeof D === 'function';

export async function detectFaces(source, W, H, D = globalThis.FaceDetector) {
  if (!hasFaceDetector(D)) return null;
  try {
    const faces = await new D({ fastMode: true, maxDetectedFaces: 8 }).detect(source);
    return faces.map((f) => { const b = f.boundingBox; return { box: { x: b.x / W, y: b.y / H, w: b.width / W, h: b.height / H }, eyes: (f.landmarks || []).filter((l) => l.type === 'eye').flatMap((l) => l.locations.slice(0, 1)).map((p) => ({ x: p.x / W, y: p.y / H })) }; });
  } catch { return null; }
}

const eyeY = (f) => (f.eyes.length ? f.eyes.reduce((a, e) => a + e.y, 0) / f.eyes.length : f.box.y + f.box.h * 0.38);

/** Headroom, eye line and edge checks for the main face. Returns findings in the same shape the report uses. */
export function portraitChecks(faces, W, H) {
  if (!faces || !faces.length) return [];
  const f = [...faces].sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)[0], b = f.box, out = [];
  const head = b.y * H / (b.h * H), ey = eyeY(f);
  if (b.y * H / (b.h * H) < 0.12) out.push({ id: 'faceHeadroom', state: 'issue', title: 'Tight headroom', summary: 'The top of the head is very close to the top of the frame.', fix: 'Leave a gap above the head, roughly a tenth of the face height, or crop in so it looks deliberate.' });
  else if (head > 1.4) out.push({ id: 'faceHeadroom', state: 'issue', title: 'Lots of empty space above the head', summary: 'There is more than a whole face-height of space above the head.', fix: 'Crop in from the top, or tilt the camera down, so the eyes sit near the top third line.' });
  if (ey < 0.22 || ey > 0.48) out.push({ id: 'eyeLine', state: 'issue', title: 'Eye line off the top third', summary: `The eyes sit ${Math.round(ey * 100)}% of the way down. Eyes near one third from the top usually look natural.`, fix: 'Reframe or crop so the eyes land on the upper thirds line.' });
  if (b.x < 0.01 || b.x + b.w > 0.99 || b.y + b.h > 0.995) out.push({ id: 'faceEdge', state: 'issue', title: 'Face touches the edge', summary: 'The face runs into the side or bottom of the frame.', fix: 'Give the face some room, or crop tighter on purpose.' });
  if (!out.length) out.push({ id: 'portrait', state: 'good', title: 'Portrait framing', summary: 'Headroom and eye line look comfortable.' });
  return out;
}

/** Crop with an exact ratio that puts the eye line on the upper third and keeps the face centred or on a third. */
export function faceCrop(face, W, H, ratio) {
  const b = face.box, ey = eyeY(face), cxF = b.x + b.w / 2;
  const maxW = ratio >= W / H ? 1 : (ratio * H) / W, maxH = ratio >= W / H ? W / ratio / H : 1;
  let ch = Math.min(maxH, Math.max(b.h * 3.4, 0.35)), cw = ch * H * ratio / W; if (cw > maxW) { cw = maxW; ch = cw * W / (ratio * H); }
  const y = Math.min(Math.max(ey - ch / 3, 0), 1 - ch), x = Math.min(Math.max(cxF - cw / 2, 0), 1 - cw);
  const rect = { x, y, w: cw, h: ch }, eyeRel = (ey - y) / ch;
  return { rect, eyeLine: eyeRel, keepsFace: b.x >= x && b.x + b.w <= x + cw && b.y >= y && b.y + b.h <= y + ch };
}

/** Experimental: how much detail sits around each eye point. A closed eye is a flat patch of skin; an open one has an iris. */
export function eyeDetail(img, face) {
  const { w, h, data } = img, r = Math.max(3, Math.round(face.box.w * w * 0.11)), out = [];
  for (const e of face.eyes) {
    const cx = Math.round(e.x * w), cy = Math.round(e.y * h); let s = 0, s2 = 0, n = 0;
    for (let y = Math.max(0, cy - r); y < Math.min(h, cy + r); y++) for (let x = Math.max(0, cx - r); x < Math.min(w, cx + r); x++) { const j = (y * w + x) * 4, L = 0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2]; s += L; s2 += L * L; n++; }
    out.push(n ? Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)) : 0);
  }
  return { std: out, maybeClosed: out.length >= 2 && out.every((v) => v < 9) };
}
