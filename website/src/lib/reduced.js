/* Motion preference. The visitor's system setting (prefers-reduced-motion)
   or the site's own "Pause motion" control in the footer and the phone menu
   both stop the motion. The control is stored in this browser only, and the
   class is set before first paint by the inline script in index.html. */
const KEY = 'da-motion';
export const motionOff = () => typeof document !== 'undefined' && document.documentElement.classList.contains('motion-off');
export const reducedMotion = () => typeof window !== 'undefined' && (window.matchMedia('(prefers-reduced-motion: reduce)').matches || motionOff());
export function setMotionOff(off) {
  try { localStorage.setItem(KEY, off ? 'off' : 'on'); } catch { /* private window: this visit only */ }
  document.documentElement.classList.toggle('motion-off', off);
  document.documentElement.classList.toggle('mo', !off && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  // silent looping previews stop at once; films the visitor started keep playing
  if (off) document.querySelectorAll('video').forEach((v) => { if (v.muted && !v.paused) v.pause(); });
  window.dispatchEvent(new CustomEvent('da:motion', { detail: off }));
}
