import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { reducedMotion } from '../lib/reduced.js';
import { BOWL, SLASH } from './introMark.js';

/* The opening, after rebrand.gallery's Magnific and Bytebase reveals
   (tools/intro-proto/h-icons.html is the prototype):
   1. search: single words on navy while two beams close in at the slash's angle;
   2. the cut: white, and the fused beam is the D's slash as the D lands from 3x;
   3. our three products (adapID, ICMS, Zenstra) pop in beside the D and fold into it;
   4. the wordmark slides out and the lockup flies into the header while the hero rises.
   Once per visit (session), never for reduced motion or automated browsers,
   any click, key or wheel skips it, and ?intro forces it. */

const SEEN = 'da-intro';
const WORDS = [['Securing', .12], ['identity', .4], ['for', .66], ['Banking', .9], ['Healthcare', 1.22], ['Government', 1.54], ['AI Agents', 1.86]];
const CUT = 2.3, ROW = 2.55, KIT = 2.98, GOV = 3.95, LOCK = 4.3, WIPE = 4.6, F0 = 5.3, END = F0 + .62;
const PRODUCTS = [['adapid', 'adapID AI'], ['icms', 'ICMS'], ['zenstra', 'Zenstra AI']];
const DL = Math.hypot(223, 300), D = [223 / DL, 300 / DL], N = [D[1], -D[0]];
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lin = (t, a, d) => cl((t - a) / d);
const ex = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const eio = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const ei = (x) => x * x * x;
const mix = (a, b, k) => a + (b - a) * k;

let decision; // made once per page load, so a second mount (React dev mode) cannot strand it
function shouldPlay() {
  if (decision !== undefined) return decision;
  let seen = false;
  try { seen = sessionStorage.getItem(SEEN) === '1'; } catch { /* private mode */ }
  const forced = new URLSearchParams(window.location.search).has('intro');
  decision = !reducedMotion() && (forced || (!seen && !navigator.webdriver));
  try { sessionStorage.setItem(SEEN, '1'); } catch { /* private mode */ }
  return decision;
}

// one frame of the film at time t (seconds); every element is placed from t alone
function draw(t, el) {
  const W = innerWidth, H = innerHeight, cx = W / 2, cy = H / 2 - H * .03, diag = Math.hypot(W, H);
  const phone = W < 700;
  // 1 · search
  const dark = t < CUT;
  el.dark.style.opacity = dark ? 1 : 0; el.beams.style.opacity = dark ? 1 : 0; el.word.style.opacity = dark ? 1 : 0;
  let wi = -1; WORDS.forEach(([, a], i) => { if (t >= a) wi = i; });
  const txt = wi < 0 ? '' : WORDS[wi][0];
  if (el.word.textContent !== txt) el.word.textContent = txt;
  const wu = wi < 0 ? 1 : ex(lin(t, WORDS[wi][1], .28));
  el.word.style.fontSize = Math.max(20, H * .032) + 'px';
  el.word.style.transform = `translateY(-50%) scale(${mix(1.12, 1, wu)})`; el.word.style.filter = `blur(${(1 - wu) * 5}px)`;
  const kBig = Math.min(H * .34, W * (phone ? .27 : .24)) / 322, u = 322 * kBig;
  const bu = eio(lin(t, 0, CUT));
  [[el.b1, 1], [el.b2, -1]].forEach(([b, side]) => {
    const off = side * mix(diag * .55, 12.6 * kBig * 3, bu), th = mix(3, 25.5 * kBig * 3, Math.pow(bu, 5)) / 2;
    const c = [cx + N[0] * off, cy + N[1] * off], a = [c[0] - D[0] * diag, c[1] - D[1] * diag], e = [c[0] + D[0] * diag, c[1] + D[1] * diag];
    b.setAttribute('points', [[a[0] + N[0] * th, a[1] + N[1] * th], [e[0] + N[0] * th, e[1] + N[1] * th], [e[0] - N[0] * th, e[1] - N[1] * th], [a[0] - N[0] * th, a[1] - N[1] * th]].map((p) => p.join(',')).join(' '));
    b.style.opacity = ex(lin(t, .05, .5));
  });
  // 2 · the cut, the D, the lockup, the flight
  const L = Math.min(W * (phone ? .8 : .46), 860), LH = L * 142 / 640, x0 = (W - L) / 2, y0 = (H - LH) / 2 - H * .03;
  const fly = eio(lin(t, F0, .6)), hl = el.target?.getBoundingClientRect();
  const tx = hl && hl.width ? hl : { left: x0, top: y0, width: L };
  const fx = mix(x0, tx.left, fly), fy = mix(y0, tx.top, fly), fs = mix(1, tx.width / L, fly), kLock = .2047 * L / 308;
  const land = mix(3, 1, ex(lin(t, CUT, .55))) * (1 + .015 * lin(t, CUT + .5, 1.2)), lk = eio(lin(t, LOCK, .55));
  const row = eio(lin(t, ROW, .5)) * (1 - eio(lin(t, GOV + .1, .45))), rowDx = -(phone ? 1.25 : 1.42) * u * row;
  const pulse = 1 + .06 * Math.sin(Math.PI * lin(t, GOV + .36, .3));
  const k = mix(kBig * land * pulse, kLock * fs, lk);
  const mx = mix(cx + rowDx - 154 * kBig * land * pulse, fx, lk), my = mix(cy - 162 * kBig * land * pulse, fy + (LH - 322 * kLock) / 2 * fs, lk);
  el.mark.setAttribute('transform', `translate(${mx} ${my}) scale(${k})`);
  el.svg.style.opacity = t >= CUT ? 1 : 0;
  // the page shows through as the lockup flies home
  el.paper.style.opacity = t < CUT ? 0 : 1 - lin(t, F0, .35);
  // 3 · the products pop in beside the D, then fold into it
  const gcx = mx + 100 * k, gcy = my + 175 * k, isz = (phone ? .55 : .78) * u, step = phone ? .68 : .95, x0p = phone ? -.15 : -.3;
  el.prods.forEach((p, i) => {
    const a = KIT + i * .15, pu = ex(lin(t, a, .5)), gu = ei(lin(t, GOV + i * .05, .34));
    const hx = cx + (x0p + i * step) * u, hy = cy + Math.sin((t - a) * 2.4 + i) * u * .012 * pu;
    const x = mix(hx, gcx, gu), y = mix(hy + (1 - pu) * -.12 * u, gcy, gu);
    p.style.width = isz + 'px'; p.style.fontSize = Math.max(12, u * .088) + 'px';
    p.lastChild.style.opacity = cl(1 - gu * 4) * ex(lin(t, a + .18, .4));
    p.style.transform = `translate(${x - isz / 2}px, ${y - isz * .5}px) rotate(${(1 - pu) * -10 + gu * 25}deg) scale(${mix(1.7, 1, pu) * (1 - .9 * gu)})`;
    p.style.opacity = t < a || gu >= 1 ? 0 : 1;
  });
  // 4 · the wordmark slides out of the D
  const kw = ex(lin(t, WIPE, .6)), ww = .7516 * L;
  el.wd.style.width = ww + 'px';
  el.wd.style.transform = `translate(${fx + (.2484 * L - (1 - kw) * ww * .18) * fs}px, ${fy}px) scale(${fs})`;
  el.wd.style.clipPath = `inset(0 0 0 ${(1 - kw) * 18}%)`;
  el.wd.style.opacity = t >= WIPE ? 1 : 0;
}

export default function Intro() {
  const [on, setOn] = useState(false);
  const [out, setOut] = useState(false);
  const ref = useRef(null);

  // decide, once
  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove('intro-pre');
    if (shouldPlay()) { setOn(true); html.classList.add('intro-on'); }
  }, []);

  // while it plays: lock scroll, run the clock, close at the end or on any input
  useEffect(() => {
    if (!on || !ref.current) return undefined;
    const html = document.documentElement, prev = html.style.overflow, r = ref.current;
    html.style.overflow = 'hidden';
    const q = (s) => r.querySelector(s);
    const el = {
      dark: q('.ih-dark'), beams: q('.ih-beams'), b1: q('.ih-b1'), b2: q('.ih-b2'), word: q('.ih-word'), svg: q('.ih-sv'), mark: q('.ih-m'),
      paper: q('.ih-paper'), prods: [...r.querySelectorAll('.ih-p')], wd: q('.ih-wd'),
      target: [...document.querySelectorAll('header .hdr-logo')].find((i) => i.getBoundingClientRect().width > 0 && getComputedStyle(i).opacity !== '0') || document.querySelector('header .hdr-logo'),
    };
    let done = false, raf = 0, t2, handed = false;
    // the header's own logo waits for the flying lockup, so there are never two on screen
    const hideLogo = el.target?.style;
    if (hideLogo) hideLogo.visibility = 'hidden';
    const t0 = performance.now();
    const finish = () => {
      if (done) return; done = true;
      cancelAnimationFrame(raf);
      setOut(true);
      if (hideLogo) hideLogo.visibility = '';
      html.style.overflow = prev;
      html.classList.remove('intro-on');
      if (!handed) window.dispatchEvent(new Event('da:intro-done'));
      t2 = setTimeout(() => setOn(false), 450);
    };
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      draw(t, el);
      // the hero starts rising while the lockup flies home
      if (!handed && t >= F0) { handed = true; html.classList.remove('intro-on'); window.dispatchEvent(new Event('da:intro-done')); }
      if (t >= END) { finish(); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener('keydown', finish);
    window.addEventListener('pointerdown', finish);
    window.addEventListener('wheel', finish, { passive: true });
    return () => {
      cancelAnimationFrame(raf); clearTimeout(t2);
      if (hideLogo) hideLogo.visibility = '';
      window.removeEventListener('keydown', finish); window.removeEventListener('pointerdown', finish); window.removeEventListener('wheel', finish);
      if (!done) { html.style.overflow = prev; html.classList.remove('intro-on'); }
    };
  }, [on]);

  if (!on) return null;
  // straight onto <body>, above the fixed header and outside any page layer
  return createPortal(
    <div ref={ref} className={`ih${out ? ' out' : ''}`} aria-hidden="true">
      <div className="ih-paper" />
      <div className="ih-dark" />
      <svg className="ih-beams"><defs><filter id="ih-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="16" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
        <polygon className="ih-b1" fill="#00a8e8" filter="url(#ih-glow)" /><polygon className="ih-b2" fill="#2a86d6" filter="url(#ih-glow)" /></svg>
      <p className="ih-word" />
      {PRODUCTS.map(([k, n]) => <div key={k} className="ih-p"><img src={`/brand/products/${k}.webp`} alt="" /><span>{n}</span></div>)}
      <img className="ih-wd" src="/brand/wordmark.webp" alt="" />
      <svg className="ih-sv"><g className="ih-m"><path fill="#0068a8" fillRule="evenodd" d={BOWL} /><polygon points={SLASH} fill="#00a8e8" /></g></svg>
    </div>,
    document.body,
  );
}
