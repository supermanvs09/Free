import { reducedMotion } from './reduced.js';
/* The site's motion layer, one language for every page (see motion.css).

   - Reveals: sections, cards and steps rise into place as they enter the
     view; pictures and panels open from a mask. Only what starts below the
     fold is hidden first, so the prerendered page never flashes, and nothing
     inside a <Reveal> (which animates itself) is touched.
   - Counters: sourced figures count up once, then settle on the exact text.
   - Parallax: hero photographs drift a little slower than the page.

   Off entirely for reduced motion. Touch devices get the reveals and the
   counters, not the parallax. Nothing blurs, tilts or grows from small
   (docs/design-research/notes.md, section 9). Everything re-scans when a route
   renders, and every listener is passive. */

const UP = [
  '.ent :is(.e-h2, .e-sec > .e-wrap > .e-lead, .e-stat, .e-benefit, .e-card, .e-faq details, .e-row > div:first-child, .ind-news > li, .ind-audit li, .e-quote)',
  '.dx :is(.dx-h2, .dx-head-s .dx-lead, .ce-grid li, .who > li)',
  '.sc-copy',
];
const MASK = ['.ent :is(.e-panel, .e-logos, .ind-cust)', '.sc-pic', '.ft', '.e-hero-wide'];
const PARALLAX = '.e-hero-ph img, .e-hero-inset img, .who-card img';

let io, booted = false;
const reduced = () => reducedMotion();
const fine = () => window.matchMedia('(pointer: fine)').matches;
/* Phones, as Okta's phone pages do: pictures are simply there as you scroll
   (measured on 54 okta.com pages: no picture fades, rises or tilts into view).
   Motion inside a picture is kept; text still rises. */
const phone = () => window.matchMedia('(max-width: 767px)').matches;
const PIC = 'img, video, canvas, figure, .vzw, .db-fit-in, .scn-frame';
const isPic = (el) => el.matches(PIC) || !!el.querySelector(PIC);

function count(el) {
  const text = el.textContent; const m = text.match(/^(\D*)(\d[\d,]*\.?\d*)(.*)$/s);
  if (!m) return;
  const [, pre, num, post] = m; const target = parseFloat(num.replace(/,/g, '')); const dec = (num.split('.')[1] || '').length;
  if (!isFinite(target) || target === 0) return;
  const t0 = performance.now(), dur = 1100;
  const step = (now) => {
    const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    const v = (target * e).toFixed(dec);
    el.textContent = pre + (num.includes(',') ? Number(v).toLocaleString('en-IN', { minimumFractionDigits: dec }) : v) + post;
    if (p < 1) requestAnimationFrame(step); else el.textContent = text;
  };
  requestAnimationFrame(step);
}

function scan() {
  const fold = window.innerHeight * 0.9;
  const tag = (sel, kind) => document.querySelectorAll(sel).forEach((el) => {
    if (el.dataset.mo || el.closest('.reveal, .reveal-up, [role="dialog"]')) return;
    el.dataset.mo = kind;
    if (phone() && isPic(el)) return; // pictures stand still on phones
    if (el.getBoundingClientRect().top < fold) return; // on screen already: leave it as rendered
    const sibs = el.parentElement ? [...el.parentElement.children] : [];
    el.style.setProperty('--mo-d', `${Math.min(5, sibs.indexOf(el)) * 70}ms`);
    el.classList.add('mo-pre', `mo-${kind}`);
    io.observe(el);
  });
  UP.forEach((s) => tag(s, 'up'));
  MASK.forEach((s) => tag(s, 'mask'));
  document.querySelectorAll('.who-t em strong').forEach((el) => {
    if (el.dataset.moCount) return; el.dataset.moCount = '1'; io.observe(el);
  });
}

function bootScrollFx() {
  let raf = 0;
  const frame = () => {
    raf = 0;
    if (!fine()) return;
    for (const img of document.querySelectorAll(PARALLAX)) {
      const r = img.parentElement.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) continue;
      const p = (r.top + r.height / 2 - window.innerHeight / 2) / window.innerHeight; // -1 .. 1 through the view
      img.style.transform = `translateY(${(p * -18).toFixed(1)}px) scale(1.06)`;
    }
  };
  const on = () => { if (!raf) raf = requestAnimationFrame(frame); };
  window.addEventListener('scroll', on, { passive: true });
  window.addEventListener('resize', on, { passive: true });
  on();
}

// primary buttons lean toward the pointer (one delegated listener for every page)
const MAG = '.e-btn.solid, .hx-btn.solid';
function bootMagnet() {
  if (!window.matchMedia('(hover: hover)').matches) return;
  let cur = null;
  window.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.(MAG);
    if (cur && cur !== el) { cur.style.translate = ''; cur = null; }
    if (!el) return;
    cur = el;
    const r = el.getBoundingClientRect();
    el.style.translate = `${((e.clientX - r.left - r.width / 2) * 0.2).toFixed(1)}px ${((e.clientY - r.top - r.height / 2) * 0.3).toFixed(1)}px`;
  }, { passive: true });
}

export function bootPageMotion() {
  if (booted || typeof window === 'undefined' || reduced()) return;
  booted = true;
  io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    if (e.target.dataset.moCount) { count(e.target); return; }
    e.target.classList.add('mo-in');
  }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  scan();
  // a new route has rendered (App fires da:route): scan again, twice, for lazy pages
  window.addEventListener('da:route', () => { setTimeout(scan, 150); setTimeout(scan, 900); });
  bootScrollFx();
  bootMagnet();
}
