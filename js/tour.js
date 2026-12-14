// A short guided tour that points at the real controls on a real result. Esc, Skip or finishing all leave the page as it was.
const STEPS = [
  { sel: '#score', title: 'Your score', text: 'Half is technical (light, focus, tidy framing) and half is impact (does the picture stand out?). Every bar opens a different part of the report.' },
  { sel: '#first', title: 'Fix first', text: 'The few changes that would help most, in order. "Show on photo" draws each one on the picture.' },
  { sel: '.vtools', title: 'Draw it on the picture', text: 'Turn on a grid, the subject, the horizon, clipping, the sharpness map or dust spots. Keys G, H, J, P and D do the same.' },
  { sel: '#tabs', title: 'Everything else is in tabs', text: 'Composition, light and colour, sharpness, camera settings, and a list of every technique Focal looked for.', tab: 'overview' },
  { sel: '#t-crops', title: 'Crops and shapes', text: 'Suggested crops, and one-tap exact shapes such as 4:5 or 9:16, placed to keep your subject whole.', tab: 'crops' },
  { sel: '#t-edits', title: 'Try the fix', text: 'Brighten, lift shadows, recover highlights or sharpen. Each edit opens a before and after slider, and you can save the result.', tab: 'edits' },
  { sel: '#t-learn', title: 'Practise', text: 'A daily challenge that Focal can actually grade, plus short checklists for the next time you shoot.', tab: 'learn' },
  { sel: '#helpbtn', title: 'Shortcuts', text: 'Press ? at any time for the keyboard shortcuts. Analysis stays on your device.' },
];

export function startTour({ ready, selectTab }) {
  let i = 0, hole, card, frame = 0, prevFocus = document.activeElement;
  const q = (s) => document.querySelector(s);
  const follow = () => { place(); frame = requestAnimationFrame(follow); };
  const end = () => { cancelAnimationFrame(frame); hole.remove(); card.remove(); document.removeEventListener('keydown', key, true); prevFocus?.focus?.(); };
  function key(e) { if (e.key === 'Escape') { e.preventDefault(); end(); } else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } }
  function go(d) { i += d; if (i < 0) i = 0; if (i >= STEPS.length) return end(); show(); }
  function place() {
    const s = STEPS[i], t = q(s.sel); if (!t) return;
    const r = t.getBoundingClientRect(), pad = 6, vw = innerWidth, vh = innerHeight;
    Object.assign(hole.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    const cw = Math.min(340, vw - 24), below = r.bottom + 14 + 190 < vh, top = below ? r.bottom + 14 : Math.max(12, r.top - 14 - card.offsetHeight);
    Object.assign(card.style, { width: `${cw}px`, top: `${Math.min(Math.max(12, top), vh - card.offsetHeight - 12)}px`, left: `${Math.min(Math.max(12, r.left), vw - cw - 12)}px` });
  }
  function show() {
    const s = STEPS[i]; if (s.tab) selectTab(s.tab);
    const t = q(s.sel); if (!t) return go(1);
    // Inside the report panel, scroll only the panel: scrollIntoView would also push the whole page under the browser's toolbar.
    const panel = t.closest('.report');
    if (panel && panel.scrollHeight > panel.clientHeight + 1 && getComputedStyle(panel).overflowY !== 'visible') { panel.scrollTop += t.getBoundingClientRect().top - panel.getBoundingClientRect().top - 8; window.scrollTo(0, 0); }
    else t.scrollIntoView({ block: 'center', inline: 'nearest' });
    card.innerHTML = `<p class="tour-n">Step ${i + 1} of ${STEPS.length}</p><h3>${s.title}</h3><p>${s.text}</p><div class="tour-b"><button type="button" class="btn ghost small" data-t="skip">Skip</button><span><button type="button" class="btn ghost small" data-t="back" ${i ? '' : 'disabled'}>Back</button> <button type="button" class="btn small" data-t="next">${i === STEPS.length - 1 ? 'Done' : 'Next'}</button></span></div>`;
    requestAnimationFrame(() => { place(); card.querySelector('[data-t=next]').focus({ preventScroll: true }); });
  }
  return Promise.resolve(ready()).then(() => {
    hole = document.createElement('div'); hole.className = 'tour-hole'; card = document.createElement('div'); card.className = 'tour-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Guided tour');
    card.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (!b) return; ({ skip: end, back: () => go(-1), next: () => go(1) })[b.dataset.t](); });
    document.body.append(hole, card); document.addEventListener('keydown', key, true); show(); follow();
  });
}
