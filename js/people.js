// Faces and bodies: what the eyes, the light on the face and the edges of the frame are doing.
// measurePeople() reads pixels; peopleFindings() turns the measurements into advice. Both are pure.
import { luma, cropImg, boxBlur, sobel, clamp } from './pixels.js';

const pct = (v) => `${Math.round(v * 100)}%`;

/** Edge steepness in a patch: high for crisp detail, low when blurred. null when the patch has too few edges. */
export function patchAcuity(img) {
  const { w, h } = img; if (w < 12 || h < 12) return null;
  const g = boxBlur(luma(img), w, h, 1), { mag } = sobel(g, w, h), vals = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (mag[i] <= 30) continue;
    vals.push(Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]) / mag[i]);
  }
  if (vals.length < 20) return null;
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length * 0.75)];
}

function region(img, x0, y0, x1, y1) {
  const x = clamp(Math.floor(x0 * img.w), 0, img.w - 1), y = clamp(Math.floor(y0 * img.h), 0, img.h - 1);
  return cropImg(img, x, y, Math.max(1, Math.round((x1 - x0) * img.w)), Math.max(1, Math.round((y1 - y0) * img.h)));
}
const meanOf = (a) => { let s = 0; for (const v of a) s += v; return a.length ? s / a.length : 0; };

export function measurePeople(img, vision) {
  if (!vision || !vision.faces.length) return null;
  const biggest = vision.faces[0].w * vision.faces[0].h;
  const faces = vision.faces.map((f) => {
    // inner face for light, so hair and background do not count
    const inner = luma(region(img, f.x + f.w * 0.2, f.y + f.h * 0.25, f.x + f.w * 0.8, f.y + f.h * 0.85));
    const outer = region(img, f.x - f.w * 0.6, f.y - f.h * 0.4, f.x + f.w * 1.6, f.y + f.h * 1.2), og = luma(outer);
    const half = inner.length ? Math.round((f.x + f.w * 0.8) * img.w) - Math.round((f.x + f.w * 0.2) * img.w) : 0;
    let l = 0, r = 0, nl = 0, nr = 0, clip = 0;
    for (let i = 0; i < inner.length; i++) { if (inner[i] >= 250) clip++; if (half && i % half < half / 2) { l += inner[i]; nl++; } else { r += inner[i]; nr++; } }
    const eyes = f.eyes.map((e) => {
      const rx = e.size * 0.8, ry = rx * img.w / img.h * 0.6;
      const patch = region(img, e.x - rx, e.y - ry, e.x + rx, e.y + ry), g = luma(patch);
      let top = 0; for (const v of g) if (v > top) top = v;
      return { ...e, acuity: patchAcuity(patch), catchlight: patch.w >= 24 ? top - meanOf(g) > 90 && top > 170 : null };
    });
    const acu = eyes.map((e) => e.acuity).filter((v) => v != null);
    const open = eyes.length === 2 ? (eyes[0].open + eyes[1].open) / 2 : null;
    return {
      ...f, eyes, main: f.w * f.h >= biggest * 0.35,
      luma: meanOf(inner), around: meanOf(og), clip: inner.length ? clip / inner.length : 0, lr: nl && nr ? (r / nr - l / nl) / (r / nr + l / nl + 1) : 0,
      sharp: acu.length ? Math.max(...acu) : null,
      // only call a blink when the face is big enough to read and turned towards the camera
      closed: open != null && f.px >= 48 && Math.abs(f.turn) < 0.45 && f.eyes.every((e) => e.open < 0.17),
    };
  });
  return { faces, main: faces.filter((f) => f.main), body: vision.bodies[0] || null };
}

const JOINTS = [['Ankle', 'ankles'], ['Knee', 'knees'], ['Wrist', 'wrists'], ['Elbow', 'elbows']];
/** Which joints sit right on the frame edge. */
export function jointCuts(body) {
  if (!body) return [];
  return JOINTS.filter(([k]) => ['left', 'right'].some((s) => { const p = body.kp[s + k]; return p && (p.y > 0.97 || p.x < 0.02 || p.x > 0.98); })).map(([, n]) => n);
}

/** Findings for a photo with faces in it. Same shape as the rest of the report. */
export function peopleFindings(p, frame) {
  if (!p) return [];
  const out = [], main = p.main, big = main[0], group = main.length >= 2;
  const add = (f) => out.push({ confidence: 'estimated', state: 'issue', severity: 0, overlay: 'seen', ...f });
  const readable = main.filter((f) => f.px >= 48 && f.eyes.length === 2);

  const shut = readable.filter((f) => f.closed);
  if (shut.length) add({ id: 'eyesClosed', title: group ? `${shut.length} of ${readable.length} people have eyes closed` : 'Eyes look closed', severity: group ? clamp(0.5 + shut.length / readable.length / 2) : 0.75, measure: 'eyelid gap', summary: group ? 'At least one person blinked.' : 'The eyelids are nearly together.', why: 'In a posed picture a blink is usually the difference between keeping and deleting it. A laugh, a kiss or a quiet moment can be a good reason for closed eyes.', fix: 'Shoot a short burst and pick the frame with open eyes. For groups, count down and ask everyone to blink just before.' });
  else if (readable.length) add({ id: 'eyesClosed', state: 'good', title: group ? 'Everyone has their eyes open' : 'Eyes are open', summary: 'No blink found.' });

  const judged = main.filter((f) => f.sharp != null && f.px >= 70 && !f.closed);
  if (judged.length) {
    const best = Math.max(...judged.map((f) => f.sharp)), worst = Math.min(...judged.map((f) => f.sharp));
    const elsewhere = frame.acuity != null && frame.acuity >= 0.09;
    if (best < 0.05) add({ id: 'eyeFocus', title: elsewhere ? 'Focus missed the eyes' : 'Eyes are soft', severity: elsewhere ? 0.8 : 0.55, measure: `eye sharpness ${(best * 100).toFixed(1)} (crisp is 8 or more)`, summary: elsewhere ? 'Something else in the frame is sharp, but the eyes are not.' : 'The eyes are not crisp.', why: 'Viewers look at the eyes first. If they are soft the whole portrait reads as soft, even when the clothes or background are sharp.', fix: 'Use eye detection autofocus, or put a single focus point on the nearer eye. Keep the shutter at 1/200 s or faster for people.' });
    else if (best >= 0.08) add({ id: 'eyeFocus', state: 'good', title: 'Sharp eyes', measure: `eye sharpness ${(best * 100).toFixed(1)}`, summary: 'The eyes are crisp.' });
    if (judged.length >= 2 && best >= 0.08 && worst < best * 0.5) add({ id: 'groupSharp', title: 'Not everyone is sharp', severity: 0.45, measure: 'one face is much softer', summary: 'Some faces are crisp and others are soft.', why: 'People at different distances fall outside a shallow depth of field.', fix: 'Stop down to f/4 to f/5.6, line people up at the same distance, and focus about a third of the way into the group.' });
  }

  if (big.px >= 40) {
    if (big.clip > 0.06) add({ id: 'faceClip', title: 'Highlights blown on the face', severity: clamp(0.3 + big.clip * 2), measure: `${pct(big.clip)} of the face is pure white`, summary: 'Part of the face has lost all detail.', why: 'Skin with no texture looks harsh and cannot be recovered.', fix: 'Lower exposure by a stop, turn the person away from direct sun, or diffuse the light.' });
    else if (big.around > 135 && big.luma < big.around * 0.6 && big.luma < 100) add({ id: 'faceLight', title: 'Face is darker than what is behind it', severity: clamp(0.35 + (0.6 - big.luma / big.around)), measure: `face ${Math.round(big.luma)}, surroundings ${Math.round(big.around)} of 255`, summary: 'The background is much brighter than the face, so the camera exposed for the background.', why: 'The eye goes to the brightest area. A backlit face gets lost against it.', fix: 'Add +1 to +2 exposure compensation, meter on the face, use fill light or a reflector, or turn so the light falls on the person.' });
    else if (Math.abs(big.lr) >= 0.14) add({ id: 'faceLight', state: 'info', title: `Side light on the face, from the ${big.lr > 0 ? 'right' : 'left'}`, summary: 'One side of the face is brighter, which gives shape. If the shadow side looks too heavy, bounce light back with a white card.' });
  }
  if (big.px >= 120 && big.eyes.length === 2 && !big.closed && big.eyes.every((e) => e.catchlight === false)) add({ id: 'catchlight', state: 'info', title: 'No catchlight in the eyes', summary: 'A small reflection in the eyes makes a person look alive. Face the subject towards a window, the sky or a reflector.' });

  // framing
  const cutFace = main.filter((f) => f.x < 0.005 || f.x + f.w > 0.995 || f.chin > 0.995);
  if (cutFace.length) add({ id: 'faceCut', title: 'A face is cut by the frame', severity: 0.6, measure: `${cutFace.length} face${cutFace.length > 1 ? 's' : ''} touching the edge`, summary: 'The edge of the picture runs through a face.', why: 'Losing part of a face almost always reads as a mistake.', fix: 'Step back or shift the frame so every face is well inside.' });
  const top = Math.min(...main.map((f) => f.crown)), tight = !group && big.h > 0.5;
  if (!tight && top < -0.01) add({ id: 'headroom', title: 'Top of the head is cut off', severity: 0.45, measure: 'head runs out of the frame', summary: 'The frame trims the top of a head.', why: 'A small accidental trim looks like a mistake. A very close crop through the forehead can work when it is obviously on purpose.', fix: 'Tilt up slightly or step back, or crop much tighter so it looks deliberate.' });
  else if (!tight && top < 0.015) add({ id: 'headroom', title: 'No headroom', severity: 0.3, measure: `${pct(Math.max(0, top))} above the head`, summary: 'The head touches the top edge.', why: 'Heads that touch the frame feel cramped.', fix: 'Leave a small gap above the head.' });
  else if (top > 0.34 && big.h > 0.1) add({ id: 'headroom', title: 'Too much headroom', severity: 0.35, measure: `${pct(top)} of empty space above`, summary: 'There is a lot of empty space above the heads.', why: 'The person looks like they are sinking to the bottom.', fix: 'Tilt down or crop from the top so the eyes sit near the upper third.' });
  if (!group && big.h > 0.14 && big.eyes.length === 2) {
    const ey = (big.eyes[0].y + big.eyes[1].y) / 2;
    if (ey > 0.52) add({ id: 'eyeLine', title: 'Eyes sit low in the frame', severity: 0.3, measure: `eyes ${pct(ey)} down`, summary: 'The eyes are below the middle.', why: 'Portraits usually feel right with the eyes near the upper third line.', fix: 'Tilt the camera down or crop from the bottom until the eyes are about a third of the way down.' });
    else if (ey >= 0.25 && ey <= 0.45) add({ id: 'eyeLine', state: 'good', title: 'Eyes on the upper third', measure: `${pct(ey)} down`, summary: 'A strong eye line.' });
  }
  if (!group && big.h > 0.07 && Math.abs(big.turn) > 0.25) {
    const cx = big.x + big.w / 2, ahead = big.turn > 0 ? cx : 1 - cx;
    if (ahead < 0.38) add({ id: 'lookRoom', title: 'Little room to look into', severity: 0.4, measure: `${pct(ahead)} of the frame in front of the face`, summary: `The face turns to the ${big.turn > 0 ? 'left' : 'right'}, towards the nearer edge.`, why: 'The viewer follows a gaze. When it hits the edge at once, the picture feels boxed in.', fix: 'Shift the frame so there is more space on the side the person faces.' });
  }
  if (!group) {
    const j = jointCuts(p.body);
    if (j.length) add({ id: 'jointCut', title: `Cropped at the ${j.join(' and ')}`, severity: 0.4, measure: 'joint on the frame edge', summary: `The edge of the frame falls right at the ${j.join(' and ')}.`, why: 'A crop through a joint makes a limb look chopped off.', fix: 'Crop between joints (mid-thigh, mid-shin, mid-forearm) or include the whole limb.' });
  }
  return out;
}
