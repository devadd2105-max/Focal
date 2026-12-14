// Focal: wires the page to the analysis engine. Everything runs in the browser; nothing is uploaded.
import * as bridge from './bridge.js';
import { lessonIn, SHUTTERPATH } from './pathway.js';
import { analyze } from './analyze.js';
import { look } from './vision.js';
import { critique, buildPrompt, DEFAULT_MODEL, KEY_STORE } from './gemini.js';
import { verdictText, judgeView, playbookFor } from './knowledge.js';
import { evaluate, GROUP_LABEL } from './checks.js';
import { playbookHtml, eyeCard, workingCard, histogramCard } from './guide.js';
import { parseExif, formatShutter, formatDate, shootingMode } from './exif.js';
import { GOAL_BY_ID, GOAL_SECTIONS, FOCUS_AREAS, parseIntent, suggestGoal } from './intent.js';
import * as library from './library.js';
import './display.js';
import { legendFor } from './legend.js';
import { describeSettings, settingsFromForm, SETTINGS_IDS } from './settings.js';
import { suggestCrops, straightenSize, cropForRatio, RATIOS } from './crops.js';
import { dustSpots, whiteBalance, applyGains, simulateCB, cbSeparation, CB, embeddedJpeg, RAW_EXT, isHeic } from './extras.js';
import * as hist from './history.js';
import { EDITS, applyEdit, suggestEdits } from './edits.js';
import { vignette, fringing, distortionHint } from './lens.js';
import { faceCrop } from './faces.js';
import { DRILLS, dailyDrill, gradeDrill } from './drills.js';
import { CHECKLISTS } from './checklists.js';
import { lessonFor } from './lessons.js';
import { SAMPLES } from './scenes.js';
import { draw, drawHist, zebraCanvas, focusCanvas, heatCanvas } from './overlay.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_BYTES = 60 * 1024 * 1024, KEEP_SIDE = 3000, ANALYSE_SIDE = 1600;

const S = {
  orig: null,       // { canvas, url, settings, name }
  cur: null,        // working copy { canvas, url }  (differs from orig after straighten or crop)
  settings: null,   // EXIF settings or form settings
  settingsSource: 'none',
  picked: new Set(), focus: new Set(), text: '', staged: null, stageToken: 0,
  m: null, ev: null, assets: {},
  ov: { grid: 'off', subject: false, suggest: false, lines: false, horizon: false, focus: false, zebra: false, space: false, heat: false, dust: false, crop: null },
  cmp: false, cb: 'off', ratio: null,
  crops: [], token: 0,
};

/* ----------------------------------------------------------- notices */
function notice(msg) { const n = $('notice'); n.textContent = msg || ''; n.hidden = !msg; }
function busy(on, msg) { if (msg) $('busy-t').textContent = msg; $('busy').hidden = !on; }
let toastT;
export function toast(msg) {
  let t = $('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 7000);
}

/* ------------------------------------------------------------- intent */
function buildChips() {
  const chip = (attr, id, label, title) => `<button type="button" class="chip" ${attr}="${id}" aria-pressed="false"${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</button>`;
  const group = (n, title, id, inner) => `<div class="goal-group"><p class="chips-l" id="g-${id}"><span>${n}</span>${title}</p><div class="chips" role="group" aria-labelledby="g-${id}">${inner}</div></div>`;
  $('chips').innerHTML = GOAL_SECTIONS.map((s, i) => group(`0${i + 1}`, s.title, s.id, s.ids.map((id) => chip('data-goal', id, GOAL_BY_ID[id].label, GOAL_BY_ID[id].blurb)).join(''))).join('')
    + group('03', 'What do you want to improve?', 'focus', FOCUS_AREAS.map((f) => chip('data-focus', f.id, f.label)).join(''));
  $('chips').addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    const set = b.dataset.goal ? S.picked : S.focus, id = b.dataset.goal || b.dataset.focus; set.has(id) ? set.delete(id) : set.add(id);
    intentChanged();
  });
  $('auto-goal').addEventListener('click', () => { S.picked.clear(); S.focus.clear(); S.text = ''; $('intent').value = ''; intentChanged(); });
  let t; $('intent').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { S.text = $('intent').value; intentChanged(); }, 250); });
}
function syncChips() {
  document.querySelectorAll('.chip[data-goal]').forEach((x) => x.setAttribute('aria-pressed', S.picked.has(x.dataset.goal)));
  document.querySelectorAll('.chip[data-focus]').forEach((x) => x.setAttribute('aria-pressed', S.focus.has(x.dataset.focus)));
  $('auto-goal').setAttribute('aria-pressed', !S.picked.size && !S.focus.size && !S.text.trim());
}
function currentGoals() { return parseIntent(S.text, [...S.picked]); }
function intentChanged() {
  const p = currentGoals(), r = $('read'); syncChips();
  r.classList.toggle('warn', p.unknown);
  if (p.matched.length) r.innerHTML = `Judging it as: <b>${p.matched.map((x) => esc(x.label)).join(', ')}</b>`;
  else if (p.unknown) r.textContent = 'No goal recognised yet. Try words like portrait, landscape, street, silhouette, minimal or night, or pick a chip.';
  else r.textContent = '';
  if (S.m) refresh();
}

/* ---------------------------------------------------------- loading */
function canvasFrom(src, maxSide) {
  const w0 = src.width, h0 = src.height, k = Math.min(1, maxSide / Math.max(w0, h0)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height); return c;
}
const toUrl = (canvas) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(URL.createObjectURL(b)) : rej(new Error('encode'))), 'image/jpeg', 0.92));
function rgbaOf(canvas) { const c = canvasFrom(canvas, ANALYSE_SIDE), d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height); return { w: c.width, h: c.height, data: d.data }; }

async function decode(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fall back to <img> */ }
  const url = URL.createObjectURL(file);
  try { const img = new Image(); img.decoding = 'async'; img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

const PICTURE = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;
export const looksOpenable = (f) => /^image\//.test(f.type) || PICTURE.test(f.name) || RAW_EXT.test(f.name);

/** Opens any supported file. Returns { bmp, exifBuf, via } or throws an Error whose message is safe to show. */
export async function openBitmap(file) {
  if (RAW_EXT.test(file.name)) {
    const jpg = embeddedJpeg(await file.arrayBuffer());
    if (!jpg) throw new Error('This RAW file has no full-size preview inside it. Export a JPEG from your RAW editor and open that.');
    const blob = new Blob([jpg], { type: 'image/jpeg' });
    return { bmp: await decode(blob), exifBuf: jpg.buffer.slice(jpg.byteOffset, jpg.byteOffset + Math.min(jpg.length, 262144)), via: 'the preview built into the RAW file' };
  }
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer()), heic = isHeic(file.name, file.type, head);
  // HEIC, PNG and WebP can keep their details near the end of the file, so read more of those.
  try { return { bmp: await decode(file), exifBuf: await file.slice(0, /jpe?g/i.test(file.type + file.name) ? 262144 : 8 * 1024 * 1024).arrayBuffer(), via: heic ? 'HEIC' : '' }; }
  catch (e) {
    if (heic) throw new Error('This browser cannot open HEIC photos. Safari on iPhone, iPad and Mac can. On Android, set the camera to JPEG or share the photo as a JPEG.');
    throw e;
  }
}

async function loadFile(file, { direct = false } = {}) {
  if (!file) return;
  if (location.hash === '#library') location.hash = 'studio';
  notice('');
  if (!looksOpenable(file)) return notice('That does not look like a picture. Choose a JPEG, PNG, WebP, HEIC or camera RAW file.');
  if (file.size > MAX_BYTES) return notice('That file is over 60 MB. Export a smaller copy and try again.');
  const token = ++S.stageToken; busy(true, 'Opening your photo…');
  try {
    const { bmp, exifBuf, via } = await openBitmap(file);
    if (token !== S.stageToken) return;
    const settings = exifBuf ? safe(() => parseExif(exifBuf)) : null;
    S.staged = { canvas: canvasFrom(bmp, KEEP_SIDE), settings, via, file, w: bmp.width, h: bmp.height };
    busy(false);
    if (direct) await analyseStaged(); else showStage();
  } catch (e) {
    if (token !== S.stageToken) return;
    console.error(e); busy(false);
    const msg = /^(This|Focal)/.test(e.message) ? e.message : 'Focal could not open that file. Export it as a JPEG or PNG and try again.'; notice(msg); toast(msg);
  }
}

/* Where the goal panel lives: on the landing page, beside the preview, or folded into the report. */
function placeIntent(where) {
  const intent = document.querySelector('section.intent');
  if (where === 'landing') $('goal-home').append(intent);
  else if (where === 'stage') $('stage-goals').append(intent);
  else {
    let d = document.querySelector('.goalbox');
    if (!d) { d = document.createElement('details'); d.className = 'goalbox'; d.innerHTML = '<summary>Your goal</summary>'; document.querySelector('.report').insertBefore(d, $('simple')); }
    d.append(intent);
  }
}
const bytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
function showStage() {
  const s = S.staged, cv = $('stagecv'), small = canvasFrom(s.canvas, 1400);
  cv.width = small.width; cv.height = small.height; cv.getContext('2d').drawImage(small, 0, 0);
  const rows = [['File', s.file.name || 'Pasted image'], ['Dimensions', `${s.w} × ${s.h} px`], ['Size', bytes(s.file.size)], ['Camera', s.settings?.camera], ['Note', s.via && s.via !== 'HEIC' ? `Read from ${s.via}` : null]].filter(([, v]) => v);
  $('stage-meta').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
  document.body.classList.add('staging'); document.body.classList.remove('has-photo', 'multi-mode', 'lights-out');
  $('empty').hidden = true; $('result').hidden = true; $('multi').hidden = true; $('stage').hidden = false;
  placeIntent('stage'); window.scrollTo({ top: 0 }); $('stage-h').focus({ preventScroll: true });
}
function closeStage() { S.staged = null; S.stageToken++; document.body.classList.remove('staging'); $('stage').hidden = true; }
function removeStaged() {
  closeStage();
  if (S.m) { document.body.classList.add('has-photo'); $('result').hidden = false; placeIntent('report'); redraw(); }
  else { $('empty').hidden = false; placeIntent('landing'); $('drop').focus({ preventScroll: true }); }
}
async function analyseStaged() {
  const s = S.staged; if (!s) return;
  closeStage(); $('empty').hidden = true; S.pendingFile = s.file; const token = ++S.token;
  try {
    await start(s.canvas, s.settings, s.file.name);
    if (token !== S.token) return;
    if (s.via && s.via !== 'HEIC') toast(`Opened from ${s.via}. Results come from that preview, not the raw sensor data.`);
    else if (s.via === 'HEIC' && !s.settings) toast('No camera details were found in this HEIC photo. Type the settings in the Camera tab for that advice.');
  } catch (e) { console.error(e); busy(false); $('empty').hidden = !!S.m; notice('Focal could not analyse that photo. Try a JPEG or PNG copy.'); }
}
$('analysebtn').addEventListener('click', analyseStaged);
$('removebtn').addEventListener('click', removeStaged);
const safe = (fn) => { try { return fn(); } catch { return null; } };

async function start(canvas, settings, name) {
  const token = S.token;
  S.vision = null; S.ai = null;
  if (S.orig) URL.revokeObjectURL(S.orig.url); if (S.cur && S.cur !== S.orig) URL.revokeObjectURL(S.cur.url);
  const url = await toUrl(canvas);
  S.orig = { canvas, url, settings, name, file: S.pendingFile || null }; S.pendingFile = null; S.cur = S.orig;
  S.settings = settings; S.settingsSource = settings ? 'exif' : 'none';
  S.ov = { ...S.ov, crop: null };
  await analyseCurrent(token, true);
}

async function analyseCurrent(token, fresh) {
  busy(true, 'Measuring light, sharpness and composition…');
  await new Promise((r) => setTimeout(r, 30));
  const photo = $('photo');
  photo.src = S.cur.url; await photo.decode().catch(() => {});
  if (token !== S.token) return;
  const pixels = rgbaOf(S.cur.canvas), canvas = S.cur.canvas;
  // Show the pixel report at once, then deepen it when the on-device models have looked at the picture.
  S.m = analyze(pixels);
  S.assets = {}; S.looking = true;
  if (fresh) for (const k of ['suggest', 'seen', 'subject', 'lines', 'horizon', 'focus', 'zebra', 'space', 'heat', 'dust']) S.ov[k] = false;
  busy(false); $('result').hidden = false; enterWorkspace();
  refresh(!!fresh);
  if (fresh) $('result').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  const vision = await look(canvas);
  if (token !== S.token) return;
  S.looking = false; S.vision = vision;
  if (vision) { S.m = analyze(pixels, { vision }); S.assets = {}; }
  refresh();
  if (fresh) { try { hist.record(localStorage, S.orig.name, S.ev); } catch { /* storage blocked */ } renderProgress(); }
}

/* ---------------------------------------------------------- render */
function refresh(first) {
  const goals = currentGoals().goals;
  S.ev = evaluate(S.m, { goals, settings: S.settings });
  S.crops = suggestCrops(S.m); S.sugg = suggestGoal(S.m);
  renderScore(); renderSeen(); renderDetails(); renderFirst(); renderPanels(); renderLcd(); syncTools();
  drawHist($('hist'), S.m.light, S.cur.canvas); redraw();
  if (first) selectTab('overview', false);
}

const band = (v) => (v >= 75 ? 'var(--good)' : v >= 55 ? 'var(--warn)' : 'var(--bad)');
function verdict(v) { return v >= 82 ? 'Strong picture' : v >= 70 ? 'Good, with a few fixes' : v >= 50 ? 'Needs some work' : 'Needs a rethink'; }

function renderScore() {
  const r = S.ev; $('big').textContent = r.overall; $('big').style.setProperty('--c', band(r.overall)); $('big').style.setProperty('--p', r.overall); $('verdict').textContent = verdict(r.overall);
  $('bars').innerHTML = Object.entries(r.scores).map(([g, v]) => `<div class="bar"><b>${GROUP_LABEL[g]}</b><span class="track"><span class="fill" style="width:${v}%;--c:${band(v)}"></span></span><em>${v}</em></div>`).join('');
  const gl = $('goalline'), p = currentGoals();
  if (r.goalMatch != null) { gl.hidden = false; gl.innerHTML = `<b>Fit for your goal: ${r.goalMatch}/100.</b> Judged as ${p.matched.map((x) => esc(x.label)).join(', ')}.${r.intents.length ? ` ${r.intents.length} thing${r.intents.length > 1 ? 's' : ''} that would normally count against it ${r.intents.length > 1 ? 'are' : 'is'} marked as deliberate.` : ''}`; }
  else if (S.sugg && !S.picked.size && !S.text.trim() && GOAL_BY_ID[S.sugg.id]) {
    const g = GOAL_BY_ID[S.sugg.id]; gl.hidden = false;
    gl.innerHTML = `<b>This could be ${/^[aeiou]/i.test(g.label) ? 'an' : 'a'} ${esc(g.label.toLowerCase())} picture</b> (${esc(S.sugg.why)}). It is only a guess. <button type="button" class="chip" id="acceptsugg">Judge it as ${esc(g.label.toLowerCase())}</button>`;
    $('acceptsugg').addEventListener('click', () => { S.picked.add(g.id); intentChanged(); });
  } else gl.hidden = true;
  requestAnimationFrame(() => document.querySelectorAll('#bars .fill').forEach((f) => { f.style.width = f.style.width; }));
}

const OV_FOR = { zebra: 'zebra', focus: 'focus', horizon: 'horizon', lines: 'lines', subject: 'subject', space: 'space', grid: 'grid', seen: 'seen' };
const ICON_PATHS = {
  comp: '<rect x="2.5" y="2.5" width="11" height="11" rx="1"/><path d="M6.2 2.5v11M9.8 2.5v11M2.5 6.2h11M2.5 9.8h11"/>',
  light: '<circle cx="8" cy="8" r="2.6"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>',
  focus: '<path d="M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3"/><circle cx="8" cy="8" r="1.6"/>',
  colour: '<circle cx="6" cy="6.2" r="3.4"/><circle cx="10" cy="6.2" r="3.4"/><circle cx="8" cy="9.8" r="3.4"/>',
  impact: '<path d="M8 1.8l1.7 3.9 4.1.4-3.1 2.8.9 4.1L8 10.8l-3.6 2.2.9-4.1L2.2 6.1l4.1-.4Z"/>'
};
const gicon = (g) => (ICON_PATHS[g] ? `<svg class="gi" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[g]}</svg>` : '');
function showBtn(f) { return OV_FOR[f.overlay] ? `<button type="button" class="btn ghost small" data-show="${OV_FOR[f.overlay]}">Show on photo</button>` : ''; }

const lessonLink = (f) => { const l = f.state === 'issue' && lessonIn(f.id); return l ? `<a class="splink" href="${l.href}">Shutterpath lesson: ${esc(l.name)} →</a>` : ''; };
function focusList() {
  const areas = FOCUS_AREAS.filter((a) => S.focus.has(a.id)); if (!areas.length) return null;
  const groups = new Set(areas.flatMap((a) => a.groups)), settings = S.focus.has('settings');
  const wanted = (f) => (SETTINGS_IDS.includes(f.id) ? settings : groups.has(f.group));
  return { areas, list: S.ev.findings.filter((f) => f.state === 'issue' && wanted(f)).sort(order).slice(0, 3) };
}
function renderFirst() {
  const el = $('first'), focus = focusList(), items = (list) => `<ol>${list.map((f) => `<li><div><b>${esc(f.title)}</b><p>${esc(f.fix || f.summary)}</p>${lessonLink(f)}</div>${showBtn(f)}</li>`).join('')}</ol>`;
  const rest = S.ev.fixFirst.filter((f) => !focus?.list.some((x) => x.id === f.id));
  let html = '';
  if (focus) {
    const names = focus.areas.map((a) => a.label.toLowerCase()).join(', ');
    html += `<h2>You asked about ${esc(names)}</h2>${focus.list.length ? items(focus.list) : '<p class="none">The checks found no problem there.</p>'}<p class="focus-links">${focus.areas.map((a) => `<button type="button" class="btn ghost small" data-tab="${a.tab}">Open ${esc(a.label.toLowerCase())}</button>`).join('')}</p>`;
  }
  if (!focus) html = `<h2>Fix first</h2>${rest.length ? items(rest) : '<p class="none">Nothing big stands out. Check the tabs for finer points.</p>'}`;
  else if (rest.length) html += `<h2 class="also">Also worth fixing</h2>${items(rest)}`;
  el.innerHTML = html;
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; const id = b.dataset.tab; if ($('t-' + id).hidden) setSimple(false); selectTab(id); });

function card(f) {
  const cls = f.state === 'good' ? 'good' : f.state === 'intent' ? 'intent' : f.state === 'info' ? 'info' : f.severity >= 0.6 ? 'sev-hi' : 'sev-lo';
  const conf = f.confidence === 'estimated' ? '<span class="tag est" title="A rule of thumb that can be wrong">estimate</span>' : '<span class="tag ok" title="Read straight from the pixels">measured</span>';
  const st = f.state === 'intent' ? '<span class="tag intent">deliberate</span>' : '';
  const note = f.state === 'intent' ? `<p class="intent-note">Counted as deliberate for ${esc(f.intent.goal)}: ${esc(f.intent.text)}</p>` : '';
  const more = f.why || f.fix ? `<details><summary>Why and what to do</summary>${f.why ? `<p>${esc(f.why)}</p>` : ''}${f.fix ? `<p><b>Try:</b> ${esc(f.fix)}</p>` : ''}</details>` : '';
  const L = lessonFor(f.id), learn = L ? `<details class="learn"><summary>Learn: what this means</summary>${L.fig || ''}<p>${esc(L.text)}</p></details>` : '';
  const act = showBtn(f) ? `<div class="act">${showBtn(f)}</div>` : '';
  return `<article class="f ${cls}"><div class="f-head">${gicon(f.group)}<h4>${esc(f.title)}</h4>${f.measure ? `<span class="tag">${esc(f.measure)}</span>` : ''}${conf}${st}</div><p>${esc(f.summary)}</p>${note}${more}${learn}${lessonLink(f)}${act}</article>`;
}
const order = (a, b) => ({ issue: 0, intent: 1, info: 2, good: 3 }[a.state] - { issue: 0, intent: 1, info: 2, good: 3 }[b.state]) || b.effective * b.weight - a.effective * a.weight;
const cards = (fs) => fs.length ? fs.sort(order).map(card).join('') : '';

function meterSvg(ev) {
  const lo = -4, hi = 4, x = (v) => 20 + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * 460, good = ev > -1.3 && ev < 1.1;
  return `<svg viewBox="0 0 500 74" role="img" aria-label="Exposure ${ev.toFixed(1)} stops from middle grey"><rect x="20" y="22" width="460" height="14" rx="7" fill="#1b1d20"/><rect x="${x(-1.3)}" y="22" width="${x(1.1) - x(-1.3)}" height="14" fill="#4f9bff55"/><line x1="${x(0)}" y1="16" x2="${x(0)}" y2="42" stroke="#4f9bff" stroke-width="2"/><circle cx="${x(ev)}" cy="29" r="9" fill="${good ? '#4f9bff' : '#ffb84a'}" stroke="#141518" stroke-width="3"/><g fill="#aab0ba" font-size="12" font-family="ui-monospace,monospace" text-anchor="middle"><text x="20" y="62">-4 EV</text><text x="${x(0)}" y="62">middle grey</text><text x="480" y="62">+4 EV</text></g></svg>`;
}

function renderPanels() {
  const r = S.ev, m = S.m, F = r.findings, notSet = (f) => !SETTINGS_IDS.includes(f.id), group = (g) => F.filter((f) => f.group === g && notSet(f));
  const PEOPLE = ['eyesClosed', 'eyeFocus', 'groupSharp', 'faceClip', 'faceLight', 'catchlight', 'faceCut', 'headroom', 'eyeLine', 'lookRoom', 'jointCut'];
  const p = currentGoals();
  // overview
  const goalBits = r.goalMatch != null ? `<div class="setcard"><h4>Your goal</h4><p class="srcnote">Matched: ${p.matched.map((x) => esc(x.label)).join(', ')}.</p>${r.expected.length ? `<p class="srcnote">Techniques this goal usually uses:</p><ul class="chip-list">${r.expected.map((e) => `<li>${e.used ? '✓ ' : ''}${esc(e.label)}${e.used ? '' : ' (not found)'}</li>`).join('')}</ul>` : ''}${r.tips.length ? `<ul class="tips" style="margin-top:10px">${r.tips.map((t) => `<li>${esc(t.text)}</li>`).join('')}</ul>` : ''}</div>` : '';
  $('p-overview').innerHTML = `${workingCard(r)}${goalBits}${cards(F.filter((f) => notSet(f) && (f.state === 'issue' || f.state === 'intent')))}${F.some((f) => notSet(f) && f.state === 'issue') ? '' : '<p>No problems found in the measured checks.</p>'}<h3>Working well</h3>${cards(F.filter((f) => notSet(f) && f.state === 'good')) || '<p>Nothing stands out yet.</p>'}<h3>Not measured</h3><p>Focal cannot judge these, so a low score does not mean a bad photo:</p><ul class="chip-list">${r.notMeasured.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
  // composition
  const pl = r.placement, fitRows = pl ? ['thirds', 'golden', 'centred', 'diagonals'].map((k) => `<div class="fit ${pl.best.id === k ? 'best' : ''}"><b>${{ thirds: 'Rule of thirds', golden: 'Golden ratio', centred: 'Centred', diagonals: 'Diagonal' }[k]}</b><span class="track"><span class="fill" style="width:${Math.round(pl.fits[k].fit * 100)}%"></span></span><em>${Math.round(pl.fits[k].fit * 100)}</em></div>`).join('') : '';
  $('p-comp').innerHTML = `${pl ? `<div class="setcard"><h4>Where the subject sits</h4><p class="srcnote">How closely the main subject matches each classic placement (100 is exact). Turn on Subject and a grid to see it.</p><div class="fits">${fitRows}</div></div>` : '<p>No clear main subject was found, so placement was not checked.</p>'}<div id="facecard"></div>${cards(group('comp')) || '<p>No composition problems found.</p>'}`;
  // light and colour
  const c = m.colour;
  $('p-light').innerHTML = `<div class="setcard"><h4>Exposure</h4><div class="meter">${meterSvg(m.light.evMid)}</div></div>${histogramCard(r.histogram)}${cards([...group('light'), ...group('colour')])}${wbCard()}${cbCard()}${c.palette.length ? `<h3>Main colours</h3><div class="palette" role="img" aria-label="Main colours of the photo">${c.palette.map((q) => `<i style="background:${q.hex};flex:${Math.max(q.share, 0.02)}"></i>`).join('')}</div><p class="pal-l">${c.palette.map((q) => esc(q.hex)).join(' ')}</p><p>Colour scheme: ${esc(c.harmony)}. Average saturation ${Math.round(c.sat * 100)}%.</p>` : ''}`;
  // focus
  $('p-focus').innerHTML = `${cards(group('focus')) || '<p>No sharpness problems found.</p>'}<div class="setcard"><h4>See where it is sharp</h4><p class="srcnote"><b>Focus</b> outlines the sharpest edges in cyan. <b>Sharpness map</b> colours every part of the frame from soft (red) to sharp (blue), so you can see exactly where the focus landed.</p><div class="row"><button type="button" class="btn ghost small" data-show="heat">Show sharpness map</button><button type="button" class="btn ghost small" data-show="focus">Show focus edges</button></div></div>${dustCard()}${lensCard()}`;
  // settings
  renderSettings(F.filter((f) => SETTINGS_IDS.includes(f.id)));
  // crops
  renderCrops(); renderEdits(); renderLearn(); renderSubject(F.filter((f) => PEOPLE.includes(f.id))); renderJudge(); if (!S.ai?.busy) renderAi(); renderInspectTab();
  // techniques
  const groups = {}; for (const t of r.techniques) (groups[t.group] ||= []).push(t);
  $('p-tech').innerHTML = `${eyeCard()}<p>${r.techniques.filter((t) => t.used).length} of ${r.techniques.length} techniques found. Estimates are marked.</p>` + Object.entries(groups).map(([g, ts]) => `<div class="tgroup"><h3>${esc(g)}</h3>${ts.map((t) => `<details class="tech ${t.used ? 'used' : ''}"><summary><span class="mk" aria-hidden="true">${t.used ? '✓' : ''}</span><span>${esc(t.label)}<span class="visually-hidden">${t.used ? ' (found)' : ' (not found)'}</span></span><span class="tag ${t.confidence === 'estimated' ? 'est' : ''}">${t.confidence === 'estimated' ? 'estimate' : 'measured'}</span></summary><div class="body"><span>${esc(t.detail)}</span><span><b>How:</b> ${esc(t.how)}</span></div></details>`).join('')}</div>`).join('');
}

/* ------------------------------------------------ inspect: colour scope and edit checks */
let inspected = null;
async function renderInspectTab() {
  const el = $('p-inspect'), canvas = S.cur.canvas, key = canvas;
  if (inspected === key) return;
  inspected = key;
  const { renderInspect } = await import('./inspect.js');
  if (inspected !== key) return;
  renderInspect(el, { canvas, file: S.cur === S.orig ? S.orig.file : null, palette: S.m.colour.palette, harmony: S.m.colour.harmony?.name || (typeof S.m.colour.harmony === 'string' ? S.m.colour.harmony : ''), esc, token: key, stale: (t) => t !== S.cur.canvas });
}

/* ------------------------------------------------ Gemini second opinion */
const stored = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const store = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* storage blocked */ } };
function aiAnswer() {
  const a = S.ai; if (!a) return '';
  if (a.busy) return '<p class="srcnote looking"><span class="spin" aria-hidden="true"></span>Gemini is looking at your photo…</p>';
  if (a.error) return `<p class="srcnote warn" role="alert">${esc(a.error)}</p>`;
  const r = a.reply, li = (items) => `<ul class="plain">${items.join('')}</ul>`;
  return `<div class="setcard ai-reply"><h4>Gemini’s opinion</h4><p>${esc(r.summary)}</p>${r.story ? `<p class="srcnote"><b>Story:</b> ${esc(r.story)}</p>` : ''}
    ${r.strengths.length ? `<p class="srcnote"><b>Working well</b></p>${li(r.strengths.map((x) => `<li>${esc(x)}</li>`))}` : ''}
    ${r.improvements.length ? `<p class="srcnote"><b>To improve</b></p>${li(r.improvements.map((x) => `<li><b>${esc(x.issue)}</b> ${esc(x.how)}</li>`))}` : ''}
    ${r.nextShot ? `<p class="srcnote"><b>Next shot:</b> ${esc(r.nextShot)}</p>` : ''}${r.edit ? `<p class="srcnote"><b>Edit:</b> ${esc(r.edit)}</p>` : ''}
    <p class="srcnote">Written by an AI model. It can be wrong.</p></div>`;
}
const STARTERS = ['Why does this photograph look flat?', 'How could I have shot this differently?', 'What should I practise next?'];
document.addEventListener('click', (e) => { const q = e.target.closest('[data-ask]'); if (!q) return; S.aiQuestion = q.dataset.ask; const box = q.closest('form').querySelector('[name=question]'); box.value = S.aiQuestion; box.focus(); });
function renderAi() {
  const saved = stored(KEY_STORE), key = S.aiKey ?? saved;
  $('p-ai').innerHTML = `<div class="setcard"><h4>Ask Focal</h4><p class="srcnote">Ask about this photo, or leave the question empty for a critique of expression, story, timing and originality. Answers come from Google’s Gemini.</p>
    <p class="srcnote warn">Pressing the button sends this photo to Google, along with your goal and Focal’s scores. On a free key, Google may use it to improve its products and people may review it. Google requires API users to be 18 or over.</p>
    <form id="aiform" class="aiform" autocomplete="off">
      <div class="chips">${STARTERS.map((q) => `<button type="button" class="chip" data-ask="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <label>Your question<textarea name="question" rows="2" maxlength="300" placeholder="Why does my subject look slightly soft?">${esc(S.aiQuestion || '')}</textarea></label>
      <label>Your Gemini API key<input name="key" type="password" spellcheck="false" autocomplete="off" value="${esc(key)}" placeholder="Paste it here, nowhere else"></label>
      <label>Model<input name="model" spellcheck="false" value="${esc(S.aiModel || DEFAULT_MODEL)}"></label>
      <label class="check"><input type="checkbox" name="remember" ${saved ? 'checked' : ''}> Remember the key in this browser (do not tick on a shared computer)</label>
      <div class="row"><button class="btn" type="submit" ${S.ai?.busy ? 'disabled' : ''}>Send to Gemini</button><button class="btn ghost" type="button" id="aiforget">Forget key</button></div>
    </form><p class="srcnote">Get a key from <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio</a>.</p></div>${aiAnswer()}`;
}
async function askGemini(form) {
  const f = new FormData(form), key = String(f.get('key') || '').trim(), model = String(f.get('model') || '').trim() || DEFAULT_MODEL;
  S.aiKey = key; S.aiModel = model; S.aiQuestion = String(f.get('question') || '').trim(); store(KEY_STORE, f.get('remember') ? key : '');
  const token = S.token, ask = (S.ai = { busy: true }); renderAi();
  try {
    const jpegBase64 = canvasFrom(S.cur.canvas, 1280).toDataURL('image/jpeg', 0.85).split(',')[1];
    const prompt = buildPrompt({ question: S.aiQuestion, goals: currentGoals().goals.map((g) => g.label), intent: S.text, scene: S.m.scene.detected ? S.m.scene : null, scores: S.ev.scores, findings: S.ev.findings, rating: S.vision?.rating });
    const reply = await critique({ key, model, jpegBase64, prompt });
    if (token !== S.token || S.ai !== ask) return;
    S.ai = { reply };
  } catch (e) { if (token !== S.token || S.ai !== ask) return; S.ai = { error: e.message }; }
  renderAi();
}
document.addEventListener('submit', (e) => { if (e.target.id === 'aiform') { e.preventDefault(); askGemini(e.target); } });
document.addEventListener('click', (e) => { if (e.target.id === 'aiforget') { store(KEY_STORE, ''); S.aiKey = ''; renderAi(); toast('Key removed from this browser.'); } });

/* settings form */
const fmt = (v) => (v == null ? '' : String(v));
function renderSettings(findings) {
  const s = S.settings || {}, src = S.settingsSource;
  const note = src === 'exif' ? 'Read from the photo\'s EXIF data. Change any value and press Check to try other numbers.' : src === 'form' ? 'Using the values you typed.' : 'No camera data was found in this file. Photos sent through chat apps, screenshots and edited copies usually lose it. Type the settings from memory to get advice on the exposure triangle.';
  const shut = s.shutter ? (s.shutter < 1 ? `1/${Math.round(1 / s.shutter)}` : String(s.shutter)) : '';
  const sel = (v, opts) => opts.map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('');
  const meta = src === 'exif' ? describeSettings(S.settings).filter(([k]) => ['Camera', 'Lens'].includes(k)).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' · ') : '';
  $('p-set').innerHTML = `<div class="setcard"><h4>Camera settings</h4><p class="srcnote">${esc(note)}</p>${meta ? `<p class="srcnote">${meta}</p>` : ''}<form id="setform" class="setform" autocomplete="off">
    <label>Aperture<input name="aperture" inputmode="decimal" placeholder="f/1.8" value="${esc(s.aperture ? `f/${+s.aperture.toFixed(1)}` : '')}"></label>
    <label>Shutter<input name="shutter" inputmode="text" placeholder="1/250" value="${esc(shut)}"></label>
    <label>ISO<input name="iso" inputmode="numeric" placeholder="100" value="${esc(fmt(s.iso))}"></label>
    <label>Focal length (mm)<input name="focal" inputmode="decimal" placeholder="24" value="${esc(s.focal ? Math.round(s.focal) : '')}"></label>
    <label>35 mm equivalent<input name="focal35" inputmode="decimal" placeholder="same as focal length" value="${esc(s.focal35 ? Math.round(s.focal35) : '')}"></label>
    <label>Exposure compensation<input name="ev" inputmode="decimal" placeholder="0" value="${esc(s.ev != null ? s.ev : '')}"></label>
    <label>White balance<select name="wb">${sel(s.wb || '', [['', 'Not sure'], ['auto', 'Auto'], ['manual', 'Manual or preset']])}</select></label>
    <label>Flash<select name="flash">${sel(s.flash == null ? '' : s.flash ? 'on' : 'off', [['', 'Not sure'], ['off', 'Did not fire'], ['on', 'Fired']])}</select></label>
    <div class="row wide" style="grid-column:1/-1"><button class="btn" type="submit">Check these settings</button><button class="btn ghost" type="button" id="setclear">Clear</button></div></form></div>
    ${cards(findings) || `<p>${S.settings ? 'No problems found with these settings.' : 'Enter at least an aperture, shutter speed or ISO to see advice.'}</p>`}${playbookHtml()}`;
}
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'setform') return; e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target).entries()); S.settings = settingsFromForm(f); S.settingsSource = S.settings ? 'form' : 'none';
  const keep = $('tabs').querySelector('[aria-selected="true"]').id; refresh(); selectTab(keep.slice(2), false);
});
document.addEventListener('click', (e) => {
  if (e.target.id === 'setclear') { S.settings = null; S.settingsSource = 'none'; refresh(); selectTab('set', false); }
});

/* crops */
function ratioOut() {
  if (!S.ratio) return '';
  const r = RATIOS.find((x) => x.id === S.ratio), c = cropForRatio(S.m, r.r); S.ratioCrop = c;
  return `<p class="srcnote"><b>${esc(r.label)}</b>: ${c.px.w} × ${c.px.h} px.${c.keepsSubject ? '' : ' This shape cannot hold your whole subject, so it would cut into it.'}${c.score != null ? ` Composition score of the crop: ${c.score}/100.` : ''}</p><div class="row"><button type="button" class="btn small" data-applyratio>Apply crop</button><button type="button" class="btn ghost small" data-hideratio>Hide preview</button></div>`;
}
function ratioBlock() {
  return `<div class="setcard"><h4>Crop to a ratio</h4><p class="srcnote">One tap gives an exact shape, placed to keep your subject whole and on a strong point. Use it for Instagram, stories, prints or screens. Shown on the photo until you apply it.</p><div class="chips" id="ratios" role="group" aria-label="Crop shapes">${RATIOS.map((r) => `<button type="button" class="chip" data-ratio="${r.id}" aria-pressed="${S.ratio === r.id}">${esc(r.label)}</button>`).join('')}</div><div id="ratioout">${ratioOut()}</div></div>`;
}
function renderCrops() {
  const el = $('p-crops');
  if (S.ratio && S.ov.crop == null) S.ratio = null; // the preview was cleared by an edit
  if (!S.crops.length) { el.innerHTML = ratioBlock() + '<p>No suggested crop clearly improves this photo. That is a good sign: the framing already works, or there is no single clear subject to build a crop around.</p>'; return; }
  el.innerHTML = ratioBlock() + `<h3>Suggested crops</h3><p>Tested against placement, balance and what they would cut off. Preview shows the crop on your photo. Nothing is changed until you apply it.</p><div class="crops">${S.crops.map((c, i) => `<div class="crop"><canvas data-crop="${i}" aria-hidden="true"></canvas><div><h4>${esc(c.label)} <span class="gain">+${c.gain}</span></h4><p>This ${esc(c.why)}. Result: ${c.px.w} × ${c.px.h} px.</p></div><div class="act"><button type="button" class="btn ghost small" data-preview="${i}">Preview</button><button type="button" class="btn small" data-apply="${i}">Apply crop</button></div></div>`).join('')}</div>`;
  const img = $('photo');
  el.querySelectorAll('canvas[data-crop]').forEach((cv) => {
    const c = S.crops[+cv.dataset.crop].rect, nw = img.naturalWidth, nh = img.naturalHeight, tw = 224, th = Math.round(tw * (c.h * nh) / (c.w * nw));
    cv.width = tw; cv.height = Math.max(1, Math.min(224, th)); cv.getContext('2d').drawImage(img, c.x * nw, c.y * nh, c.w * nw, c.h * nh, 0, 0, cv.width, cv.height);
  });
}
document.addEventListener('click', (e) => {
  const rb = e.target.closest('[data-ratio]');
  if (rb) { S.ratio = S.ratio === rb.dataset.ratio ? null : rb.dataset.ratio; document.querySelectorAll('[data-ratio]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.ratio === S.ratio)); $('ratioout').innerHTML = ratioOut(); S.ov.crop = S.ratio ? S.ratioCrop.rect : null; redraw(); $('frame').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  if (e.target.closest('[data-applyratio]') && S.ratioCrop) applyCrop(S.ratioCrop.rect);
  if (e.target.closest('[data-hideratio]')) { S.ratio = null; S.ov.crop = null; renderCrops(); redraw(); }
});
document.addEventListener('click', (e) => {
  const pv = e.target.closest('[data-preview]'), ap = e.target.closest('[data-apply]');
  if (pv) { const i = +pv.dataset.preview, on = S.ov.crop !== S.crops[i].rect; S.ov.crop = on ? S.crops[i].rect : null; el_pv(on, pv); redraw(); $('frame').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  if (ap) applyCrop(S.crops[+ap.dataset.apply].rect);
});
function el_pv(on, btn) { document.querySelectorAll('[data-preview]').forEach((b) => (b.textContent = 'Preview')); if (on) btn.textContent = 'Hide preview'; }

/* --------------------------------------------------------- edits */
async function editTo(canvas) {
  const token = ++S.token, old = S.cur; S.ov.crop = null; S.ratio = null; S.cmp = true;
  S.ai = null;
  const url = await toUrl(canvas); if (old !== S.orig) URL.revokeObjectURL(old.url);
  S.cur = { canvas, url }; await analyseCurrent(token, false);
}
function applyCrop(r) {
  const src = S.cur.canvas, w = Math.max(1, Math.round(r.w * src.width)), h = Math.max(1, Math.round(r.h * src.height)), c = document.createElement('canvas');
  c.width = w; c.height = h; c.getContext('2d').drawImage(src, Math.round(r.x * src.width), Math.round(r.y * src.height), w, h, 0, 0, w, h); editTo(c);
}
function straighten(deg) {
  const src = S.cur.canvas, { w, h } = straightenSize(src.width, src.height, deg), W = Math.max(1, Math.floor(w)), H = Math.max(1, Math.floor(h)), c = document.createElement('canvas');
  c.width = W; c.height = H; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.translate(W / 2, H / 2); g.rotate(deg * Math.PI / 180); g.drawImage(src, -src.width / 2, -src.height / 2); editTo(c);
}
function restore() { S.cmp = false; S.ratio = null; const token = ++S.token; S.ai = null; if (S.cur !== S.orig) URL.revokeObjectURL(S.cur.url); S.cur = S.orig; S.ov.crop = null; analyseCurrent(token, false); }
function save() {
  S.cur.canvas.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `focal-${(S.orig.name || 'photo').replace(/\.[^.]+$/, '')}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/jpeg', 0.93);
}
$('straighten').addEventListener('click', () => { const f = S.ev.findings.find((x) => x.id === 'horizon' && x.rotate); if (f) straighten(f.rotate); });
$('restore').addEventListener('click', restore);
$('compare').addEventListener('click', () => { S.cmp = !S.cmp; syncCompare(); });

/* --------------------------------------------- colour and dust tools */
function wbCard() {
  const w = whiteBalance(S.m);
  return `<div class="setcard"><h4>White balance</h4><p class="srcnote">${esc(w.summary)}</p>${w.advice ? `<p class="srcnote">${esc(w.advice)}</p>` : ''}${w.warning ? `<p class="srcnote warn">${esc(w.warning)}</p>` : ''}${w.neutral ? '' : '<div class="row"><button type="button" class="btn small" id="wbfix">Preview neutral white balance</button></div>'}</div>`;
}
function cbNote() {
  if (S.cb === 'off') return '';
  const sep = cbSeparation(rgbaOf(S.cur.canvas), S.m.subject, S.cb);
  if (!sep) return 'No clear main subject was found, so there is nothing to compare against its background.';
  const kept = Math.round(sep.kept * 100);
  return sep.blends ? `<b>The subject may blend into its background.</b> Only ${kept}% of its colour difference survives for this kind of colour vision. Add brightness contrast, not only a colour change.` : `The subject still stands out: ${Math.min(kept, 100)}% of its colour difference from the background is kept.`;
}
function cbCard() {
  const opts = [['off', 'Normal vision'], ...Object.entries(CB).map(([k, v]) => [k, v.label])];
  return `<div class="setcard"><h4>Colour-blind preview</h4><p class="srcnote">About 1 in 12 men see colour differently. Preview your picture the way they might, to check it still reads.</p><label class="sel"><span>View as</span><select id="cbsel">${opts.map(([k, l]) => `<option value="${k}" ${S.cb === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label><p class="srcnote" id="cbnote">${cbNote()}</p></div>`;
}
function dustCard() {
  return `<div class="setcard"><h4>Dust spots</h4><p class="srcnote">Sensor dust shows as small, dark, round blobs in smooth areas such as sky. Focal rings isolated ones. They are only possible spots, so check at 100% before cleaning anything.</p><div class="row"><button type="button" class="btn ghost small" data-show="dust">Look for dust spots</button></div><p class="srcnote" id="dustnote"></p></div>`;
}
function ensureDust() {
  if (!S.ov.dust || S.assets.dust) return;
  const d = dustSpots(rgbaOf(S.cur.canvas), S.m.noise.sigma || 0); S.assets.dust = d;
  const note = d.usable ? (d.count ? `${d.count} possible spot${d.count === 1 ? '' : 's'} ringed on the photo.` : 'No dust-like spots found in the smooth areas.') : 'This photo has too little smooth area (sky, a plain wall) to look for dust reliably.';
  if (!d.usable) { S.ov.dust = false; syncTools(); }
  const n = $('dustnote'); if (n) n.textContent = note; toast(note);
}
function applyCb() {
  let cv = $('cbview');
  if (S.cb === 'off' || S.cmp) { if (cv) cv.hidden = true; return; }
  if (!cv) { cv = document.createElement('canvas'); cv.id = 'cbview'; cv.setAttribute('aria-hidden', 'true'); $('frame').insertBefore(cv, $('overlay')); }
  const c = canvasFrom(S.cur.canvas, 1400), im = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height), sim = simulateCB({ w: c.width, h: c.height, data: im.data }, S.cb);
  cv.width = c.width; cv.height = c.height; cv.getContext('2d').putImageData(new ImageData(sim.data, sim.w, sim.h), 0, 0); cv.hidden = false;
}
function fixColour() {
  const src = S.cur.canvas, d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, src.width, src.height);
  const out = applyGains({ w: src.width, h: src.height, data: d.data }, whiteBalance(S.m).gains), c = document.createElement('canvas');
  c.width = src.width; c.height = src.height; c.getContext('2d').putImageData(new ImageData(out.data, out.w, out.h), 0, 0); editTo(c);
}
document.addEventListener('click', (e) => { if (e.target.id === 'wbfix' || e.target.hasAttribute?.('data-wbfix')) fixColour(); });
document.addEventListener('change', (e) => { if (e.target.id === 'cbsel') { S.cb = e.target.value; S.cmp = false; syncCompare(); const n = $('cbnote'); if (n) n.innerHTML = cbNote(); } });

/* ------------------------------------------------ before and after */
function ensureCmp() {
  let c = $('cmp'); if (c) return c;
  c = document.createElement('div'); c.id = 'cmp'; c.hidden = true;
  c.innerHTML = '<img id="cmp-before" alt="Your original photo, before the edit" draggable="false"><input type="range" id="cmp-r" min="0" max="100" step="1" value="50" aria-label="Compare before and after. Move the slider left or right."><div class="cmp-h" aria-hidden="true"><i></i></div><span class="cmp-l b" aria-hidden="true">Before</span><span class="cmp-l a" aria-hidden="true">After</span>';
  $('frame').append(c); $('cmp-r').addEventListener('input', (e) => setCmp(+e.target.value)); setCmp(50); return c;
}
function setCmp(v) { $('cmp-before').style.clipPath = `inset(0 ${100 - v}% 0 0)`; c_h().style.left = v + '%'; $('cmp-r').value = v; }
const c_h = () => document.querySelector('#cmp .cmp-h');
function syncCompare() {
  const edited = S.cur !== S.orig, on = edited && S.cmp, c = ensureCmp();
  c.hidden = !on; $('overlay').style.visibility = on ? 'hidden' : ''; if (on) { $('cmp-before').src = S.orig.url; setCmp(+$('cmp-r').value || 50); }
  const b = $('compare'); b.hidden = !edited; b.setAttribute('aria-pressed', on);
  applyCb();
}

/* -------------------------------------------------- progress over time */
function spark(vals) {
  if (vals.length < 2) return '';
  const W = 460, H = 70, x = (i) => 8 + (i / (vals.length - 1)) * (W - 16), y = (v) => H - 8 - (v / 100) * (H - 16);
  return `<svg viewBox="0 0 ${W} ${H}" class="spark" role="img" aria-label="Overall score of your last ${vals.length} photos, from ${vals[0]} to ${vals[vals.length - 1]}"><polyline fill="none" stroke="#4f9bff" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>${vals.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.6" fill="#4f9bff"/>`).join('')}</svg>`;
}
function renderProgress() {
  const el = $('p-progress'); if (!el) return;
  let h; try { h = hist.load(localStorage); } catch { h = { on: false, entries: [] }; }
  if (!h.on) { el.innerHTML = `<div class="setcard"><h4>Track my progress</h4><p class="srcnote">Focal can remember the scores of each photo you check and which problems it flagged, then show how you are improving, for example "tilted horizons are down 60%". It stays in this browser: only numbers and file names are saved, never your pictures, and nothing is uploaded. You can clear it any time.</p><div class="row"><button type="button" class="btn small" id="trackon">Turn on tracking</button></div></div>`; return; }
  const t = hist.trends(h.entries);
  el.innerHTML = `<div class="setcard"><h4>Your progress</h4><p class="srcnote">${h.entries.length} photo${h.entries.length === 1 ? '' : 's'} saved on this device.</p>${t.ready ? `${spark(t.series)}<p class="srcnote">Average score: <b>${t.recentMean}</b> over your last ${t.k} photos, against ${t.earlierMean} for the ${t.k} before (${t.overallDelta >= 0 ? '+' : ''}${t.overallDelta}).</p>${t.lines.length ? `<ul class="trend">${t.lines.map((l) => `<li class="${l.kind}"><span aria-hidden="true">${l.kind === 'better' ? '▲' : '▼'}</span> ${esc(l.text)}</li>`).join('')}</ul>` : '<p class="srcnote">No problem has clearly changed yet. Trends appear once a flag shows up in at least two photos.</p>'}` : `<p class="srcnote">Check ${t.need} more photo${t.need === 1 ? '' : 's'} and your trends will appear.</p>${spark(h.entries.map((e) => e.overall))}`}<div class="row"><button type="button" class="btn ghost small" id="trackoff">Turn off</button><button type="button" class="btn ghost small" id="trackclear">Clear history</button></div></div>`;
}
document.addEventListener('click', (e) => {
  const id = e.target.id; if (!['trackon', 'trackoff', 'trackclear'].includes(id)) return;
  try {
    if (id === 'trackon') { if (!hist.setOn(localStorage, true)) return toast('This browser is blocking saved data, so tracking cannot be turned on.'); if (S.ev) hist.record(localStorage, S.orig.name, S.ev); }
    if (id === 'trackoff') hist.setOn(localStorage, false);
    if (id === 'trackclear') hist.clear(localStorage);
  } catch { toast('This browser is blocking saved data.'); }
  renderProgress();
});


/* ------------------------------------------------------------- edits */
const MANUAL = ['exposure', 'shadows', 'highlights', 'contrast', 'levels', 'saturation', 'sharpen'];
function editCard(s, manual) {
  const id = s.id, isExp = id === 'exposure', min = isExp && manual ? -100 : 0, val = manual ? (isExp ? 0 : 50) : Math.round((s.amount ?? 1) * 100), name = s.label || EDITS[id].label;
  const note = manual ? '' : `<p class="srcnote">${esc(s.why)}</p>`;
  return `<div class="setcard edit" data-edit="${id}" data-manual="${manual ? 1 : 0}" ${s.extra != null ? `data-extra="${s.extra}"` : ''}><h4>${esc(name)}${manual ? '' : ' <span class="tag est">suggested</span>'}</h4>${note}<label class="rng"><span>${isExp && manual ? 'Stops' : 'Strength'}</span><input type="range" min="${min}" max="100" value="${val}" aria-label="${esc(name)} strength"><output>${isExp && manual ? '0.0' : val + '%'}</output></label><div class="row"><button type="button" class="btn small" data-doedit>Apply</button></div></div>`;
}
function renderEdits() {
  const sugg = suggestEdits(S.m, S.ev), have = new Set(sugg.map((x) => x.id));
  const wb = whiteBalance(S.m);
  $('p-edits').innerHTML = `<p>Each edit works on a copy, then opens the before and after slider. Use <b>Back to original</b> to undo everything, or <b>Save edited photo</b> to keep it.</p>${sugg.length ? `<h3>Suggested for this photo</h3>${sugg.map((x) => editCard(x, false)).join('')}` : '<p>Focal found nothing that clearly needs fixing with an edit.</p>'}${wb.neutral ? '' : `<div class="setcard"><h4>White balance <span class="tag est">suggested</span></h4><p class="srcnote">${esc(wb.summary)}</p><div class="row"><button type="button" class="btn small" data-wbfix>Preview neutral white balance</button></div></div>`}<h3>All adjustments</h3>${MANUAL.filter((id) => !have.has(id)).map((id) => editCard({ id }, true)).join('')}`;
}
document.addEventListener('input', (e) => {
  const r = e.target.closest?.('.edit input[type=range]'); if (!r) return;
  const card = r.closest('.edit'), o = card.querySelector('output'), v = +r.value;
  o.textContent = card.dataset.edit === 'exposure' && card.dataset.manual === '1' ? `${v >= 0 ? '+' : ''}${(v / 50).toFixed(1)}` : `${v}%`;
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-doedit]'); if (!b) return;
  const card = b.closest('.edit'), id = card.dataset.edit, v = +card.querySelector('input').value, manual = card.dataset.manual === '1';
  let amount = v / 100, extra;
  if (id === 'exposure') { if (manual) { amount = 1; extra = v / 50; } else extra = +card.dataset.extra; }
  if (!amount && !extra) return toast('Move the slider first.');
  busy(true);
  setTimeout(() => {
    const src = S.cur.canvas, d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, src.width, src.height);
    const out = applyEdit({ w: src.width, h: src.height, data: d.data }, id, amount, extra), c = document.createElement('canvas');
    c.width = src.width; c.height = src.height; c.getContext('2d').putImageData(new ImageData(out.data, out.w, out.h), 0, 0); editTo(c);
  }, 20);
});

/* -------------------------------------------------- lens and faces */
function lensCard() {
  const img = rgbaOf(S.cur.canvas), v = vignette(img), f = fringing(img), d = distortionHint(S.settings), est = '<span class="tag est">estimate</span>';
  const rows = [
    `<li><b>Vignetting</b> ${est}: ${v.likely ? `corners are about ${v.stops.toFixed(1)} stop${v.stops >= 1.5 ? 's' : ''} darker than the centre, evenly all round. That is typical of a wide aperture. Brighten the corners when editing, or stop down a little.` : v.stops >= 0.6 ? 'the corners are darker, but unevenly, so it is more likely the light or the scene.' : 'no sign of darkened corners.'}</li>`,
    `<li><b>Colour fringing</b> ${est}: ${f.likely ? 'coloured halos (often purple and green) show along hard edges. Remove them with a lens profile or the defringe slider, and stop down slightly.' : f.edges < 80 ? 'not enough hard edges to judge.' : 'no clear fringes along hard edges.'}</li>`,
    d ? `<li><b>Distortion</b>: ${esc(d)}</li>` : '',
  ].join('');
  return `<div class="setcard"><h4>Lens check</h4><p class="srcnote">Read from the pixels and the focal length. Dark skies and coloured objects can imitate these, so treat them as hints.</p><ul class="lens-list">${rows}</ul></div>`;
}
const faceBoxes = () => (S.vision?.faces || []).map((f) => ({ box: { x: f.x, y: f.y, w: f.w, h: f.h }, eyes: f.eyes.map((e) => ({ x: e.x, y: e.y })) }));
function loadFaces() {
  const host = $('facecard'); if (!host) return;
  const faces = faceBoxes();
  if (!faces.length) { host.innerHTML = ''; S.assets.faces = null; return; }
  S.assets.faces = faces;
  host.innerHTML = `<div class="setcard"><h4>Face-aware crop</h4><p class="srcnote">Puts the eyes on the top third line and keeps the largest face whole.</p><div class="chips">${[['Portrait 4:5', 0.8], ['Square', 1], ['Story 9:16', 9 / 16], ['3:2', 1.5]].map(([l, r]) => `<button type="button" class="chip" data-facecrop="${r}">${l}</button>`).join('')}</div><div id="faceout"></div></div>`;
}

/* what was recognised, and a plain-words verdict */
function renderSeen() {
  const sc = S.m.scene, el = $('seen');
  const status = S.looking ? '<p class="srcnote looking"><span class="spin" aria-hidden="true"></span>Looking for faces and objects. The first photo downloads about 25 MB of models.</p>'
    : !sc.detected ? '<p class="srcnote">Face and object detection could not run in this browser, so this report is from the pixels only.</p>' : '';
  const chips = sc.detected ? (sc.list.length ? sc.list : ['nothing it can name']).map((t) => `<span class="tag">${esc(t)}</span>`).join('') : '';
  el.innerHTML = `<p class="verdict-text">${esc(verdictText(S.ev, S.m))}</p>${sc.detected ? `<div class="seen-row"><b>${esc(sc.label)}</b>${chips}<button type="button" class="btn ghost small" data-show="seen">Show on photo</button></div>` : ''}${ratingLine()}${status}`;
}
/* the neural network's taste rating, kept apart from the score because it cannot say why */
function ratingLine() {
  const r = S.vision?.rating; if (!r) return '';
  return `<p class="rating"><b>${r.mean.toFixed(1)} / 10</b> from a neural network trained on photo-contest ratings: <b>${r.band}</b>. Most photos land between 4 and 6.5. It is a second opinion on appeal and is not part of the score above.</p>`;
}

/* photo details from the file itself */
function renderDetails() {
  const s = S.settings, el = $('details');
  if (S.settingsSource !== 'exif' || !s) { el.innerHTML = '<h2>Photo details</h2><p class="none">This file carries no camera data. Screenshots, and pictures sent through chat apps, usually have it removed. Open the original from your camera or gallery.</p>'; return; }
  const mode = shootingMode(s), when = formatDate(s.date, s.offset);
  const rows = [['Taken with', s.camera], ['Device type', s.device], ['Taken on', when], ['Shooting mode', mode], ['Lens', s.lens],
    ['Aperture', s.aperture ? `f/${+s.aperture.toFixed(1)}` : null], ['Shutter', s.shutter ? formatShutter(s.shutter) : null], ['ISO', s.iso],
    ['Focal length', s.focal ? `${+s.focal.toFixed(1)} mm${s.focal35 && Math.round(s.focal35) !== Math.round(s.focal) ? ` (${Math.round(s.focal35)} mm equivalent)` : ''}` : null],
    ['Exposure comp.', s.ev != null ? `${s.ev > 0 ? '+' : ''}${+s.ev.toFixed(1)} EV` : null], ['Metering', s.metering], ['White balance', s.wb], ['Flash', s.flash == null ? null : s.flash ? 'fired' : 'did not fire'], ['Software', s.software]].filter(([, v]) => v != null && v !== '');
  const note = !mode ? 'The file does not record the shooting mode.' : s.device === 'phone' && mode === 'Automatic' ? 'Phones do not always record Pro mode, so treat the mode as the file reports it.' : '';
  el.innerHTML = `<h2>Photo details</h2><dl class="details">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${note ? `<p class="none">${note}</p>` : ''}${s.location ? '<p class="warn-note">This file also holds a GPS location. Focal does not read it, but sharing the original file shares it. Copies saved from Focal leave it out.</p>' : ''}`;
}

function renderSubject(people) {
  const kind = S.m.scene.kind, p = playbookFor(kind);
  $('p-subject').innerHTML = `${cards(people) || (S.m.scene.faces ? '' : '<p>No faces to check. The advice below fits what Focal thinks this is.</p>')}<div id="facecard"></div>
    <div class="setcard"><h4>${esc(p.title)}</h4><dl class="details">${p.settings.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><p class="srcnote"><b>Light:</b> ${esc(p.light)}</p><p class="srcnote"><b>Framing:</b> ${esc(p.frame)}</p>
    <p class="srcnote"><b>Common mistakes</b></p><ul class="plain">${p.mistakes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="srcnote"><b>Try on your next shot</b></p><ul class="plain">${p.tries.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  loadFaces();
}

function renderJudge() {
  const rows = judgeView(S.ev, S.m), est = rows.filter((x) => x.rating !== 'yours'), own = rows.filter((x) => x.rating === 'yours');
  $('p-judge').innerHTML = `${ratingLine()}<p>Competition judges weigh twelve elements. Focal can estimate some from the picture. The rest need your eye.</p>
    <div class="setcard"><h4>Estimated from the picture</h4>${est.map((x) => `<div class="judge"><b>${x.name}</b><span class="tag ${x.rating}">${x.rating} · ${x.value}</span><p class="srcnote">${esc(x.note)}</p></div>`).join('')}</div>
    <div class="setcard"><h4>Ask yourself</h4>${own.map((x) => `<div class="judge"><b>${x.name}</b><p class="srcnote">${esc(x.question)}</p></div>`).join('')}</div>`;
}

document.addEventListener('click', (e) => {
  const fc = e.target.closest('[data-facecrop]'), ap = e.target.closest('[data-applyface]');
  if (fc && S.assets.faces?.length) {
    const main = [...S.assets.faces].sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h)[0], r = faceCrop(main, S.cur.canvas.width, S.cur.canvas.height, +fc.dataset.facecrop);
    S.faceRect = r.rect; S.ov.crop = r.rect; redraw();
    $('faceout').innerHTML = `<p class="srcnote">${r.keepsFace ? 'The face stays whole.' : 'The face does not fully fit this shape.'} Eye line at ${Math.round(r.eyeLine * 100)}% from the top.</p><div class="row"><button type="button" class="btn small" data-applyface>Apply crop</button></div>`;
  }
  if (ap && S.faceRect) applyCrop(S.faceRect);
});

/* ------------------------------------------------------------- learn */
function renderLearn() {
  const cur = S.drill ? DRILLS.find((d) => d.id === S.drill) : dailyDrill(), daily = dailyDrill();
  $('p-learn').innerHTML = `<div class="setcard"><h4>Today's challenge</h4><p class="srcnote">Pick a challenge, shoot or choose a photo that tries it, then ask Focal whether it worked.</p><label class="sel"><span>Challenge</span><select id="drillsel">${DRILLS.map((d) => `<option value="${d.id}" ${d.id === cur.id ? 'selected' : ''}>${esc(d.title)}${d.id === daily.id ? ' (today)' : ''}</option>`).join('')}</select></label><p><b>${esc(cur.title)}.</b> ${esc(cur.brief)}</p><ul class="tips">${cur.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><div class="row"><button type="button" class="btn small" id="drillgo">Grade my open photo</button></div><p class="srcnote" id="drillout" role="status"></p></div><h3>Checklists</h3>${CHECKLISTS.map((c) => `<details class="check"><summary>${esc(c.name)}</summary><ol>${c.steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></details>`).join('')}`;
}
document.addEventListener('change', (e) => { if (e.target.id === 'drillsel') { S.drill = e.target.value; renderLearn(); } });
document.addEventListener('click', (e) => {
  if (e.target.id !== 'drillgo') return;
  const d = S.drill ? DRILLS.find((x) => x.id === S.drill) : dailyDrill(), r = gradeDrill(d, S.ev), o = $('drillout');
  o.className = `srcnote ${r.pass ? 'pass' : ''}`; o.textContent = `${r.pass ? 'Challenge met. ' : ''}${r.text}`;
});

/* ----------------------------------------------------------- share card */
async function shareCard() {
  await document.fonts?.ready;
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = '#101010'; g.fillRect(0, 0, W, H);
  const img = S.cur.canvas, box = { x: 40, y: 40, w: W - 80, h: 860 }, k = Math.min(box.w / img.width, box.h / img.height), pw = img.width * k, ph = img.height * k, px = box.x + (box.w - pw) / 2, py = box.y + (box.h - ph) / 2;
  g.drawImage(img, px, py, pw, ph);
  const ov = $('overlay'); if (ov.width && ov.height) g.drawImage(ov, px, py, pw, ph);
  const sc = S.ev.overall, cx = 150, cy = 1050, R = 78, col = band(sc).startsWith('var') ? ({ 'var(--good)': '#6ca6d9', 'var(--warn)': '#ffb84a', 'var(--bad)': '#ff6b7d' })[band(sc)] : '#6ca6d9';
  g.lineWidth = 14; g.strokeStyle = '#1b2233'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
  g.strokeStyle = col; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + (sc / 100) * Math.PI * 2); g.stroke();
  g.fillStyle = '#eef2fa'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '500 64px Inter, system-ui, sans-serif'; g.fillText(String(sc), cx, cy + 2);
  g.textAlign = 'left'; g.font = '600 38px Inter, system-ui, sans-serif'; g.fillText(verdict(sc), 270, 1010);
  g.font = '400 25px Inter, system-ui, sans-serif'; g.fillStyle = '#a9b3c7';
  Object.entries(S.ev.scores).forEach(([k2, v], i) => { g.fillText(`${GROUP_LABEL[k2]} ${v}`, 270 + (i % 3) * 250, 1062 + Math.floor(i / 3) * 40); });
  g.fillStyle = '#eef2fa'; g.font = '600 28px Inter, system-ui, sans-serif'; g.fillText('Fix first', 60, 1180);
  g.font = '400 27px Inter, system-ui, sans-serif'; g.fillStyle = '#c9d2e6';
  (S.ev.fixFirst.length ? S.ev.fixFirst.slice(0, 3).map((f) => f.title) : ['Nothing big stands out']).forEach((t, i) => g.fillText(`${i + 1}.  ${t.length > 52 ? t.slice(0, 50) + '…' : t}`, 60, 1225 + i * 38));
  g.fillStyle = '#6ca6d9'; g.font = '600 26px Inter, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText('Checked with Focal', W - 50, 1300);
  g.fillStyle = '#7782a0'; g.font = '400 20px Inter, system-ui, sans-serif'; g.fillText('devadd2105-max.github.io/Focal', W - 50, 1328);
  c.toBlob(async (b) => {
    const file = new File([b], 'focal-result.png', { type: 'image/png' });
    try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'My photo, checked with Focal' }); return; } } catch (err) { if (err?.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'focal-result.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Saved the share card as a PNG.');
  }, 'image/png');
}
$('share').addEventListener('click', shareCard);

/* ------------------------------------------- display, help and tour */
const help = $('help');
$('helpbtn').addEventListener('click', () => help.showModal?.());
help.addEventListener('click', (e) => { if (e.target === help || e.target.closest('[data-close]')) help.close(); if (e.target.closest('[data-tour]')) { help.close(); runTour(); } });
document.addEventListener('keydown', (e) => { if (e.key === '?' && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); help.open ? help.close() : help.showModal?.(); } });
function ready() {
  if (S.m && !$('result').hidden) return Promise.resolve();
  document.querySelector('#samples .sample[data-cat="Landscape"]')?.click();
  return new Promise((res) => { const t = setInterval(() => { if (S.m && !$('result').hidden) { clearInterval(t); res(); } }, 100); });
}
async function runTour() { const { startTour } = await import('./tour.js'); startTour({ ready, selectTab: (id) => selectTab(id, false) }); }
$('tourbtn')?.addEventListener('click', runTour);

/* ------------------------------------------------- viewer controls */
function syncTools() {
  document.querySelectorAll('.tgl').forEach((b) => b.setAttribute('aria-pressed', !!S.ov[b.dataset.ov]));
  $('gridsel').value = S.ov.grid;
  const hf = S.ev.findings.find((x) => x.id === 'horizon' && x.state === 'issue' && x.rotate && Math.abs(x.rotate) >= 0.5 && Math.abs(x.rotate) <= 12 && !S.m.lines.horizon.converging);
  $('straighten').hidden = !hf; if (hf) $('straighten').textContent = `Straighten ${Math.abs(hf.rotate).toFixed(1)}°`;
  $('restore').hidden = S.cur === S.orig;
  let sv = $('savebtn'); if (!sv) { sv = document.createElement('button'); sv.id = 'savebtn'; sv.type = 'button'; sv.className = 'btn ghost'; sv.textContent = 'Save edited photo'; sv.addEventListener('click', save); $('restore').after(sv); }
  sv.hidden = S.cur === S.orig;
  document.querySelectorAll('[data-ov="horizon"]').forEach((b) => (b.disabled = !S.m.lines.horizon));
  document.querySelector('[data-ov="subject"]').disabled = !S.m.subject;
  const sg = document.querySelector('[data-ov="suggest"]'); sg.disabled = !S.crops.length; if (sg.disabled) S.ov.suggest = false;
  document.querySelector('[data-ov="seen"]').disabled = !(S.vision && (S.vision.faces.length || S.vision.objects.length));
  syncCompare();
}
$('gridsel').addEventListener('change', (e) => { S.ov.grid = e.target.value; redraw(); });
document.querySelectorAll('.tgl').forEach((b) => b.addEventListener('click', () => { S.ov[b.dataset.ov] = !S.ov[b.dataset.ov]; S.cmp = false; syncTools(); redraw(); }));
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-show]'); if (!b) return;
  const k = b.dataset.show; S.cmp = false; if (k === 'grid') S.ov.grid = 'thirds'; else S.ov[k] = true;
  syncTools(); redraw(); $('frame').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});

function enterWorkspace() {
  document.body.classList.add('has-photo');
  placeIntent('report');
}
// Keyboard shortcuts, in the spirit of photo editors: G grid, J clipping, O subject, H horizon, F focus, E empty space, L lights out.
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !S.m) return;
  const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  const k = e.key.toLowerCase();
  if (/^[0-9]$/.test(e.key)) { const t = TABS[(+e.key + 9) % 10]; if (t) selectTab(t, false); return; }
  if (k === 'b') { if (S.cur !== S.orig) { S.cmp = !S.cmp; syncCompare(); } return; }
  if (k === 's') { if (!$('straighten').hidden) $('straighten').click(); return; }
  if (k === 'z') { if (S.cur !== S.orig) restore(); return; }
  const map = { j: 'zebra', o: 'subject', h: 'horizon', f: 'focus', e: 'space', n: 'lines', p: 'heat', d: 'dust', r: 'seen', k: 'suggest' };
  if (k === 'g') { const o = ['off', 'thirds', 'golden', 'diagonal']; const opts = [...$('gridsel').options].map((x) => x.value); const i = opts.indexOf(S.ov.grid); S.ov.grid = opts[(i + 1) % opts.length]; }
  else if (k === 'l') { document.body.classList.toggle('lights-out'); return; }
  else if (map[k]) { const b = document.querySelector(`[data-ov="${map[k]}"]`); if (b && b.disabled) return; S.ov[map[k]] = !S.ov[map[k]]; }
  else return;
  syncTools(); redraw();
});

function redraw() {
  if (!S.m) return; const cv = $('overlay');
  if (S.ov.zebra && !S.assets.zebra) S.assets.zebra = zebraCanvas(downWork());
  if (S.ov.focus && !S.assets.focus) S.assets.focus = focusCanvas(S.m);
  if (S.ov.heat && !S.assets.heat) S.assets.heat = heatCanvas(S.m);
  ensureDust();
  S.assets.vision = S.vision;
  const idea = S.ov.suggest && !S.ov.crop ? S.crops[0] : null;
  draw(cv, S.m, S.ev, idea ? { ...S.ov, crop: idea.rect } : S.ov, S.assets);
  const items = legendFor(S.ov, S.m, S.ev), lg = $('legend');
  lg.hidden = !items.length; lg.innerHTML = items.map((x) => `<li><i style="--c:${x.colour}" aria-hidden="true"></i><b>${esc(x.name)}</b><span>${esc(x.text)}</span><em>${esc(x.method)}</em></li>`).join('');
}
function downWork() { const c = canvasFrom(S.cur.canvas, 360), d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height); return { w: c.width, h: c.height, data: d.data }; }
new ResizeObserver(() => redraw()).observe($('photo'));

function renderLcd() {
  const s = S.settings, rows = [];
  if (s) { if (s.aperture) rows.push(['Aperture', `f/${+s.aperture.toFixed(1)}`]); if (s.shutter) rows.push(['Shutter', formatShutter(s.shutter)]); if (s.iso) rows.push(['ISO', s.iso]); if (s.focal) rows.push(['Focal', `${Math.round(s.focal)} mm`]); }
  rows.push(['Size', `${S.cur.canvas.width}×${S.cur.canvas.height}`]);
  $('lcd').innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('') + (s ? '' : '<div class="none">No camera data in this file</div>');
}

/* ------------------------------------------------------------ tabs */
const TABS = ['overview', 'subject', 'comp', 'light', 'focus', 'set', 'crops', 'edits', 'learn', 'progress', 'judge', 'inspect', 'ai', 'tech'];
/* a shorter row of tabs for people who want less on screen */
const ADVANCED = ['set', 'tech', 'inspect', 'judge', 'progress'];
const shownTabs = () => TABS.filter((t) => !$('t-' + t).hidden);
function setSimple(on) {
  for (const t of ADVANCED) $('t-' + t).hidden = on;
  $('simple').setAttribute('aria-pressed', on); $('simple').textContent = on ? 'Simple view: on' : 'Simple view: off';
  const open = $('tabs').querySelector('[aria-selected="true"]').id.slice(2); if (on && ADVANCED.includes(open)) selectTab('overview', false);
  try { localStorage.setItem('focal.simple', on ? '1' : ''); } catch { /* storage blocked */ }
}
$('simple').addEventListener('click', () => setSimple($('simple').getAttribute('aria-pressed') !== 'true'));
function selectTab(id, focus = true) {
  for (const t of TABS) { const sel = t === id, b = $('t-' + t); b.setAttribute('aria-selected', sel); b.tabIndex = sel ? 0 : -1; $('p-' + t).hidden = !sel; }
  if (focus) $('t-' + id).focus();
  if (id === 'crops') renderCrops();
  if (id === 'progress') renderProgress();
}
$('tabs').addEventListener('click', (e) => { const b = e.target.closest('[role=tab]'); if (b) selectTab(b.id.slice(2), false); });
$('tabs').addEventListener('keydown', (e) => {
  const tabs = shownTabs(), i = tabs.indexOf(document.activeElement.id.slice(2)); if (i < 0) return;
  const k = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (k === undefined) return;
  const next = tabs[(k + tabs.length) % tabs.length];
  e.preventDefault(); selectTab(next); $('t-' + next).scrollIntoView({ block: 'nearest', inline: 'nearest' });
});

try { if (localStorage.getItem('focal.simple')) setSimple(true); } catch { /* storage blocked */ }

/* ------------------------------------------------ input sources */
function takeFiles(list) {
  const files = [...(list || [])].filter(looksOpenable);
  if (files.length >= 2) return openMulti(files);
  if (files[0]) loadFile(files[0]);
}
let multi;
async function openMulti(files) {
  if (S.staged) removeStaged();
  multi ||= (await import('./multi.js')).initMulti({ openBitmap, canvasFrom, rgbaOf, currentGoals: () => currentGoals().goals, openSingle: (f) => { multi.hide(); loadFile(f, { direct: true }); }, toast, esc, looksOpenable });
  $('multi').dataset.view = 'multi'; multi.show(files);
}
let habits;
async function openHabits() {
  habits ||= (await import('./habits.js')).initHabits({ root: $('multi'), esc, toast, pickFiles: () => $('habit-file').click(), pickFolder: () => $('habit-folder').click() });
  return habits;
}
$('open-habits').addEventListener('click', async () => (await openHabits()).open());
if (navigator.clipboard?.read) {
  $('pastebtn').hidden = false;
  $('pastebtn').addEventListener('click', async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => /^image\//.test(t)); if (!type) continue;
        return loadFile(new File([await item.getType(type)], `pasted.${type.split('/')[1]}`, { type }));
      }
      notice('There is no picture on the clipboard. Copy an image first.');
    } catch { notice('This browser did not allow reading the clipboard. Press Ctrl+V or use Upload photograph.'); }
  });
}
for (const id of ['habit-file', 'habit-folder']) $(id).addEventListener('change', async (e) => { const f = [...e.target.files].filter(looksOpenable); e.target.value = ''; (await openHabits()).add(f); });
$('file').addEventListener('change', (e) => { takeFiles(e.target.files); e.target.value = ''; });
$('open-series').addEventListener('click', () => $('series-file').click());
$('open-compare').addEventListener('click', () => $('compare-file').click());
$('series-file').addEventListener('change', (e) => { const f = [...e.target.files].filter(looksOpenable); e.target.value = ''; if (f.length < 3) return toast('Choose at least 3 photos to rank a set. For two photos, use Compare two shots.'); openMulti(f); });
$('compare-file').addEventListener('change', (e) => { const f = [...e.target.files].filter(looksOpenable); e.target.value = ''; if (f.length !== 2) return toast('Choose exactly 2 photos to compare.'); openMulti(f); });
const drop = $('drop');
['dragenter', 'dragover'].forEach((t) => window.addEventListener(t, (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); drop.classList.add('over'); } }));
['dragleave', 'drop'].forEach((t) => window.addEventListener(t, (e) => { if (t === 'drop' || e.target === document.documentElement || !e.relatedTarget) drop.classList.remove('over'); }));
window.addEventListener('drop', (e) => { if (e.dataTransfer?.files?.length) { e.preventDefault(); takeFiles(e.dataTransfer.files); } });
window.addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => /^image\//.test(x.type)); if (f) { e.preventDefault(); loadFile(f); } });

/* works offline once opened, and can be installed on a phone or tablet */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
$('drop').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } });

/* --------------------------------------------------------- samples */
const PHOTOS = [
  { id: 'portrait', name: 'Studio portrait', cat: 'Portrait', goal: 'portrait' },
  { id: 'animal', name: 'Cat close-up', cat: 'Animal', goal: 'nature' },
  { id: 'launch', name: 'Launch pad at dusk', cat: 'Night', goal: 'night' },
  { id: 'food', name: 'Espresso', cat: 'Food', goal: 'food' },
];
const SCENE_CAT = { harbour: 'Landscape', road: 'Travel', temple: 'Architecture', lone: 'Minimalist', dusk: 'Silhouette', arch: 'Street' };
function canvasOfScene(s, w, h) {
  const im = w ? s.make(w, h) : s.make(), c = document.createElement('canvas'); c.width = im.w; c.height = im.h;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(im.data), im.w, im.h), 0, 0); return c;
}
/* open a sample: it goes straight to analysis, judged for its genre unless the person has already chosen one */
async function openSample(goal, name, make) {
  notice(''); busy(true, 'Opening the sample…');
  try {
    const canvas = await make();
    if (!S.picked.size && !S.text.trim()) { S.picked.add(goal); intentChanged(); }
    closeStage(); const token = ++S.token; $('empty').hidden = true; await start(canvas, null, name);
  } catch (e) { console.error(e); busy(false); notice('That sample could not be opened. Check your connection and try again.'); }
}
function buildSamples() {
  const host = $('samples'); host.innerHTML = '';
  const add = (cat, name, source, picture, open) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sample'; b.dataset.cat = cat; b.setAttribute('aria-label', `Analyse the sample: ${name}`);
    const sp = document.createElement('span'); sp.textContent = `${cat} · ${name}`; const sm = document.createElement('small'); sm.textContent = source; sp.append(sm);
    b.append(picture, sp); b.addEventListener('click', open); host.append(b);
  };
  for (const p of PHOTOS) {
    const src = `assets/samples/${p.id}.jpg`, img = new Image(); img.src = src; img.alt = '';
    add(p.cat, p.name, 'Photograph', img, () => openSample(p.goal, `${p.id}.jpg`, async () => { const res = await fetch(src); if (!res.ok) throw new Error(res.status); return canvasFrom(await decode(await res.blob()), KEEP_SIDE); }));
  }
  for (const s of SAMPLES) add(SCENE_CAT[s.id] || 'Scene', s.name, 'Practice scene', canvasOfScene(s, 240, 160), () => openSample(s.goal, `${s.id}.jpg`, async () => canvasOfScene(s)));
  const cats = ['All', ...new Set([...host.children].map((b) => b.dataset.cat))], filter = $('sample-filter');
  filter.innerHTML = cats.map((c, i) => `<button type="button" class="chip" data-cat="${c}" aria-pressed="${!i}">${c}</button>`).join('');
  filter.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-cat]'); if (!chip) return;
    const cat = chip.dataset.cat;
    filter.querySelectorAll('[data-cat]').forEach((x) => x.setAttribute('aria-pressed', x === chip));
    for (const b of host.children) b.hidden = cat !== 'All' && b.dataset.cat !== cat;
  });
}

buildChips(); buildSamples(); intentChanged();

/* --------------------------------------------------------- library */
const lib = library.initLibrary({
  root: $('library'), recent: $('recent'), esc, toast,
  async onOpen(r) {
    location.hash = 'studio'; notice('');
    try {
      S.picked = new Set(r.goals || []); S.text = r.text || ''; $('intent').value = S.text; S.focus = new Set();
      closeStage(); if (multi) multi.hide(); const token = ++S.token; $('empty').hidden = true; intentChanged();
      await start(canvasFrom(await decode(r.blob), KEEP_SIDE), r.settings, r.name);
      if (token === S.token && !r.settings) S.settingsSource = 'none';
    } catch (e) { console.error(e); busy(false); $('empty').hidden = !!S.m; notice('That saved photo could not be reopened.'); }
  },
  onCompare(rows) { location.hash = 'studio'; openMulti(rows.map((r) => new File([r.blob], r.name, { type: 'image/jpeg' }))); },
});
async function saveToLibrary() {
  if (!S.ev || S.looking) return toast('Wait for the analysis to finish, then save.');
  const full = canvasFrom(S.cur.canvas, 2000), thumb = canvasFrom(S.cur.canvas, 420).toDataURL('image/jpeg', 0.8), goals = currentGoals();
  const blob = await new Promise((res) => full.toBlob(res, 'image/jpeg', 0.9));
  const settings = S.settings ? { ...S.settings, location: false } : null;
  try {
    await library.save({ name: S.orig.name || 'Photograph', savedAt: Date.now(), blob, thumb, settings, camera: settings?.camera || '', kind: S.m.scene.detected ? S.m.scene.label : '',
      score: S.ev.overall, scores: Object.fromEntries(Object.entries(S.ev.scores).map(([k, v]) => [GROUP_LABEL[k], v])), goals: [...S.picked], text: S.text, goalLabels: goals.matched.map((g) => g.label),
      fix: S.ev.fixFirst.map((f) => ({ title: f.title, fix: f.fix || f.summary })), good: S.ev.findings.filter((f) => f.state === 'good').slice(0, 5).map((f) => f.title), note: '' });
    lib.renderRecent(); toast('Saved to your Library on this device.');
  } catch (e) { console.error(e); toast('This browser would not save it. Private windows and full storage block the Library.'); }
}
$('savelib').addEventListener('click', saveToLibrary);
/* Shutterpath: send this photo across, or open one it sent here */
$('tosp').addEventListener('click', async () => {
  try {
    const file = S.orig.file || await new Promise((ok) => S.orig.canvas.toBlob(ok, 'image/jpeg', 0.92));
    await bridge.send('shutterpath', file, S.orig.file?.name || S.orig.name || 'photo.jpg');
    location.href = `${SHUTTERPATH}#analyse/photo`;
  } catch (e) { console.error(e); toast('This browser would not pass the photo across. Open Shutterpath and choose it there.'); }
});
if (location.hash === '#from=shutterpath') {
  history.replaceState(null, '', location.pathname);
  bridge.take('focal').then((file) => (file ? loadFile(file, { direct: true }) : notice('The photo from Shutterpath did not arrive. Choose it here instead.')));
}
lib.renderRecent();
function route() {
  const inLibrary = location.hash === '#library';
  document.body.classList.toggle('library-mode', inLibrary); $('library').hidden = !inLibrary;
  document.querySelectorAll('[data-nav]').forEach((x) => (x.dataset.nav === (inLibrary ? 'library' : 'studio') ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  if (inLibrary) { lib.show(); window.scrollTo({ top: 0 }); } else if (S.m) redraw();
}
addEventListener('hashchange', route); route();
/* choosing a photo from anywhere returns to the Studio */
window.__focal = S; // handy for debugging in the console
