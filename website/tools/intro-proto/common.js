// Shared shell for the three intro prototypes: one clock (real time, or seek(t) for frame-exact recording),
// easing helpers, and the hero the intro hands off into (a copy of the live site's first screen).
export const Q = new URLSearchParams(location.search);
export const REC = Q.has('rec');
export const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lin = (t, a, d) => cl((t - a) / d);
export const eo = (x) => 1 - Math.pow(1 - x, 3);             // cubic out
export const ex = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)); // expo out: lands fast, long tail
export const eio = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const ei = (x) => x * x * x;
export const mix = (a, b, k) => a + (b - a) * k;
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// the hero: header bar + headline, hidden until the intro brings it in
export function mountHero() {
  document.body.insertAdjacentHTML('beforeend', `
  <header id="hdr"><img id="hdr-logo" src="/public/brand/logo-lockup-inverse.webp" alt="Deep Algorithms">
    <nav><span>Products</span><span>Solutions</span><span>Blogs</span><span>Why Deep Algorithms</span></nav>
    <span class="cta">Book a demo</span></header>
  <section id="hero"><h1><span class="hl">Discover every</span><span class="hl"><span class="pill">human</span> identity.</span></h1>
    <p class="sub">Securing your identities and digital ecosystem from AI-driven threats.</p>
    <p class="btns"><span class="cta">Book a demo</span><span class="ghost">Try agentic AI security →</span></p></section>
  <button id="replay" title="Replay (R)">Replay</button>`);
  $('#replay').onclick = () => window.replay?.();
}
// the hero rising in: header drops, each line lifts out of a mask, the rest follows
export function heroIn(t, a) {
  const k = (d, dur = .6) => ex(lin(t, a + d, dur));
  const h = $('#hdr'); h.style.opacity = k(0); h.style.transform = `translateY(${(1 - k(0)) * -14}px)`;
  $$('#hero .hl').forEach((l, i) => { const q = k(.08 + i * .08, .8); l.style.transform = `translateY(${(1 - q) * 105}%)`; l.style.opacity = q > 0 ? 1 : 0; });
  [['.sub', .3], ['.btns', .4]].forEach(([s, d]) => { const q = k(d); const e = $(`#hero ${s}`); e.style.opacity = q; e.style.transform = `translateY(${(1 - q) * 16}px)`; e.style.filter = q < .99 ? `blur(${(1 - q) * 6}px)` : 'none'; });
  // the word pill cycles once the hero is up
  const words = ['human', 'machine', 'AI agent'], p = $('#hero .pill'), c = t - a - 1.4;
  const i = c < 0 ? 0 : Math.floor(c / 1.6) % 3, u = c < 0 ? 1 : (c % 1.6) / 1.6;
  if (p.textContent !== words[i]) p.textContent = words[i];
  const s = c < 0 ? 1 : u < .18 ? ex(u / .18) : u > .88 ? 1 - ei((u - .88) / .12) : 1;
  p.style.transform = `translateY(${(1 - s) * 12}px) scale(${mix(.94, 1, s)})`; p.style.opacity = s;
}

// one clock: real time with replay, or seek(t) driven by the recorder
export function run(draw) {
  window.seek = async (t) => { draw(t); };
  if (REC) return;
  let t0 = performance.now();
  window.replay = () => { t0 = performance.now(); };
  addEventListener('keydown', (e) => { if (e.key === 'r') window.replay(); });
  const loop = () => { draw((performance.now() - t0) / 1000); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
