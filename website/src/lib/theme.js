/* The site theme: dark (default) or light. One choice for every page,
   Promptbreak included (its .pbt-dark class follows). Stored in
   localStorage under 'da-theme' and applied before paint by index.html;
   this module only changes it afterwards. */
const KEY = 'da-theme';

export const getTheme = () => (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

export function setTheme(t) {
  const r = document.documentElement;
  r.dataset.theme = t;
  r.classList.toggle('pbt-dark', t === 'dark');
  r.style.colorScheme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#f6f4f0' : '#051530');
  try { localStorage.setItem(KEY, t); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent('da:theme', { detail: t }));
}
