// Decides what a photo is of, from what was detected and measured. Used to pick the subject, the advice and the goal hint.

const ANIMALS = new Set(['bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe']);
const VEHICLES = new Set(['bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat']);
const FOOD = new Set(['banana', 'apple', 'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'bowl', 'cup', 'wine glass']);
export const PLURAL = { person: 'people', sheep: 'sheep', bus: 'buses', sandwich: 'sandwiches', knife: 'knives', 'wine glass': 'wine glasses' };

const box = (o) => ({ x0: o.x, y0: o.y, x1: o.x + o.w, y1: o.y + o.h });
const weight = (o) => o.score * Math.sqrt(o.w * o.h) * (1.2 - Math.hypot(o.x + o.w / 2 - 0.5, o.y + o.h / 2 - 0.5)) * (ANIMALS.has(o.label) ? 1.5 : o.label === 'person' ? 1.3 : 1);
const withCentre = (b, cx, cy, label) => ({ ...b, cx: cx ?? (b.x0 + b.x1) / 2, cy: cy ?? (b.y0 + b.y1) / 2, area: (b.x1 - b.x0) * (b.y1 - b.y0), label });

/** The box composition should be judged around, or null to leave it to the pixel saliency. */
export function detectedSubject(vision, people) {
  if (!vision) return null;
  if (people && people.main.some((f) => f.w * f.h >= 0.004)) {
    const main = people.main;
    const b = { x0: Math.max(0, Math.min(...main.map((f) => f.x))), y0: Math.max(0, Math.min(...main.map((f) => f.crown))), x1: Math.min(1, Math.max(...main.map((f) => f.x + f.w))), y1: Math.min(1, Math.max(...main.map((f) => f.chin))) };
    const eyes = main.flatMap((f) => f.eyes);
    const cx = (b.x0 + b.x1) / 2, cy = eyes.length ? eyes.reduce((a, e) => a + e.y, 0) / eyes.length : (b.y0 + b.y1) / 2;
    // one person: take in the body too, but keep the eyes as the point being placed
    if (main.length === 1) {
      const f = main[0], fx = f.x + f.w / 2, fy = f.y + f.h / 2;
      const body = vision.objects.find((o) => o.label === 'person' && fx >= o.x && fx <= o.x + o.w && fy >= o.y && fy <= o.y + o.h);
      if (body && body.w * body.h < 0.8) return withCentre({ x0: Math.min(b.x0, body.x), y0: Math.min(b.y0, body.y), x1: Math.max(b.x1, body.x + body.w), y1: Math.max(b.y1, body.y + body.h) }, cx, cy, 'person');
    }
    return withCentre(b, cx, cy, main.length > 1 ? 'people' : 'face');
  }
  const best = [...vision.objects].filter((o) => o.score >= 0.33 && o.w * o.h >= 0.006 && o.label !== 'dining table').sort((a, b) => weight(b) - weight(a))[0];
  return best ? withCentre(box(best), null, null, best.label) : null;
}

export function countThings(vision) {
  const n = {};
  for (const o of vision?.objects || []) if (o.score >= 0.33) n[o.label] = (n[o.label] || 0) + 1;
  if (vision?.faces.length) n.person = Math.max(n.person || 0, vision.faces.length);
  return Object.entries(n).map(([label, count]) => ({ label, count })).sort((a, b) => (b.label === 'person') - (a.label === 'person') || b.count - a.count);
}

export const KINDS = {
  portrait: 'A portrait', group: 'A group of people', people: 'People in a scene', pet: 'An animal', vehicle: 'A vehicle', food: 'Food or drink',
  object: 'An object', night: 'A night scene', landscape: 'A landscape', architecture: 'Architecture or structure', general: 'A scene',
};

export function classify(m, vision, people, subject) {
  const things = countThings(vision), L = m.light;
  const faces = people?.main || [], big = faces[0];
  let kind = 'general';
  if (big && big.h >= 0.11) kind = faces.length >= 2 ? 'group' : 'portrait';
  else if (faces.length >= 3 && big.h >= 0.05) kind = 'group';
  else if (subject && ANIMALS.has(subject.label)) kind = 'pet';
  else if (subject && subject.label === 'person' && subject.area >= 0.25) kind = 'portrait';
  else if (things.some((t) => t.label === 'person')) kind = 'people';
  else if (subject && VEHICLES.has(subject.label)) kind = 'vehicle';
  else if (subject && FOOD.has(subject.label)) kind = 'food';
  else if (subject) kind = 'object';
  else if (L.evMid < -2.2 && L.p99 > 200) kind = 'night';
  else if (m.lines.horizon && !m.lines.horizon.converging && Math.abs(m.lines.horizon.angle) <= 8 && m.lines.horizon.len >= 0.6 && m.size.w >= m.size.h) kind = 'landscape';
  else if (m.lines.verticalCount >= 4) kind = 'architecture';
  const list = things.slice(0, 5).map((t) => `${t.count > 1 ? t.count + ' ' : ''}${t.count > 1 ? PLURAL[t.label] || t.label + 's' : t.label}`);
  return { kind, label: KINDS[kind], things, list, faces: vision?.faces.length || 0, detected: !!vision };
}
