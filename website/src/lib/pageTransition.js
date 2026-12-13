import { scrollToY } from './smooth.js';
import { reducedMotion } from './reduced.js';

/* Page transitions with the View Transitions API.

   Every internal link becomes a soft crossfade. When the link holds a
   picture (a who-we-protect card, a product card, a blog cover), that picture
   grows into the next page's hero picture, and the card's title into the
   page's heading, so the page opens out of the card that was clicked.

   One capture-phase listener does it, before the router's own click handler:
   it lets the click run its other handlers (closing a menu), then performs
   the navigation inside document.startViewTransition. Browsers without the
   API, reduced motion, modified clicks, new tabs, downloads, external links
   and same-page anchors all fall through to the normal behaviour. */

const MEDIA = 'img, video, .ags, .cv, [data-vt-media]';
const TITLE = '.who-t b, .e-card .e-h3, .pc-title, h3, [data-vt-title]';
const DEST_MEDIA = '.e-hero :is(.e-hero-ph, .e-hero-inset, .e-hero-vis > *, .e-hero-wide > *), .art-cover, main [data-vt-dest]';

export function bootPageTransitions(navigate) {
  if (typeof document === 'undefined' || !document.startViewTransition) return () => {};
  const onClick = (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (reducedMotion()) return;
    const a = e.target.closest?.('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download') || a.dataset.vt === 'off') return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname) return; // same page: anchors scroll as before
    if (a.closest('[role="dialog"], .pb')) return;
    if (a.dataset.inplace && window.matchMedia('(min-width: 1024px) and (hover: hover)').matches) return; // opens a form where it is
    e.preventDefault();

    const media = a.querySelector(MEDIA), title = a.querySelector(TITLE);
    if (media) media.style.viewTransitionName = 'vt-media';
    if (title) title.style.viewTransitionName = 'vt-title';
    document.documentElement.classList.add('vt-nav');
    // Pages load on demand and the router renders them as a transition, so the
    // new page can arrive a moment after the URL changes: wait for it to be on
    // screen before scrolling or naming its hero, and do nothing to a page the
    // reader has already left (Back pressed during the transition).
    const arrived = () => new Promise((resolve) => {
      const t0 = performance.now();
      const check = () => {
        if (document.querySelector(`.page[data-path="${CSS.escape(url.pathname)}"]`) || location.pathname !== url.pathname || performance.now() - t0 > 2500) resolve();
        else requestAnimationFrame(check);
      };
      check();
    });
    const t = document.startViewTransition(async () => {
      if (media) media.style.viewTransitionName = '';
      if (title) title.style.viewTransitionName = '';
      navigate(url.pathname + url.search + url.hash);
      await arrived();
      if (location.pathname !== url.pathname) return;
      if (!url.hash) scrollToY(0, { instant: true });
      if (media) { const d = document.querySelector(DEST_MEDIA); if (d) { d.style.viewTransitionName = 'vt-media'; d.classList.add('vt-dest'); } }
      if (title) { const h = document.querySelector('main h1'); if (h) { h.style.viewTransitionName = 'vt-title'; h.classList.add('vt-dest'); } }
    });
    t.finished.finally(() => {
      document.documentElement.classList.remove('vt-nav');
      document.querySelectorAll('[style*="view-transition-name"]').forEach((el) => { el.style.viewTransitionName = ''; });
    });
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}
