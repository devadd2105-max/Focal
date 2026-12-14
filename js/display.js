// Theme and text size, shared by every page. Stored only in this browser.
const KEY = 'focal.display.v1', DISP = { theme: 'dark', size: 'm' };
function apply() {
  const dark = DISP.theme === 'dark' || (DISP.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'; document.documentElement.dataset.size = DISP.size;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#191c1f' : '#f4f6fb');
  const flip = document.getElementById('themebtn');
  if (flip) { flip.querySelector('.themetxt').textContent = dark ? 'Light' : 'Dark'; flip.setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} mode`); flip.title = flip.getAttribute('aria-label'); }
  document.querySelectorAll('[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.themeSet === DISP.theme));
  document.querySelectorAll('[data-size-set]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.sizeSet === DISP.size));
}
try { Object.assign(DISP, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* defaults */ }
apply();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', apply);
const button = document.getElementById('dispbtn'), panel = document.getElementById('disp');
const open = (on) => { panel.hidden = !on; button.setAttribute('aria-expanded', on); };
button?.addEventListener('click', () => open(panel.hidden));
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-theme-set]'), z = e.target.closest('[data-size-set]');
  const flip = e.target.closest('#themebtn');
  if (flip) DISP.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  if (t) DISP.theme = t.dataset.themeSet; if (z) DISP.size = z.dataset.sizeSet;
  if (t || z || flip) { apply(); try { localStorage.setItem(KEY, JSON.stringify(DISP)); } catch { /* blocked */ } }
  if (panel && !panel.hidden && !e.target.closest('#disp, #dispbtn')) open(false);
});
