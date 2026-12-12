// Classic (non-module) script loaded first by every page.
// Block page zoom / scroll / callouts during play (Safari ignores user-scalable=no in some cases).
// Form controls (sliders, inputs), elements marked .scroll and anything that can actually scroll (a menu or list
// taller than the screen) keep their normal touch behaviour, so they can be scrolled with a finger.
const scrollsAt = t => {
  for (let e = t; e && e !== document.body; e = e.parentElement) {
    const s = getComputedStyle(e);
    if ((/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) || (/(auto|scroll)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1)) return true;
  }
  return false;
};
const keepsTouch = t => t && t.closest && (t.closest('input, select, textarea, .scroll') || scrollsAt(t));
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(ev, e => e.preventDefault(), { passive: false });
}
document.addEventListener('touchmove', e => { if (!keepsTouch(e.target)) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => { if (!keepsTouch(e.target)) e.preventDefault(); });
let lastTouchEnd = 0;
document.addEventListener('touchend', e => {          // stop double-tap zoom on the 3D view
  const now = Date.now();
  if (e.target && e.target.tagName === 'CANVAS' && now - lastTouchEnd < 350) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });
// Show load errors on screen, since there is no console on the iPad.
// (Not the browser's "ResizeObserver loop ..." notice (v98): harmless, the sizes just arrive a frame later; Safari
// reports it as an error when a size watcher's work changes the layout again.)
const harmless = msg => /ResizeObserver loop/i.test(String(msg || ''));
window.addEventListener('error', e => {
  const f = document.getElementById('fatal');
  if (!f || harmless(e.message)) return;
  f.style.display = 'flex';
  f.textContent = 'Error: ' + (e.message || e.error || 'failed to load') + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : '');
});
window.addEventListener('unhandledrejection', e => {
  const f = document.getElementById('fatal');
  if (!f || f.style.display === 'flex') return;
  f.style.display = 'flex';
  f.textContent = 'Error: ' + (e.reason && e.reason.message || e.reason || 'unknown');
});
