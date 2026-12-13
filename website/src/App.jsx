import { lazy, Suspense, useEffect, useRef } from 'react';
import { reducedMotion } from './lib/reduced.js';
import { Routes, Route, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router';
import { bootPageTransitions } from './lib/pageTransition.js';
import { scrollToY } from './lib/smooth.js';
import Header from './components/Header.jsx';
import JumpBar from './components/JumpBar.jsx';
import Footer from './components/Footer.jsx';
import Backdrop from './components/Backdrop.jsx';
import CommandLauncher from './components/CommandLauncher.jsx';
import { PRODUCTS } from './data/products.js';
import { SOLUTIONS } from './data/site.js';
import { POSTS } from './data/posts.js';
import { LEGAL } from './data/legal.js';

const Home = lazy(() => import('./pages/Home.jsx'));
const Solution = lazy(() => import('./pages/Solution.jsx'));
const Why = lazy(() => import('./pages/Why.jsx'));
const Blog = lazy(() => import('./pages/Blog.jsx'));
const Article = lazy(() => import('./pages/Article.jsx'));
const Demo = lazy(() => import('./pages/Demo.jsx'));
const Legal = lazy(() => import('./pages/Legal.jsx'));
const NotFound = lazy(() => import('./pages/NotFound.jsx'));
const Promptbreak = lazy(() => import('./pages/Promptbreak.jsx'));
import PromoPop from './components/promptbreak/PromoPop.jsx';
import { PROMPTBREAK } from './lib/flags.js';

/* Every product has its own page. */
const PRODUCT_PAGES = {
  zenstra: lazy(() => import('./pages/products/Zenstra.jsx')),
  adapid: lazy(() => import('./pages/products/Cirm.jsx')),
  nhi: lazy(() => import('./pages/products/Nhi.jsx')),
  fraud: lazy(() => import('./pages/products/Fraud.jsx')),
  ad: lazy(() => import('./pages/products/AdSecurity.jsx')),
  icms: lazy(() => import('./pages/products/Icms.jsx')),
};

/* The six Zenstra capability pages became tabs on the Zenstra page. */
const ZEN_OLD = [['/agentic-ai/agent-discovery', 'discover'], ['/agentic-ai/agent-access', 'scope'], ['/agentic-ai/runtime-enforcement', 'enforce'], ['/agentic-ai/mcp-security', 'mcp'], ['/agentic-ai/detection-response', 'detect'], ['/agentic-ai/decision-record', 'prove']];

/* Every public URL; scripts/prerender.mjs renders these and lists them in sitemap.xml. */
export const PATHS = [
  '/',
  ...Object.values(PRODUCTS).map((p) => p.path),
  ...SOLUTIONS.map((s) => `/solutions/${s.slug}`),
  '/why-deep-algorithms', '/blogs', ...POSTS.map((p) => `/blogs/${p.slug}`),
  '/request-demo', ...(PROMPTBREAK ? ['/promptbreak', '/promptbreak/leaderboard'] : []), ...Object.keys(LEGAL).map((k) => `/${k}`),
];

/* Where each page opens. Back and Forward return to the exact place the
   reader left (each history entry remembers its scroll, kept in
   sessionStorage so it survives a reload); a new link opens at the top, or at
   its #anchor. Lazy pages can be short for a moment, so the restore waits
   for the page to grow tall enough before it scrolls. */
const SCROLL_KEY = 'da-scroll';
const readScroll = () => { try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY)) || {}; } catch { return {}; } };
function PageEffects() {
  const { pathname, hash, key: entry } = useLocation();
  const navType = useNavigationType();
  // the entry key alone is 'default' for every fresh load: pair it with the path
  const key = `${entry}|${pathname}`;
  // hydrated: scroll reveals may now hide what is below the fold (and tests wait on it)
  useEffect(() => { document.documentElement.classList.add('io'); if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; }, []);
  // page transitions: a crossfade, and a card's picture growing into the next page's hero
  const navigate = useNavigate();
  useEffect(() => bootPageTransitions(navigate), [navigate]);
  // a faint dot grid that lights up under the pointer on dark sections
  useEffect(dotGrid, []);
  // remember this entry's scroll as the reader moves, and once more on leaving it
  useEffect(() => {
    let raf = 0;
    const save = () => {
      raf = 0;
      // a page records only its own scroll: never the jump to the top of the next page
      if (window.location.pathname !== pathname || document.documentElement.classList.contains('vt-nav')) return;
      const all = readScroll(); all[key] = Math.round(window.scrollY); try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify(all)); } catch { /* private mode */ } };
    const on = () => { if (!raf) raf = requestAnimationFrame(save); };
    window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, [key]);
  useEffect(() => {
    const saved = readScroll()[key];
    if (navType === 'POP' && typeof saved === 'number') {
      // hold the place for a moment while the page settles (sections above can
      // still grow as they lay out); the reader's own scrolling ends it at once
      let t, stop = false;
      const quit = () => { stop = true; };
      const opts = { passive: true, once: true };
      ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => window.addEventListener(ev, quit, opts));
      const t0 = performance.now(); let steady = 0;
      const hold = () => {
        if (stop) return;
        const target = Math.min(saved, document.documentElement.scrollHeight - window.innerHeight); // as far as the page reaches yet
        if (Math.abs(window.scrollY - target) > 2) { scrollToY(target, { instant: true }); steady = 0; } else if (target >= saved - 2) steady += 60;
        if (steady < 480 && performance.now() - t0 < 3500) t = setTimeout(hold, 60);
      };
      hold();
      return () => { clearTimeout(t); quit(); ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => window.removeEventListener(ev, quit, opts)); };
    }
    if (hash) {
      const t = setTimeout(() => document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView(), 60);
      return () => clearTimeout(t);
    }
    scrollToY(0, { instant: true });
    return undefined;
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // anything that scrolls sideways (the swipe rails on a phone, wide code) can
  // be reached and scrolled with the keyboard too
  useEffect(() => {
    const mark = () => document.querySelectorAll('main .m-rail, main .rail-x, main pre, main .overflow-x-auto, main .vz-exact').forEach((el) => {
      const scrolls = el.scrollWidth > el.clientWidth + 1;
      if (scrolls && el.classList.contains('vz-exact') && !el.dataset.kb) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; // wide diagrams open on their centre
      if (scrolls && !el.hasAttribute('tabindex')) { el.tabIndex = 0; el.dataset.kb = '1'; if (!el.getAttribute('aria-label')) { if (!/^(UL|OL)$/.test(el.tagName) && !el.getAttribute('role')) el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Scrolls sideways'); } }
      else if (!scrolls && el.dataset.kb) { el.removeAttribute('tabindex'); delete el.dataset.kb; }
      // swipe rails show where you are in a thin bar under the cards (deltacafes)
      if (el.classList.contains('m-rail') || el.classList.contains('rail-x')) railBar(el, scrolls);
    });
    const t = setTimeout(mark, 900);
    window.addEventListener('resize', mark);
    return () => { clearTimeout(t); window.removeEventListener('resize', mark); };
  }, [pathname]);
  return null;
}

/* Dot grid (rogo): on dark sections, a field of dots brightens in a soft
   circle around the pointer. One listener for the whole site; the layer is
   added to a section the first time the pointer enters it. Only for a mouse
   or trackpad, and never when motion is paused or reduced. */
const DOTS = '.dx-band.ink, [data-dots], .pn-sec, .e-hero-dark';
function dotGrid() {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return undefined;
  let cur = null, raf = 0, ev = null;
  const off = () => { cur?.classList.remove('dg-on'); cur = null; };
  const tick = () => {
    raf = 0;
    if (reducedMotion()) { off(); return; }
    const sec = ev.target instanceof Element ? ev.target.closest(DOTS) : null;
    if (sec !== cur) off();
    if (!sec) return;
    cur = sec;
    if (!sec.querySelector(':scope > .dotg')) {
      const g = document.createElement('span');
      g.className = 'dotg';
      g.setAttribute('aria-hidden', 'true');
      sec.prepend(g);
      sec.classList.add('has-dotg');
    }
    const r = sec.getBoundingClientRect();
    sec.style.setProperty('--gx', `${Math.round(ev.clientX - r.left)}px`);
    sec.style.setProperty('--gy', `${Math.round(ev.clientY - r.top)}px`);
    sec.classList.add('dg-on');
  };
  const move = (e) => { ev = e; if (!raf) raf = requestAnimationFrame(tick); };
  document.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('pointerleave', off);
  return () => { document.removeEventListener('pointermove', move); document.documentElement.removeEventListener('pointerleave', off); cancelAnimationFrame(raf); };
}

/* The rail's position bar: two custom properties on the rail itself, drawn as
   its background (styles.css, .has-bar), so no element is added to the page. */
function railBar(el, scrolls) {
  el.classList.toggle('has-bar', scrolls);
  if (!scrolls || el.dataset.bar) return;
  el.dataset.bar = '1';
  let raf = 0;
  const set = () => {
    raf = 0;
    const max = el.scrollWidth - el.clientWidth;
    el.style.setProperty('--rw', (el.clientWidth / el.scrollWidth).toFixed(3));
    el.style.setProperty('--rp', max > 0 ? (el.scrollLeft / max).toFixed(3) : '0');
  };
  el.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(set); }, { passive: true });
  set();
}

/* Each page is keyed by its path, so a new page fades up once; the first
   page (prerendered) shows at once. Children are the page's bands: .stage
   bands stay dark, the rest are the light sheets of the mixed theme. */
function Page({ children }) {
  const { pathname } = useLocation();
  const seen = useRef({ path: pathname, moved: false });
  if (seen.current.path !== pathname) seen.current = { path: pathname, moved: true };
  useEffect(() => { window.dispatchEvent(new Event('da:route')); }, [pathname]);
  // with view transitions the browser animates the change; the fade-up is for browsers without them
  const fade = seen.current.moved && !(typeof document !== 'undefined' && document.startViewTransition);
  return <div key={pathname} data-path={pathname} className={fade ? 'page page-in' : 'page'}>{children}</div>;
}

export default function App() {
  return (
    <>
      <Backdrop />
      <Header />
      <CommandLauncher />
      <main id="main" className="pt-[var(--hdr)]">
        <PageEffects />
        <Suspense fallback={<div className="page"><div className="min-h-screen" /></div>}>
          <Page>
          <Routes>
            <Route path="/" element={<Home />} />
            {/* the company page and the old Why page are now one page */}
            <Route path="/platform" element={<Navigate to="/why-deep-algorithms" replace />} />
            <Route path="/about-us" element={<Navigate to="/why-deep-algorithms" replace />} />
            {/* pages folded into others: the products card on home, the Zenstra tabs, the demo form */}
            <Route path="/products" element={<Navigate to="/" replace />} />
            <Route path="/contact" element={<Navigate to="/request-demo" replace />} />
            <Route path="/sitemap" element={<Navigate to="/" replace />} />
            {ZEN_OLD.map(([from, tab]) => <Route key={from} path={from} element={<Navigate to={`/agentic-ai/agentic-identity#cap-${tab}`} replace />} />)}
            {Object.entries(PRODUCT_PAGES).map(([k, P]) => <Route key={k} path={PRODUCTS[k].path} element={<P />} />)}
            <Route path="/solutions/:slug" element={<Solution />} />
            <Route path="/why-deep-algorithms" element={<Why />} />
            <Route path="/blogs" element={<Blog />} />
            <Route path="/blogs/:slug" element={<Article />} />
            <Route path="/request-demo" element={<Demo />} />
            {PROMPTBREAK ? <>
              <Route path="/promptbreak" element={<Promptbreak />} />
              <Route path="/promptbreak/leaderboard" element={<Promptbreak tab="board" />} />
              <Route path="/challenge" element={<Navigate to="/promptbreak" replace />} />
            </> : <>
              <Route path="/promptbreak/*" element={<Navigate to="/" replace />} />
              <Route path="/challenge" element={<Navigate to="/" replace />} />
            </>}
            {Object.keys(LEGAL).map((k) => <Route key={k} path={`/${k}`} element={<Legal id={k} />} />)}
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Page>
        </Suspense>
      </main>
      <Footer />
      <JumpBar />
      {PROMPTBREAK && <PromoPop />}
    </>
  );
}
