// The Learn page: the lessons, shooting guides, challenges and checklists Focal already uses, set out in order.
import { LESSONS } from './lessons.js';
import { playbookFor } from './knowledge.js';
import { DRILLS } from './drills.js';
import { CHECKLISTS } from './checklists.js';

const MODULES = [
  { id: 'light', title: 'Light and exposure', intro: 'How bright a picture is, and what gets lost at the two ends.', lessons: { exposure: 'Exposure', clipHi: 'Blown highlights', clipLo: 'Crushed shadows', contrast: 'Contrast', haze: 'Haze and flare' } },
  { id: 'sharp', title: 'Sharpness and settings', intro: 'Why pictures come out soft or grainy.', lessons: { focus: 'Focus', shake: 'Camera shake and shutter speed', noise: 'Noise and ISO' } },
  { id: 'compose', title: 'Composition', intro: 'Where things sit in the frame, and what pulls the eye away.', lessons: { placement: 'Where to put the subject', horizon: 'Level horizons', balance: 'Visual weight', tangent: 'Lines touching the edge', cut: 'Cut-off subjects', distraction: 'Distractions at the edges', clutter: 'Busy backgrounds', blends: 'Separating the subject' } },
  { id: 'colour', title: 'Colour', intro: 'Tints and strength of colour.', lessons: { cast: 'Colour casts and white balance', saturation: 'Saturation' } },
  { id: 'people', title: 'Photographing people', intro: 'The things that make or break a picture of someone.', lessons: { eyesClosed: 'Blinks', eyeFocus: 'Focus on the eyes', faceLight: 'Light on the face', faceClip: 'Bright skin', catchlight: 'Catchlights', eyeLine: 'Where the eyes sit', lookRoom: 'Room to look into', faceCut: 'Faces at the edge', jointCut: 'Where to crop a body', groupSharp: 'Sharp groups' } },
];
const GUIDES = ['portrait', 'group', 'people', 'landscape', 'architecture', 'pet', 'food', 'object', 'vehicle', 'night', 'general'];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const list = (xs) => `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
const fold = (title, inner) => `<details><summary>${esc(title)}</summary><div class="d-body">${inner}</div></details>`;
const section = (id, label, title, intro, inner) => `<section id="${id}" aria-labelledby="${id}-h"><p class="module">${label}</p><h2 id="${id}-h">${esc(title)}</h2><p>${esc(intro)}</p>${inner}</section>`;

const parts = MODULES.map((m, i) => ({ id: m.id, title: m.title, html: section(m.id, `Lesson ${i + 1}`, m.title, m.intro, Object.entries(m.lessons).map(([k, name]) => fold(name, `${LESSONS[k].fig || ''}<p>${esc(LESSONS[k].text)}</p>`)).join('')) }));
parts.push(
  { id: 'guides', title: 'Shooting guides', html: section('guides', 'Reference', 'Shooting guides', 'Starting settings for common subjects. Adjust them to the light in front of you.', GUIDES.map((k) => { const p = playbookFor(k); return fold(p.title, `<p>${p.settings.map(([a, b]) => `<b>${esc(a)}:</b> ${esc(b)}`).join(' · ')}</p><p><b>Light:</b> ${esc(p.light)}</p><p><b>Framing:</b> ${esc(p.frame)}</p><p><b>Common mistakes</b></p>${list(p.mistakes)}<p><b>Try next</b></p>${list(p.tries)}`); }).join('')) },
  { id: 'challenges', title: 'Challenges', html: section('challenges', 'Practice', 'Challenges', 'Shoot one, open the photo in the Studio, then grade it from the Learn tab of the report.', DRILLS.map((d) => fold(d.title, `<p>${esc(d.brief)}</p>${list(d.tips)}`)).join('')) },
  { id: 'checklists', title: 'Checklists', html: section('checklists', 'On the day', 'Checklists', 'Short habits to run through before and during a shoot.', CHECKLISTS.map((c) => fold(c.name, list(c.steps))).join('')) },
);
document.getElementById('course').innerHTML = parts.map((p) => p.html).join('');
document.getElementById('course').className = 'learn';
document.getElementById('toc').innerHTML = parts.map((p) => `<li><a class="chip" href="#${p.id}">${esc(p.title)}</a></li>`).join('');
