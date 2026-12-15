// Landing prototype engine: every layer is drawn from story time T (seconds, 0..DUR).
// Live: the opening plays on the clock, then T follows scroll (Lenis-smoothed). ?rec: window.seek(t).
import Lenis from '/node_modules/lenis/dist/lenis.mjs';

const REC = new URLSearchParams(location.search).has('rec');
const DUR = 60, OPEN = 6.3, PX = 170; // live: opening + headline play on the clock // PX: scroll pixels per story second after the opening
const $ = (s) => document.querySelector(s);
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (T, a, b) => cl((T - a) / (b - a));
const lerp = (a, b, p) => a + (b - a) * p;
const eo = (p) => 1 - Math.pow(1 - p, 3);
const ex = (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p));
const eio = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const ei = (p) => p * p * p;
const kf = (T, k, e = eio) => { if (T <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (T <= k[i][0]) return lerp(k[i - 1][1], k[i][1], e((T - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))); return k[k.length - 1][1]; };
const rnd = (s) => { let t = (s * 2654435761 + 0x6d2b79f5) | 0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const html = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };
const txt = (el, h) => { if (el._t !== h) { el._t = h; el.textContent = h; } };
const css = (el, o) => { for (const k in o) { const v = String(o[k]); if (el.style[k] !== v) el.style[k] = v; } };
const show = (el, on) => css(el, { visibility: on ? 'visible' : 'hidden' });
const GL = '01#%&*+=<>/\\|_';
const scr = (s, p, T, seed = 0, w = 5) => { const n = s.length, k = Math.floor(p * n + 1e-6); let o = s.slice(0, k); for (let i = k; i < Math.min(n, k + w) && p > 0; i++) o += s[i] === ' ' ? ' ' : GL[Math.floor(rnd(i * 31 + Math.floor(T * 24) * 7 + seed) * GL.length)]; return o; };
const typed = (s, p) => s.slice(0, Math.round(cl(p) * s.length));
const blink = (T) => Math.floor(T * 2.4) % 2 === 0;
const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, a, parent) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (parent) parent.appendChild(e); return e; };
const L = [...document.querySelectorAll('.L')];
const byId = Object.fromEntries(L.map((e) => [e.id, e]));

// ---------- matrix (binary rain under statements) ----------
const matrix = (el, T, seed) => { const st = Math.floor(T * 9); if (el._st === st) return; el._st = st; let h = ''; for (let r = 0; r < 18; r++) { for (let c = 0; c < 24; c++) { const v = rnd(seed + r * 97 + c * 13 + st * 1009); h += v < 0.22 ? ' ' : v < 0.3 ? `<b>${v < 0.26 ? 1 : 0}</b>` : v < 0.65 ? '1' : '0'; } h += '\n'; } el.innerHTML = h; };

// ---------- L0 opening ----------
const FR = ['svc-payments-prod', 'agent:claims-bot', 'mcp://crm.internal', 'token.rotate()', 'jit.grant(4h)', 'role:db-admin', 'key:AKIA…7Q', 'okta.user/1042', 'scope:read.ledger', 'oauth.refresh', 'session.risk 0.82', 'sa-backup-nightly', 'copilot:finance', 'policy.check()', 'ad://corp/hr', 'last_used 214d', 'owner: none', 'secret.leak?', 'agent.task=refund', 'idp.sync'];
const frags = $('#frags');
const FX = FR.slice(0, 18).map((t, i) => { const e = document.createElement('span'); e.textContent = t.toUpperCase(); if (i % 4 === 1) e.style.color = 'rgba(80,140,240,.75)'; else if (i % 5 === 3) e.style.color = '#3c3c42'; let x, y, k = 0; do { x = 60 + rnd(i * 7 + 1 + k * 977) * 1240; y = 50 + rnd(i * 7 + 2 + k++ * 977) * 800; } while (y > 360 && y < 520 && x > 420 && x < 1020); css(e, { left: x + 'px', top: y + 'px' }); frags.appendChild(e); return { e, on: rnd(i + 50) * 0.3, off: 0.5 + rnd(i + 80) * 0.12 }; });
const BX = Array.from({ length: 22 }, (_, i) => { const e = document.createElement('i'); const left = i % 2 === 0; const w = 40 + rnd(i + 200) * 90, h = 22 + rnd(i + 230) * 14; const x = left ? 60 + rnd(i + 260) * 170 : 1200 + rnd(i + 260) * 150;  css(e, { left: x + 'px', top: 50 + rnd(i + 290) * 780 + 'px', width: w + 'px', height: h + 'px' }); frags.appendChild(e); return { e, on: 0.55 + rnd(i + 300) * 0.2 }; });
const AX = Array.from({ length: 10 }, (_, i) => { const e = document.createElement('em'); e.textContent = ['←', '/', '↑', '/', '→', '/', '/', '→', '/', '↓'][i]; if (i === 4) e.style.color = '#4d8dff'; css(e, { left: 330 + rnd(i + 400) * 780 + 'px', top: 120 + rnd(i + 420) * 640 + 'px' }); frags.appendChild(e); return { e, on: 0.7 + rnd(i + 440) * 0.3 }; });
const ldW = $('#ld-word'), ldL = $('#ld-line'), c0 = byId.L0.querySelector('.corners');
const MK = '<span style="display:inline-block;overflow:hidden;width:WWpx;height:34px;vertical-align:-5px"><img src="/public/brand/mark.webp" alt="" style="height:30px;width:30px;margin:2px 0 0 7px;filter:brightness(0) invert(.75)"></span>';
function drawL0(T) {
  FX.forEach((f, i) => css(f.e, { opacity: T > f.on && T < Math.min(f.off, 1.45) && Math.floor(T * 11 + i) % 6 ? 1 : 0, transform: `translateX(${Math.round(Math.sin(T * 5 + i) * 3)}px)` }));
  BX.forEach((b, i) => { const lit = ((T * 5 + i * 0.37) % 3) < 1.1 && T < 1.35; css(b.e, { opacity: T > b.on && T < 1.45 && Math.floor(T * 14 + i * 3) % 5 ? 1 : 0, background: lit ? (i % 3 ? '#3f7af0' : '#2a55c0') : '#16161b', transform: `translateX(${Math.round(Math.sin(T * 7 + i) * 8)}px)` }); });
  AX.forEach((a, i) => css(a.e, { opacity: T > a.on && T < 1.45 ? 1 : 0, transform: `translate(${Math.round(Math.sin(T * 4 + i * 2) * 14)}px,0)` }));
  const W = [['Discover', 0, 0.55], ['Every', 0.55, 1.05], ['Identity', 1.05, 1.62]].find((w) => T >= w[1] && T < w[2]);
  const SL = (m) => `<span style="color:var(--acc);font-weight:300;${m}">\\</span>`; // reference: two accent slashes frame the last word once the noise clears
  html(ldW, W ? (T > 1.45 && W[0] === 'Identity' ? SL('margin-right:130px') + 'Identity' + SL('margin-left:130px') : esc(scr(W[0], seg(T, W[1], W[1] + 0.16), T))) : '');
  { const k = eo(seg(T, 1.75, 2.0)), C = [[lerp(426, 80, k), lerp(269, 79, k)], [lerp(1041, 1359, k), lerp(269, 79, k)], [lerp(426, 80, k), lerp(634, 822, k)], [lerp(1041, 1359, k), lerp(634, 822, k)]];
    css(c0, { opacity: T > 1.7 ? 1 : 0 }); [...c0.children].forEach((e, i) => css(e, { left: C[i][0].toFixed(1) + 'px', top: C[i][1].toFixed(1) + 'px', right: 'auto', bottom: 'auto' })); }
  let h = '';
  if (T > 1.72 && T < 3.12) {
    const s = 'Identity security without the noise', p = seg(T, 1.72, 2.25);
    const w = 46 * eo(seg(T, 2.3, 2.55));
    if (w > 0.5) h = esc('Identity security') + MK.replace('WW', w.toFixed(1)) + esc('without the noise');
    else h = esc(scr(s, p, T));
    css(ldL, { color: T > 2.35 ? '#e6e6e9' : '#bdbdc2', fontWeight: 300 });
  } else if (T >= 3.12 && T < 4.0) {
    const p = T < 3.6 ? seg(T, 3.12, 3.45) : 1 - seg(T, 3.62, 3.95);
    const o = scr('Own every identity', p, T, 9); h = o.length > 10 ? `<span style="color:#8a8a90">${esc(o.slice(0, 10))}</span>${esc(o.slice(10))}` : `<span style="color:#8a8a90">${esc(o)}</span>`; css(ldL, { color: '#fff', fontWeight: 300 });
  }
  html(ldL, h);
}

// ---------- L1 hero ----------
const hdHero = $('#hero .hd'), hero = $('#hero'), h1a = $('#h1a'), h1b = $('#h1b'), veil = $('#veil'), menu = $('#menu'), menuLbl = $('#menu-lbl'), hbT = $('#hblack p');
const graph = $('#graph');
(function buildGraph() {
  const root = [495, 372], nodes = [];
  for (let i = 0; i < 46; i++) { const x = 70 + rnd(i * 3 + 900) * 850, y = 22 + rnd(i * 3 + 901) * 290; nodes.push([Math.round(x / 6) * 6, Math.round(y / 6) * 6]); }
  const g = sv('g', { class: 'tree' }, graph);
  nodes.forEach(([x, y], i) => { // each node hangs from a parent nearer the root: an L-shaped dotted run
    const cand = nodes.filter(([px, py]) => py > y + 20 && Math.abs(px - root[0]) < Math.abs(x - root[0]) + 30);
    const [px, py] = cand.length ? cand.reduce((a, b) => (Math.hypot(a[0] - x, a[1] - y) < Math.hypot(b[0] - x, b[1] - y) ? a : b)) : root;
    sv('path', { d: `M${x} ${y}V${(y + py) / 2}H${px}V${py}`, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.5, 'stroke-width': 2.2, 'stroke-dasharray': '0.1 5.5', 'stroke-linecap': 'round', class: 'flow' }, g);
    const big = rnd(i + 950) > 0.55;
    sv('rect', { x: x - 4.5, y: y - 4.5, width: 9, height: 9, fill: '#fff', 'fill-opacity': 0.45 }, g);
    if (big) sv('rect', { x: x - 9, y: y - 9, width: 18, height: 18, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.4 }, g);
  });
  sv('path', { d: `M${root[0]} ${root[1] - 26}V180`, stroke: '#fff', 'stroke-opacity': .5, 'stroke-width': 2.2, 'stroke-dasharray': '0.1 5.5', 'stroke-linecap': 'round', fill: 'none' }, g);
  sv('rect', { x: root[0] - 17, y: root[1] - 26, width: 34, height: 34, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.6, 'stroke-width': 1.5 }, g);
  sv('rect', { x: root[0] - 10, y: root[1] - 19, width: 20, height: 20, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.5 }, g);
  const T = [['AI agent', 358, 55], ['Service account', 379, 107], ['Human', 196, 127], ['API key', 400, 152], ['Token', 274, 222], ['MCP server', 438, 221], ['Endpoint', 355, 245]];
  const LN = [[2, 4], [2, 5], [3, 4], [1, 6], [0, 6], [3, 6]];
  const lg = sv('g', {}, graph);
  graph._lines = LN.map(([a, b]) => sv('line', { x1: T[a][1], y1: T[a][2], x2: T[b][1], y2: T[b][2], stroke: '#fff', 'stroke-opacity': 0.75, 'stroke-width': 1.1, pathLength: 1, 'stroke-dasharray': 1, 'stroke-dashoffset': 1 }, lg));
  graph._tags = T.map(([t, x, y]) => { const g2 = sv('g', { class: 'tag' }, graph); const w = t.length * 5.6 + 18; sv('rect', { x: x - 6, y: y - 8, width: w, height: 16 }, g2); sv('rect', { x: x - 6, y: y - 8, width: 4, height: 16, style: 'fill:#0b0b0c' }, g2); const te = sv('text', { x: x + 5, y: y + 3.4 }, g2); te.textContent = t; return g2; });
  graph._flow = [...graph.querySelectorAll('.flow')];
})();
let liveMenu = 0, liveMenuTo = 0;
const menuAmt = (T) => (REC ? seg(T, 6.92, 7.05) * (1 - seg(T, 8.3, 8.42)) : liveMenu);
const MNL = [...document.querySelectorAll('#menu nav a')]; MNL.unshift([...document.querySelector('#menu .mn-hd span').childNodes].find((n) => n.nodeType === 3)); MNL.forEach((e) => { e._s = e.textContent; });
function drawL1(T) {
  // the page rises as a white block from the bottom centre (clip-path inset)
  // a bar rises, then the whole page scales up from it (uniform scale; the top edge unrolls faster)
  const lin = (p) => p, r = seg(T, 3.95, 4.1), hp = eio(seg(T, 4.1, 4.4));
  // measured from the reference: fast to 0.59 by 4.5 s, a slow drift, then a second push to full
  const sc = kf(T, [[4.1, 0.139], [4.2, 0.37], [4.35, 0.51], [4.5, 0.59], [4.75, 0.655], [5.0, 0.71], [5.25, 0.89], [5.5, 0.98], [5.7, 1]], lin), g = seg(T, 4.1, 5.7), top = g > 0 ? lerp(900 - 12 / 0.139, 0, hp) : lerp(900, 900 - 12 / 0.139, eo(r));
  css(byId.L1, { transformOrigin: '50% 100%', transform: g >= 1 ? 'none' : `translateY(${kf(T, [[4.1, 0], [4.4, 0], [4.6, -98], [4.8, -123], [5.0, -98], [5.25, -6], [5.5, 0]], lin).toFixed(1)}px) scale(${sc.toFixed(4)})`, clipPath: top <= 0.5 ? 'none' : `inset(${top.toFixed(1)}px 0 0 0)`, background: 'transparent' });
  css($('#wash'), { opacity: (1 - seg(T, 4.5, 4.62)).toFixed(3) });
  const c1 = seg(T, 4.55, 5.3), c2 = seg(T, 4.7, 5.55);
  html(h1a, esc(typed('Identity Security', c1)) + (T < 5.95 && T > 4.5 && (c1 < 1 || blink(T)) ? '<i class="caret"></i>' : ''));
  html(h1b, esc(typed('For The AI Era', c2)) + (T < 6.2 && T > 4.65 && (c2 < 1 || blink(T)) ? '<i class="caret"></i>' : ''));
  graph._tags.forEach((t, i) => { const p = eo(seg(T, 5.3 + i * 0.08, 5.6 + i * 0.08)); t.setAttribute('opacity', p); t.setAttribute('transform', `translate(0 ${(1 - p) * 6})`); });
  graph._lines.forEach((l, i) => l.setAttribute('stroke-dashoffset', 1 - eo(seg(T, 5.85 + i * 0.07, 6.35 + i * 0.07))));
  graph._flow.forEach((f, i) => f.setAttribute('stroke-dashoffset', (-T * 14 - i * 1.7).toFixed(1)));
  [...$('#arrows').children].forEach((a, i) => css(a, { opacity: 0.35 + 0.65 * (Math.floor(T * 3 - i) % 3 === 0 ? 1 : 0) }));
  // menu: hover scramble, grey blurred page, panel drops from the top right
  const m = menuAmt(T);
  // reference: the panel slides in from the right inside its own box (measured 6.9-7.35), items scramble in, slides back out at 8.35
  const mo = REC ? kf(T, [[6.85, 0], [6.9, 0.11], [7.05, 0.58], [7.2, 0.88], [7.35, 1]], (p) => p) : eo(liveMenu), off = 417 * (1 - mo), cq = REC ? seg(T, 8.3, 8.55) : 0, cL = 417 * cq * cq; // closing wipes from the left, content still
  css(veil, { background: `rgba(150,150,156,${(0.55 * m).toFixed(3)})` });
  css(menu, { height: '596px', transform: `translateX(${off.toFixed(1)}px)`, clipPath: `inset(0 ${off.toFixed(1)}px 0 ${cL.toFixed(1)}px)`, opacity: REC ? 1 - 0.55 * seg(T, 8.3, 8.42) : 1, visibility: mo > 0.001 && cq < 1 ? 'visible' : 'hidden' });
  if (REC) { MNL.forEach((e, i) => txt(e, scr(e._s, seg(T, 7.0 + i * 0.05, 7.4 + i * 0.05), T, i + 20, 3))); }
  // zoom into the black panel
  const z = T < 8.85 ? 0 : kf(T, [[8.85, 0], [9.0, 0.27], [9.2, 0.63], [9.4, 0.84], [9.65, 1]], (p) => p), s = Math.exp(lerp(0, Math.log(3.6), z));
  css(hero, { transform: `translate(${lerp(0, -495, z)}px,${lerp(0, 145, z)}px) scale(${s.toFixed(4)})`, filter: m > 0.01 ? `blur(${(7 * m).toFixed(2)}px)` : 'none' });
  hbT._full = hbT._full || [...hbT.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('\n'); if (REC) txt(hbT, typed(hbT._full, seg(T, 4.75, 5.55)));
  css(hdHero, { opacity: T > 8.8 ? 0 : 1 });
  css(hbT, { opacity: T < 8.7 ? 1 : 0 }); ZOOM.s = s; ZOOM.z = z;
}

// ---------- L1b zoomed line ----------
const ZOOM = { s: 1, z: 0 };
// the page header stays pinned while the page zooms under it (a clone above the zooming hero)
const hdPin = $('#hero .hd').cloneNode(true); hdPin.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id')); css(hdPin, { background: '#fff', color: '#0b0b0c', zIndex: 5 }); hdPin.querySelector('.hd-logo span').textContent = 'Deep Algorithms'; byId.L1b.appendChild(hdPin);
function drawL1b(T) {
  css(hdPin, { opacity: T > 8.8 && T < 9.1 ? 1 : 0 });
  // the panel's own sentence rides the zoom: it re-centres in the panel and grows to 2x (45 px)
  const z = T < 8.85 ? 0 : kf(T, [[8.85, 0], [9.0, 0.27], [9.2, 0.63], [9.4, 0.84], [9.65, 1]], (p) => p), s = Math.exp(lerp(0, Math.log(3.6), z));
  const cx = 1215 - 495 * z, cy = 305 + 145 * z, f = Math.min(s, 1.96) / 1.96, o = ei(seg(T, 10.05, 10.4));
  const sx = lerp(1018 + 145, cx, eo(seg(T, 8.7, 9.1))), sy = lerp(440, cy, eo(seg(T, 8.7, 9.1)));
  css($('#zt'), { visibility: T < 8.7 ? 'hidden' : 'visible', transform: `translate(${(sx - 720).toFixed(1)}px,${(sy - 442 - 240 * o).toFixed(1)}px) scale(${(f).toFixed(4)})`, opacity: 1 - o });
}

// ---------- L2 radar ----------
const rdT = [...$('#rd-t').children], ring = $('#ring'), sweep = $('#sweep'), beam = $('#beam'), mx2 = $('#mx2');
const SW = Array.from({ length: 18 }, () => sv('path', { fill: 'url(#swg)' }, $('#rd')));
$('#rd').insertBefore(beam, SW[0]); SW.forEach((p) => $('#rd').insertBefore(p, beam));
const arc = (r, a0, a1) => { const p = (a) => [r * Math.cos(a), r * Math.sin(a)]; const [x0, y0] = p(a0), [x1, y1] = p(a1); return `M0 0L${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}Z`; };
function drawL2(T0) {
  const T = T0 + 0.4 - 0.25 * seg(T0, 10.9, 11.7); // enters 0.4 s early; L3 covers it from 11.7 earlier than its authored times
  rdT.forEach((l, i) => { const p = eo(seg(T, 10.62 + i * 0.09, 11.15 + i * 0.09)); css(l, { opacity: p, transform: `translateY(${(1 - p) * 70}px)` }); });
  const g = eo(seg(T, 10.6, 11.7));
  ring.setAttribute('r', kf(T0, [[10.4, 70], [10.7, 102], [10.9, 118], [11.2, 151], [11.7, 175]], (p) => p).toFixed(1)); ring.setAttribute('opacity', seg(T, 10.6, 10.9));
  const a = (-150 + (T0 - 10.7) * 420) * Math.PI / 180, R = 130 + 140 * g;
  SW.forEach((p, k) => { p.setAttribute('d', arc(R, a - (k + 1) * 0.1, a - k * 0.1 + 0.004)); p.setAttribute('opacity', (seg(T, 10.7, 11.1) * Math.pow(1 - k / SW.length, 1.6) * 0.95).toFixed(3)); });
  const w = 0.03; beam.setAttribute('d', `M${18 * Math.cos(a)} ${18 * Math.sin(a)}L${R * Math.cos(a - w)} ${R * Math.sin(a - w)}L${R * Math.cos(a + 0.012)} ${R * Math.sin(a + 0.012)}Z`);
  matrix(mx2, T, 2); css(mx2, { opacity: seg(T, 10.8, 11.3) });
  const o = ei(seg(T, 11.82, 12.08)); css(byId.L2, { opacity: 1 - o });
}

// ---------- L3 statements ----------
const _x = 0, s1 = $('#s1'), s1b = $('#s1b'), s2 = $('#s2'), s2b = $('#s2b'), pill = $('#pill'), s3 = $('#s3'), s3m = $('#s3m'), mx3 = $('#mx3');
// the appended phrase opens its width (the line re-centres), arriving blurred and settling
const grow = (el, p) => { if (!el._w) { css(el, { maxWidth: 'none' }); el._w = el.scrollWidth + 4; } css(el, { maxWidth: `${(el._w * eio(p)).toFixed(1)}px`, overflow: 'hidden', verticalAlign: 'bottom', marginLeft: `${16 * eio(p)}px`, opacity: seg(p, 0.25, 1), filter: p < 1 ? `blur(${((1 - p) * 7).toFixed(1)}px)` : 'none', whiteSpace: 'nowrap' }); };
const rise = (el, p, out = 0, dy = 50) => css(el, { opacity: eo(p) * (1 - out), transform: `translateY(${(1 - eo(p)) * dy - 70 * ei(out)}px)` });
function drawL3(T) {
  matrix(mx3, T, 3); css(mx3, { opacity: seg(T, 11.7, 12.1) });
  css(byId.L3, { transform: `translateY(${(PSC(T) - 830).toFixed(1)}px)` });
  rise(s1, seg(T, 11.68, 12.08), seg(T, 13.5, 13.8)); grow(s1b, seg(T, 12.5, 12.9));
  const pu = eio(seg(T, 14.6, 15.0)), po = seg(T, 16.45, 16.7), pi = eo(seg(T, 13.72, 14.0));
  css(pill, { opacity: pi * (1 - po), transform: `translate(-50%,${lerp(0, -118, pu)}px) scale(${(lerp(0.82, 1, pi) * lerp(1, 0.8, pu) * lerp(1, 0.78, eio(seg(T, 15.7, 16.4)))).toFixed(3)})` });
  rise(s2, seg(T, 14.7, 15.1), seg(T, 16.45, 16.7)); grow(s2b, seg(T, 15.85, 16.25)); { const g = Math.round(255 - 105 * seg(T, 15.9, 16.25)); css(s2, { color: `rgb(${g},${g},${g + 4})` }); } // reference greys the first half as the answer arrives
  const so = 0, m = eo(seg(T, 16.7, 17.0)), hop = Math.sin(Math.PI * seg(T, 17.05, 17.4));
  css(s3m, { opacity: m * (1 - so), transform: `translateY(${(1 - m) * 40 - hop * 10 - 80 * ei(so)}px) rotate(${-14 * hop}deg)` });
  rise(s3, seg(T, 16.8, 17.15), so);
}


// pixel lock for glass pills
document.querySelectorAll('svg.px').forEach((s) => { const L = ['..#####..', '.#.....#.', '.#.....#.', '.#.....#.', '#########', '#.......#', '#...#...#', '#...#...#', '#.......#', '#########', '.........'];
  L.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') sv('rect', { x, y, width: 1.02, height: 1.02, fill: '#fff' }, s); })); });

// ---------- L4 products, problem ----------
const pHead = $('#p-head'), phT = [...$('#ph-t').children], cards = [$('#c1'), $('#c2'), $('#c3')], orb = $('#orb');
const CK = [ // tops measured from the reference frames
  { x: 815, k: [[18.75, 905], [19.0, 693], [19.4, 632], [19.8, 601], [20.2, 290], [20.5, 236], [21.0, 212], [21.25, 163], [21.5, -78], [22.0, -242], [22.5, -457], [23.0, -700]], e: [19.6, 20.6] },
  { x: 76, k: [[21.25, 905], [21.5, 814], [22.0, 648], [22.5, 434], [23.0, 244], [23.5, 231], [24.0, -155], [24.5, -239], [25.0, -700]], e: [22.0, 23.0] },
  { x: 455, k: [[23.7, 905], [24.0, 744], [24.5, 661], [25.0, 398], [25.5, 338], [26.0, 271]], e: [24.5, 25.3] },
];
const iso = (x, y, z, s = 1) => [(x - y) * 0.866 * s, (x + y) * 0.5 * s - z * s];
const P = (pts) => pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
(function buildArt() {
  const a1 = $('#art1'), a2 = $('#art2'), st = { fill: 'none', stroke: '#3c3d46', 'stroke-width': 1 };
  const u = 34; // 3x3x3 wireframe cube, glowing lid carrying the adapID mark
  for (let i = 0; i <= 3; i++) for (let j = 0; j <= 3; j++) {
    sv('polyline', { points: P([iso(i * u, j * u, 0), iso(i * u, j * u, 3 * u)]), ...st }, a1);
    if (i < 3) sv('polyline', { points: P([iso(i * u, j * u, 0), iso((i + 1) * u, j * u, 0)]), ...st }, a1);
    if (j < 3) sv('polyline', { points: P([iso(i * u, j * u, 0), iso(i * u, (j + 1) * u, 0)]), ...st }, a1);
  }
  for (let z = 1; z <= 2; z++) for (let i = 0; i <= 3; i++) { sv('polyline', { points: P([iso(i * u, 0, z * u), iso(i * u, 3 * u, z * u)]), ...st }, a1); sv('polyline', { points: P([iso(0, i * u, z * u), iso(3 * u, i * u, z * u)]), ...st }, a1); }
  // glowing top tier inside the cube (light pooled under the lid)
  const df = sv('defs', {}, a1), lg = sv('linearGradient', { id: 'tg', x1: 0, y1: 0, x2: 0, y2: 1 }, df);
  sv('stop', { offset: 0, 'stop-color': '#4f8dff', 'stop-opacity': 0.95 }, lg); sv('stop', { offset: 1, 'stop-color': '#1b4fd9', 'stop-opacity': 0 }, lg);
  const z2 = 1.7 * u, z3 = 3 * u;
  sv('polygon', { points: P([iso(3 * u, 0, z3), iso(3 * u, 3 * u, z3), iso(3 * u, 3 * u, z2), iso(3 * u, 0, z2)]), fill: 'url(#tg)', opacity: 0.85 }, a1);
  sv('polygon', { points: P([iso(0, 3 * u, z3), iso(3 * u, 3 * u, z3), iso(3 * u, 3 * u, z2), iso(0, 3 * u, z2)]), fill: 'url(#tg)', opacity: 0.6 }, a1);
  const lid = sv('g', { class: 'lid' }, a1);
  const c = [[-6, -6], [3 * u + 6, -6], [3 * u + 6, 3 * u + 6], [-6, 3 * u + 6]];
  sv('polygon', { points: P(c.map(([x, y]) => iso(x, y, 3 * u + 10))), fill: '#0c1020', stroke: '#8fb6ff', 'stroke-width': 1.2 }, lid);
  sv('polygon', { points: P([iso(3 * u + 6, -6, 3 * u + 10), iso(3 * u + 6, 3 * u + 6, 3 * u + 10), iso(3 * u + 6, 3 * u + 6, 3 * u + 2), iso(3 * u + 6, -6, 3 * u + 2)]), fill: '#1d2232', stroke: '#8fb6ff', 'stroke-width': 0.8 }, lid);
  sv('polygon', { points: P([iso(-6, 3 * u + 6, 3 * u + 10), iso(3 * u + 6, 3 * u + 6, 3 * u + 10), iso(3 * u + 6, 3 * u + 6, 3 * u + 2), iso(-6, 3 * u + 6, 3 * u + 2)]), fill: '#141824', stroke: '#8fb6ff', 'stroke-width': 0.8 }, lid);
  const [cx, cy] = iso(1.5 * u, 1.5 * u, 3 * u + 10);
  sv('image', { href: '/public/brand/products/adapid.webp', x: cx - 24, y: cy - 24, width: 48, height: 48, transform: `matrix(0.866 0.5 -0.866 0.5 ${cx - 0.866 * cx + 0.866 * cy} ${cy - 0.5 * cx - 0.5 * cy})` }, lid);
  const [gx, gy] = iso(1.5 * u, 1.5 * u, 0);
  sv('ellipse', { cx: gx, cy: gy + 14, rx: 150, ry: 60, fill: 'url(#cg)', opacity: 0.0 }, a1);
  a1._lid = lid;
  // Zenstra: three plates sliding past each other, accent edges, the mark on the top plate
  a2._pl = [0, 1, 2].map((k) => { const g = sv('g', {}, a2); const w = 150, d = 56, h = 12;
    const q = (x, y, z) => iso(x - w / 2, y - d / 2, z);
    sv('polygon', { points: P([q(0, 0, h), q(w, 0, h), q(w, d, h), q(0, d, h)]), fill: '#0c1020', stroke: k === 1 ? '#8fb6ff' : '#4a4d5a', 'stroke-width': 1.1 }, g);
    sv('polygon', { points: P([q(w, 0, h), q(w, d, h), q(w, d, 0), q(w, 0, 0)]), fill: k === 1 ? '#1b6fd9' : '#22242c' }, g);
    sv('polygon', { points: P([q(0, d, h), q(w, d, h), q(w, d, 0), q(0, d, 0)]), fill: k === 1 ? '#1450a8' : '#17181e' }, g);
    for (let i = 1; i < 6; i++) sv('polyline', { points: P([q(14 + i * 20, 10, h), q(14 + i * 20, d - 10, h)]), stroke: '#2d3040', 'stroke-width': 1, fill: 'none' }, g);
    if (k === 1) { const [ix, iy] = q(w - 28, d / 2, h); sv('image', { href: '/public/brand/products/zenstra.webp', x: ix - 14, y: iy - 14, width: 28, height: 28, style: 'filter:brightness(0) invert(1)' }, g); }
    return g; });
})();
const sides = $('#sides');
const SD = [['Identity sprawl', 'Too many accounts\nto track', 194, 360, 'l'], ['Standing access', 'Rights nobody\nremoves', 194, 491, 'l'], ['Shadow agents', 'AI acting\nunseen', 194, 620, 'l'], ['Manual reviews', 'Teams lose\nhours', 1118, 360, 'r'], ['Leaked secrets', 'Keys in code\nand chat', 1118, 491, 'r'], ['Slow audits', 'Evidence takes\nweeks', 1118, 620, 'r']].map(([t, s, x, y, k]) => {
  const d = document.createElement('div'); d.className = 'sd'; css(d, k === 'l' ? { left: x - 54 + 'px', top: y + 'px', textAlign: 'right' } : { left: x + 'px', top: y + 'px' }); d.innerHTML = '<b></b><span></span>'; sides.appendChild(d);
  const c = document.createElement('i'); c.className = 'cn ' + k; css(c, k === 'l' ? { left: '354px', width: '60px', top: y + 31 + 'px' } : { left: '1036px', width: '60px', top: y + 31 + 'px' }); sides.appendChild(c);
  return { d, c, t, s, x, y };
});
const FB = [[80, 394, 248, 118], [448, 303, 542, 301], [1110, 394, 250, 120]];
const fbs = [$('#fb1'), $('#fb2'), $('#fb3')];
fbs.forEach((e, i) => css(e, { left: FB[i][0] + 'px', top: FB[i][1] + 'px', width: FB[i][2] + 'px', height: FB[i][3] + 'px' }));
css($('#fl1'), { left: '328px', width: '120px', top: '453px' }); css($('#fl2'), { left: '990px', width: '120px', top: '453px' });
const blocks = $('#blocks');
const SRC = [...SD.map((s) => [s.x, s.y, 140, 52]), ...[0, 1, 2, 3, 4, 5].map((i) => [472, 337 + i * 25.6, [170, 230, 190, 200, 150, 170][i], 12]), [472, 652, 260, 12], [472, 688, 160, 12]];
const BL = SRC.map(() => { const e = document.createElement('i'); blocks.appendChild(e); return e; });
const pbT = [...$('#pb-t').children], pbSay = $('#pb-say'), termL = [...$('#term').children], tOk = $('#t-ok'), tIn = $('#t-in');
function drawCard(el, c, T, i) {
  const y = kf(T, c.k, (p) => p), e = eio(seg(T, c.e[0], c.e[1]));
  css(el, { left: c.x + 'px', top: y.toFixed(1) + 'px', visibility: T > c.k[0][0] && y > -600 ? 'inherit' : 'hidden' });
  css(el.firstElementChild, { height: `${lerp(82, 398, e).toFixed(1)}px` });
  const art = el.querySelector('.art'); if (art) css(art, { opacity: 1 - 0.55 * seg(-y, -230, 60) });
  
}
const PG = (T) => (T < 29.2 ? 0 : kf(T, [[29.2, 0], [29.5, -20], [29.75, -262], [30.0, -280], [30.3, -436], [31.0, -504], [31.25, -648], [31.8, -930]]));
const PSC = (T) => 830 * (1 - eo(seg(T, 18.2, 19.5))); // statements -> products as one page scroll
function drawL4(T) {
  css($('#p-line'), { opacity: seg(T, 18.9, 19.4) * (1 - seg(T, 31.0, 31.6)), clipPath: `inset(${T < 20.3 ? 290 + PSC(T) : T > 25.4 && T < 29.9 ? 610 + PG(T) : 0}px 0 0 0)` });
  // head
  const hu = eio(seg(T, 19.7, 20.5));
  css(pHead, { transform: `translateY(${(PSC(T) - 560 * hu).toFixed(1)}px)` });
  const a = seg(T, 18.42, 19.0), b = seg(T, 18.6, 19.15);
  txt($('#ph-k'), scr('Our products', seg(T, 18.35, 18.75), T, 3, 1));
  html(phT[0], esc(typed('Identity security', a)) + (T > 18.42 && T < 19.9 && (a < 1 || blink(T)) ? '<i class="caret"></i>' : ''));
  html(phT[1], esc(typed('with clarity', b)) + (T > 18.55 && T < 20.1 && (b < 1 || blink(T)) ? '<i class="caret"></i>' : ''));
  { const S = 'From scattered identities to governed access', k = Math.round(S.length * seg(T, 18.85, 19.35)); html($('#ph-s'), esc(S.slice(0, k)) + '<span style="visibility:hidden">' + esc(S.slice(k)) + '</span>'); }
  // cards
  const prob = seg(T, 27.3, 27.5);
  cards.forEach((el, i) => drawCard(el, CK[i], T, i));
  css(cards[2], { opacity: (1 - 0.6 * seg(T, 26.95, 27.15)) * (1 - prob) });
  const lid = $('#art1')._lid; lid.setAttribute('transform', `translate(0 ${(-6 - 5 * Math.sin(T * 2.2)).toFixed(2)})`);
  $('#art2')._pl.forEach((g, k) => g.setAttribute('transform', `translate(${(Math.sin(T * 1.6 + k * 2.1) * 14).toFixed(1)} ${(-k * 36 + 40 + Math.sin(T * 1.6 + k * 2.1) * 4).toFixed(1)})`));
  termL.forEach((l, i) => { const t0 = 24.65 + i * (i < 4 ? 0.12 : 0.4); css(l, { opacity: T > t0 ? (T < t0 + 0.1 ? 0.45 : 1) : 0 }); });
  css(tOk, { opacity: T > 24.95 ? 1 : 0 }); css(tIn.parentNode, { opacity: T > 25.6 ? 1 : 0 });
  txt(tIn, typed('build audit package', seg(T, 25.75, 26.4)));
  // problem: title, side labels
  css($('#pb-k'), { opacity: (T > 25.5 ? 1 : 0) * (1 - seg(T, 27.2, 27.4)) }); txt($('#pb-k'), scr('The problem', seg(T, 25.5, 26.0), T, 4, 1));
  const ta = seg(T, 25.6, 26.15), tb = seg(T, 25.75, 26.4);
  html(pbT[0], esc(typed('Security teams are', ta)) + (T > 25.6 && T < 26.8 && (ta < 1 || blink(T)) ? '<i class="caret"></i>' : ''));
  html(pbT[1], esc(typed('losing time to sprawl', tb)) + (T > 25.75 && T < 26.8 && (tb < 1 || blink(T)) ? '<i class="caret"></i>' : ''));
  css($('#pb-t'), { opacity: 1 - 0.8 * seg(T, 26.9, 27.15) - 0.2 * seg(T, 27.2, 27.4) });
  SD.forEach((s, i) => { const p = seg(T, 25.6 + i * 0.05, 26.2 + i * 0.05); s.d.firstChild.textContent = scr(s.t, p, T, i, 1); s.d.lastChild.textContent = p > 0.4 ? scr(s.s, seg(p, 0.4, 1), T, i + 9, 1) : ''; css(s.d, { opacity: (p > 0 ? 1 : 0) * (1 - prob) }); css(s.c, { opacity: seg(T, 25.95, 26.25) * (1 - prob), transform: `scaleX(${eo(seg(T, 25.95, 26.3))})`, transformOrigin: s.x < 700 ? 'right' : 'left' }); });
  // everything becomes ice-blue blocks that rearrange into the flow
  const ap = seg(T, 27.05, 27.35), mv = eio(seg(T, 27.3, 27.58)), fo = seg(T, 27.76, 27.95);
  BL.forEach((e, i) => { const s = SRC[i], t = FB[i % 3]; const x = lerp(s[0], t[0], mv), y = lerp(s[1], t[1], mv), w = lerp(s[2] * eo(ap), t[2], mv), h = lerp(s[3], t[3], mv);
    const a = seg(ap, (i % 9) / 11, (i % 9) / 11 + 0.25); css(e, { left: x.toFixed(1) + 'px', top: y.toFixed(1) + 'px', width: (w * (mv > 0 ? 1 : eo(a) / Math.max(eo(ap), 1e-3))).toFixed(1) + 'px', height: h.toFixed(1) + 'px', opacity: (a > 0 ? 1 : 0) * (1 - (i % 3 === 1 ? seg(T, 27.58, 27.8) : fo)) * (T < 29 ? 1 : 0), background: '#bcd3f5' }); });
  const fl = seg(T, 27.65, 27.85) * (1 - seg(T, 29.75, 29.95)), fsc = PG(T);
  css($('#flow'), { opacity: fl, transform: `translateY(${fsc.toFixed(1)}px)` });
  css($('#fl2'), { transform: `scaleX(${eo(seg(T, 28.3, 28.75))})` });
  // the light rises; one statement
  css(orb, { top: (T < 28 ? kf(T, [[18.5, 720], [19.5, 636], [20.4, 450]]) : 700 + PG(T)).toFixed(1) + 'px', opacity: seg(T, 18.5, 18.9) * (1 - seg(T, 26.9, 27.2) + seg(T, 28.3, 28.8)) * (T < 31.15 ? 1 : 0) });
  css(pbSay, { top: (930 + PG(T)).toFixed(1) + 'px', opacity: seg(T, 29.78, 30.0) });
}

// ---------- L5 globe ----------
const sph = $('#sphere'), gbs = [$('#gb1'), $('#gb2'), $('#gb3')], gx = $('#gx'), gHow = $('#g-how');
const lats = [-54, -36, -18, 0, 18, 36, 54], lons = [0, 45, 90, 135];
const sOut = sv('circle', {}, sph), sLat = lats.map(() => sv('ellipse', {}, sph)), sLon = lons.map(() => sv('ellipse', { 'stroke-dasharray': '16 12' }, sph));
const orb2 = orb.cloneNode(); orb2.id = 'orb2'; byId.L5.insertBefore(orb2, $('#g-line'));
function drawL5(T) {
  css(byId.L5, { background: T < 31.95 ? 'transparent' : '#000' });
  const up = kf(T, [[34.15, 0], [34.95, -620], [35.75, -706], [36.45, -760]]);
  const R = kf(T, [[31.3, 800], [33.3, 665]]), top0 = kf(T, [[31.3, 600], [31.6, 520], [31.9, 466], [32.3, 442], [32.5, 306], [32.7, 64], [33.3, -215]]), cy0 = top0 + R, cy = cy0 + up;
  sOut.setAttribute('cx', 720); sOut.setAttribute('cy', cy); sOut.setAttribute('r', R); css(sOut, { stroke: T < 33.2 ? '#3d78e0' : '#3a3c44' });
  lats.forEach((l, i) => { const a = l * Math.PI / 180; css(sLat[i], {}); sLat[i].setAttribute('cx', 720); sLat[i].setAttribute('cy', cy + R * Math.sin(a)); sLat[i].setAttribute('rx', R * Math.cos(a)); sLat[i].setAttribute('ry', R * Math.cos(a) * 0.085); });
  const rot = T * 9;
  lons.forEach((l, i) => { const a = (l + rot) % 180 * Math.PI / 180; sLon[i].setAttribute('cx', 720); sLon[i].setAttribute('cy', cy); sLon[i].setAttribute('rx', Math.abs(R * Math.cos(a))); sLon[i].setAttribute('ry', R); });
  const mr = kf(T, [[31.6, 250], [31.9, 340], [32.4, 360], [32.7, 480], [33.0, 800], [33.3, 1200], [33.5, 1800]]), mk = `radial-gradient(circle ${mr.toFixed(0)}px at 720px ${(top0 + up).toFixed(0)}px, #000 55%, transparent 100%)`;
  css(sph, { opacity: seg(T, 31.3, 31.7), maskImage: T < 33.6 ? mk : 'none', webkitMaskImage: T < 33.6 ? mk : 'none' }); const gl = seg(T, 32.85, 33.7); [...sLat, ...sLon].forEach((e, i) => css(e, { opacity: seg(gl, (i % 7) / 10, (i % 7) / 10 + 0.4) }));
  css(orb2, { top: Math.min(kf(T, [[31.15, 262], [31.8, 445]]), cy + R) + 'px', opacity: T > 31.15 ? 1 : 0 });
  css($('#g-line'), { opacity: seg(T, 31.6, 32.2) * 0.8 });
  const tops = [159, 371, 620]; gbs.forEach((b, i) => { const p = eo(seg(T, 32.3 + i * 0.16, 32.9 + i * 0.16)); css(b, { top: tops[i] + up + (cy0 - 450) * 0.85 + 'px', opacity: p }); });
  css(gx, { top: 300 + up + (cy0 - 450) * 0.85 + 'px', opacity: seg(T, 32.9, 33.2) });
  css(gHow, { top: kf(T, [[34.4, 1000], [34.9, 761], [35.7, 663], [36.0, 620]]) + 'px', opacity: 1 });
}

// ---------- L6 how it works ----------
const stW = $('#st-white'), stL = $('#st-lav'), stN = [...$('#st-nav').children], sbP = [...$('#sb').children], stT = [...$('#st-t').children], stD = $('#st-d'), stS = $('#st-s');
const C = (x, y) => [[x, y], [x, y], [x, y], [x, y]];
const SQ = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const STEPS = [
  { t: ['Find Every', 'Identity'], d: 'adapID AI connects to AD, Okta, AWS and Azure and lists every human, service account, key and AI agent in one inventory.',
    s: [['Sources', 'AD · Okta · AWS · Azure'], ['Identities', 'Human · machine · AI'], ['Inventory', 'One graph']],
    p: [[[554, 332], [812, 332], [888, 445], [554, 445]], [[554, 466], [888, 500], [888, 572], [554, 572]], C(493, 582), C(856, 322)] },
  { t: ['Check Every', 'Action'], d: 'Zenstra AI checks every agent action against its task before it runs. adapID AI decides fraud risk at every login and payment.',
    s: [['Risk decision', '< 80 ms'], ['Agent actions', 'Checked first'], ['Every agent', 'Owned and scoped']],
    p: [SQ(543, 349, 905, 555), SQ(905, 294, 1002, 349), SQ(444, 555, 543, 610), C(855, 576)] },
  { t: ['Prove It To', 'Auditors'], d: 'ICMS masks personal data, maps access to DPDPA duties and builds the evidence your auditors ask for.',
    s: [['Audit package', '< 5 min'], ['Personal data', 'Masked'], ['Status', 'Ready']],
    p: [SQ(526, 248, 644, 364), SQ(796, 248, 914, 364), SQ(526, 517, 644, 635), SQ(796, 517, 914, 635)] },
];
const TY = [37.25, 39.2, 41.3], MO = [[38.2, 39.9], [40.6, 41.8]], MD = [0.35, 0.88], MP = [0, 1]; // reference: collapse in place, swap layout at the smallest point, grow back
function drawL6(T) {
  css(stW, { top: kf(T, [[35.55, 900], [35.8, 785], [36.5, 223], [37.0, 90], [37.4, -420], [37.75, -700]]) + 'px', paddingTop: '237px', visibility: T < 37.8 ? 'inherit' : 'hidden' });
  css(stL, { top: kf(T, [[36.5, 913], [37.0, 770], [37.4, 250], [37.75, 0]]) + 'px' });
  const k = T < MO[0][1] ? 0 : T < MO[1][1] ? 1 : 2;
  stN.forEach((n, i) => n.classList.toggle('on', i === (T < (MO[0][0] + MO[0][1]) / 2 ? 0 : T < (MO[1][0] + MO[1][1]) / 2 ? 1 : 2)));
  // blocks morph, dipping smaller mid-way
  let A = STEPS[0].p, B = A, m = 0;
  let d = 1; if (T >= MO[0][0] && T < MO[0][1]) { A = STEPS[0].p; B = STEPS[1].p; m = seg(T, ...MO[0]); d = MD[0]; }
  else if (T >= MO[0][1] && T < MO[1][0]) A = B = STEPS[1].p;
  else if (T >= MO[1][0] && T < MO[1][1]) { A = STEPS[1].p; B = STEPS[2].p; m = seg(T, ...MO[1]); d = MD[1]; }
  else if (T >= MO[1][1]) A = B = STEPS[2].p;
  const M2 = T >= MO[1][0] && T < MO[1][1]; // second change: shrink+merge, grow merged, split (measured 40.6/41.0/41.4/41.8)
  const em = M2 ? eio(seg(T, 41.0, 41.2)) : eio(seg(m, 0.42, 0.58)), dip = M2 ? kf(T, [[40.6, 1], [41.0, 0.35], [41.4, 1.4], [41.8, 1]]) : m < 0.5 ? lerp(1, d, eio(m / 0.5)) : lerp(d, 1, eio((m - 0.5) / 0.5)), born = eo(seg(T, 37.2, 38.0));
  const PT6 = sbP.map((pg, i) => A[i].map((a, j) => [lerp(a[0], B[i][j][0], em), lerp(a[1], B[i][j][1], em)])), CC = PT6.map((pts) => [pts.reduce((s, p) => s + p[0], 0) / 4, pts.reduce((s, p) => s + p[1], 0) / 4]), GX = CC.reduce((s, c) => s + c[0], 0) / CC.length, GY = CC.reduce((s, c) => s + c[1], 0) / CC.length, pull = M2 ? kf(T, [[40.6, 0], [40.95, 1], [41.4, 1], [41.8, 0]]) : 0; // collapsing blocks also draw together (reference merges them)
  sbP.forEach((pg, i) => { const pts = PT6[i], cx = lerp(CC[i][0], GX, pull), cy = lerp(CC[i][1], GY, pull), ox = CC[i][0], oy = CC[i][1]; const sc = dip * born; pg.setAttribute('points', P(pts.map(([x, y]) => [cx + (x - ox) * sc, cy + (y - oy) * sc]))); });
  // title typed per step, erased while the blocks move
  const cx0 = (q) => q[0] + 0.47 * (q[1] - q[0]); // reference keeps the old title while its blocks shrink, clears it late in the morph
  const vis = T < cx0(MO[0]) ? 0 : T >= TY[1] && T < cx0(MO[1]) ? 1 : T >= TY[2] ? 2 : -1;
  if (vis < 0) { html(stT[0], ''); html(stT[1], ''); }
  else { const s = STEPS[vis], a = seg(T, TY[vis], TY[vis] + 0.8), b = seg(T, TY[vis] + 0.1, TY[vis] + 0.9), cur = T < TY[vis] + 1.25;
    html(stT[0], esc(typed(s.t[0], a)) + (cur && a < 1 ? '<i class="caret"></i>' : ''));
    html(stT[1], esc(typed(s.t[1], b)) + (cur && a >= 1 && (b < 1 || blink(T)) ? '<i class="caret"></i>' : '')); }
  const si = Math.max(0, vis < 0 ? (T < MO[1][0] ? 0 : 1) : vis), so = vis < 0 ? 0 : seg(T, TY[vis] - 0.1, TY[vis] + 0.25);
  html(stD, esc(STEPS[si].d)); css(stD, { opacity: vis < 0 ? 0 : so * (m < 0.5 ? 1 - seg(m, 0.3, 0.47) : 1) });
  html(stS, STEPS[si].s.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')); css(stS, { opacity: vis < 0 ? 0 : so * (m < 0.5 ? 1 - seg(m, 0.3, 0.47) : 1) });
}

// ---------- L7 typed promise ----------
const inp = $('#inp'), iA = $('#i-a'), iB = $('#i-b'), iC = $('#i-c'), fill = $('#fillbar');
const PXA = [[3, 0], [4, 1], [5, 2], [0, 3], [1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [5, 4], [4, 5], [3, 6]]; // shaft + chevron, as drawn in the reference
const pxa = document.createElement('div'); css(pxa, { position: 'absolute', left: 0, top: 0 }); byId.L7.appendChild(pxa);
const pxC = PXA.map(() => { const e = document.createElement('i'); css(e, { position: 'absolute', background: '#fff' }); pxa.appendChild(e); return e; });
const bigC = document.createElement('i'); css(bigC, { position: 'absolute', background: '#4694f7', width: '4px' }); byId.L7.appendChild(bigC);
const S7a = 'Identity security, ', S7b = 'clearly ', S7c = 'delivered';
const bigT = document.createElement('span'); bigT.id = 'bigT'; byId.L7.appendChild(bigT);
function drawL7(T) {
  // the first letters are typed big beside the big arrow, then the line shrinks into the input
  const mv = eio(seg(T, 43.3, 43.45)), rs = 1;
  const nb = Math.round(kf(T, [[43.0, 0], [43.3, 4]], (p) => p)); txt(bigT, (S7a + S7b + S7c).slice(0, nb));
  const bw = nb ? bigT.offsetWidth : 0, u = lerp(21, 6, mv), cx = lerp(676 - bw / 2, 302, mv), cy = 452;
  css(bigT, { left: (cx + 3.6 * u + 22).toFixed(1) + 'px', top: '452px', opacity: T > 43.0 && mv < 0.25 ? 1 : 0, transform: `translateY(-50%) scale(${lerp(1, 0.3, mv).toFixed(3)})`, transformOrigin: '0 50%' });
  pxC.forEach((e, i) => css(e, { left: (cx + (PXA[i][0] - 3) * u).toFixed(1) + 'px', top: (cy + (PXA[i][1] - 3.5) * u).toFixed(1) + 'px', width: (u * 0.86).toFixed(1) + 'px', height: (u * 0.86).toFixed(1) + 'px', opacity: rs }));
  css(bigC, { left: (cx + 3.6 * u + 10).toFixed(1) + 'px', top: (452 - 75 * (1 - mv)).toFixed(1) + 'px', height: (150 * (1 - mv)).toFixed(1) + 'px', width: '7px', opacity: T < 43.0 ? 1 : 0 });
  const bo = seg(T, 43.38, 43.5);
  css(inp, { borderColor: `rgba(255,255,255,${(0.2 * bo).toFixed(3)})` }); css($('#i-ar'), { borderRightColor: `rgba(255,255,255,${(0.2 * bo).toFixed(3)})` });
  const all = S7a + S7b + S7c, n = Math.round(kf(T, [[43.0, 0], [43.4, 4], [43.7, 6], [44.0, 10], [44.6, 11], [45.0, all.length]], (p) => p));
  const a = all.slice(0, n), sel = Math.round(seg(T, 45.05, 45.3) * S7c.length);
  const tb = a.slice(S7a.length);
  txt(iA, a.slice(0, S7a.length));
  const db = tb.slice(S7b.length);
  html(iB, esc(tb.slice(0, S7b.length)) + (sel > 0 ? `<mark>${esc(db.slice(0, sel))}</mark>${esc(db.slice(sel))}` : `<span style="color:#fff">${esc(db)}</span>`));
  css(iA.parentNode, { opacity: mv > 0.25 ? 1 : 0 }); css(iC, { opacity: T > 43.45 && T < 45.45 && (n < all.length || blink(T)) ? 1 : 0 });
  // the bar fills, then opens into the left half of the next scene
  const f = seg(T, 45.45, 45.7), g = eio(seg(T, 45.85, 46.3));
  css(fill, { opacity: f, left: lerp(252, 0, g) + 'px', top: lerp(402, 0, g) + 'px', width: lerp(944, 722, g) + 'px', height: lerp(100, 900, g) + 'px' });
  css(inp, { opacity: 1 - seg(T, 45.9, 46.1) }); css(pxa, { opacity: 1 - seg(T, 45.9, 46.1) });
}

// ---------- L8 word wheel ----------
const W8 = ['Humans', 'Machines', 'AI agents', 'Access', 'Secrets', 'Fraud', 'Compliance', 'Audits', 'Agents'];
const words = $('#words');
const WL = W8.map((w) => { const li = document.createElement('li'); const ar = document.createElement('i'); PXA.forEach(([x, y]) => { const b = document.createElement('b'); css(b, { left: x * 7 + 'px', top: y * 7 + 2 + 'px' }); ar.appendChild(b); }); li.appendChild(ar); li.appendChild(document.createTextNode(w)); words.appendChild(li); return { li, ar }; });
const wrT = $('#wr-t'), mapC = $('#map'), net = $('#net');
const MAP = { land: null };
const proj = (lat, lon) => [752 + (lon + 170) / 350 * 650, 270 + (80 - lat) / 140 * 360];
const MKS = [[40, -100, 'Shadow AI agent', -1], [51, 5, 'Leaked API key', -1], [22, 78, 'Dormant admin', 1], [3, 104, 'Token theft', 1], [-25, 134, 'Critical region', -1]];
let mkG, netG;
async function buildMap() {
  MAP.land = await (await fetch('/src/components/scenes/land.json')).json();
  const x = mapC.getContext('2d'); x.font = '500 9px Geist Mono, monospace'; x.textAlign = 'center';
  for (let i = 0; i < MAP.land.length; i += 2) { const lat = MAP.land[i] / 10, lon = MAP.land[i + 1] / 10; if (lat < -58) continue; const [px, py] = proj(lat, lon); const r = rnd(i); x.fillStyle = r < 0.1 ? 'rgba(170,190,230,.9)' : 'rgba(138,140,152,.78)'; x.fillText(r < 0.5 ? '1' : '0', (px - 752) * 2, (py - 270) * 2); }
  mkG = MKS.map(([lat, lon, t, s], i) => { const [px, py] = proj(lat, lon); const g = sv('g', {}, net); const lx = px + s * 22, ly = py - 30 - (i % 2) * 8, w = t.length * 7.4 + 14;
    sv('polyline', { points: `${px},${py} ${lx},${ly}`, stroke: '#6e7380', fill: 'none' }, g);
    sv('rect', { x: s > 0 ? lx : lx - w, y: ly - 10.5, width: w, height: 20, fill: '#000', stroke: '#4a4c55' }, g);
    const te = sv('text', { x: (s > 0 ? lx : lx - w) + 7, y: ly + 3.2 }, g); te.textContent = t.toUpperCase();
    sv('rect', { x: px - 9, y: py - 9, width: 18, height: 18, fill: 'rgba(27,111,217,.25)', stroke: '#4694f7' }, g);
    sv('rect', { x: px - 4, y: py - 4, width: 8, height: 8, fill: '#4694f7' }, g);
    sv('circle', { cx: px, cy: py, r: 22, fill: 'url(#ng)', opacity: .9 }, g);
    return g; });
  const df = sv('defs', {}, net); const rg = sv('radialGradient', { id: 'ng' }, df); sv('stop', { offset: 0, 'stop-color': '#2f7cf0', 'stop-opacity': .55 }, rg); sv('stop', { offset: 1, 'stop-color': '#2f7cf0', 'stop-opacity': 0 }, rg);
  // identity graph: hub plate with the D, six labelled nodes
  netG = sv('g', {}, net); const H = [1074, 483];
  netG._ring = [sv('circle', { cx: H[0], cy: H[1], r: 98, fill: 'none', stroke: '#26272e' }, netG), sv('circle', { cx: H[0], cy: H[1], r: 66, fill: 'none', stroke: '#1d1e24' }, netG)];
  const N = [['Risk score', 909, 345, 1004, 418], ['Owner', 1242, 322, 1148, 410], ['Permissions', 850, 483, 966, 483], ['Last used', 1307, 483, 1182, 483], ['Policy check', 909, 646, 1004, 552], ['Next action', 1248, 620, 1148, 556]];
  netG._n = N.map(([t, lx, ly, nx, ny]) => { const g = sv('g', {}, netG);
    const ln = sv('line', { x1: H[0], y1: H[1], x2: nx, y2: ny, stroke: '#3a4a70', pathLength: 1, 'stroke-dasharray': 1 }, g);
    const dot = sv('circle', { r: 3, fill: '#4694f7' }, g);
    const pl = sv('polygon', { points: P([[0, -7], [12, 0], [0, 7], [-12, 0]].map(([a, b]) => [nx + a, ny + b])), fill: '#14161d', stroke: '#565b6a' }, g);
    sv('polyline', { points: `${nx},${ny} ${lx < 1074 ? lx + 40 : lx - 40},${ly}`, stroke: '#3c3e46', fill: 'none' }, g);
    const w = t.length * 6.1 + 14; const bx = lx - w / 2;
    sv('rect', { x: bx, y: ly - 9, width: w, height: 17, fill: '#000', stroke: '#4a4c55' }, g);
    const te = sv('text', { x: bx + 7, y: ly + 3.2 }, g);
    return { g, ln, dot, te, t: t.toUpperCase(), nx, ny }; });
  const hub = sv('g', {}, netG);
  for (let k = 2; k >= 0; k--) { const y = H[1] + 14 - k * 9, w = 40 - k * 8;
    sv('polygon', { points: P([[H[0], y - w / 2], [H[0] + w, y], [H[0], y + w / 2], [H[0] - w, y]]), fill: k === 0 ? '#1b6fd9' : '#11131a', stroke: k === 0 ? '#8fb6ff' : '#3d4150' }, hub); }
  sv('image', { href: '/public/brand/mark.webp', x: H[0] - 9, y: H[1] - 6, width: 18, height: 19, style: 'filter:brightness(0) invert(1)' }, hub);
  netG._hub = hub;
}
function drawL8(T) {
  const st = (T - 45.8) / 0.82, k = Math.floor(st), a = T >= 46.0 ? 3 - eio(seg(T, 47.3, 47.6)) : 1 + cl(k, 0, 4) + (st >= 0 && k < 5 ? eio(cl((st - k) / 0.5)) : 0); // reference: holds one word, steps back up one at 47.3-47.6, then holds
  WL.forEach(({ li, ar }, i) => { const d = i - a, on = cl(1 - Math.abs(d) * 2); css(li, { top: (410 + d * 127).toFixed(1) + 'px', opacity: (cl(1 - Math.abs(d) * 0.28, 0.12) * (Math.abs(d) < 0.5 ? 1 : 0.62)).toFixed(3) }); css(ar, { width: (76 * on).toFixed(1) + 'px', opacity: on }); });
  css(words, { transform: `translateY(${(1 - eo(seg(T, 46.2, 46.6))) * 160}px)` });
  css($('#wr'), { opacity: seg(T, 46.1, 46.3) });
  const sw = T < 47.5 ? scr('Identities across every region', seg(T, 45.95, 46.25), T, 4) : scr('Identity signals connected', seg(T, 47.55, 48), T, 5);
  const last = T < 47.5 ? 'region' : 'connected';
  html(wrT, sw.endsWith(last) ? esc(sw.slice(0, -last.length)) + `<b>${last}</b>` : esc(sw));
  const mo = seg(T, 46.1, 46.2) * (1 - seg(T, 47.35, 47.6));
  css(mapC, { opacity: mo, clipPath: `inset(0 ${(1 - eio(seg(T, 46.1, 46.3))) * 100}% 0 0)` });
  if (mkG) mkG.forEach((g, i) => { const p = eo(seg(T, 46.2 + i * 0.08, 46.45 + i * 0.08)); g.setAttribute('opacity', p * (1 - seg(T, 47.35, 47.6))); });
  if (netG) { const o = seg(T, 47.65, 47.9); netG.setAttribute('opacity', o);
    netG._ring.forEach((r, i) => r.setAttribute("r", Math.max(0, (i ? 66 : 98) * eo(seg(T, 47.65, 48.2)) + 2 * Math.sin(T * 2 + i))));
    netG._hub.setAttribute('transform', `translate(0 ${(Math.sin(T * 2.2) * 3).toFixed(2)})`);
    netG._n.forEach((n, i) => { const p = seg(T, 47.8 + i * 0.07, 48.3 + i * 0.07); n.ln.setAttribute('stroke-dashoffset', 1 - eo(p)); const q = ((T * 0.6 + i * 0.17) % 1); n.dot.setAttribute('cx', lerp(1074, n.nx, q)); n.dot.setAttribute('cy', lerp(483, n.ny, q)); n.dot.setAttribute('opacity', p >= 1 ? 1 : 0); n.te.textContent = scr(n.t, seg(T, 48.05 + i * 0.07, 48.45 + i * 0.07), T, i); n.g.setAttribute('opacity', p > 0 ? 1 : 0); }); }
}

// ---------- L9 field ----------
const icons = $('#icons'), fd = $('#fd'), fname = $('#fname');
const GLY = {
  person: (g, c) => { sv('circle', { cx: 0, cy: -3.2, r: 3, fill: 'none', stroke: c, 'stroke-width': 1.5 }, g); sv('path', { d: 'M-5.5 6.5c.6-3.6 2.6-5 5.5-5s4.9 1.4 5.5 5', fill: 'none', stroke: c, 'stroke-width': 1.5 }, g); },
  key: (g, c) => { sv('circle', { cx: -3, cy: 0, r: 3.4, fill: 'none', stroke: c, 'stroke-width': 1.5 }, g); sv('path', { d: 'M.4 0H7M5 0v3', fill: 'none', stroke: c, 'stroke-width': 1.5 }, g); },
  agent: (g, c) => { sv('rect', { x: -6, y: -4.5, width: 12, height: 10, rx: 2.5, fill: 'none', stroke: c, 'stroke-width': 1.5 }, g); sv('path', { d: 'M-2.4 .5v.1M2.4 .5v.1M0-4.5v-2.5', stroke: c, 'stroke-width': 1.8, 'stroke-linecap': 'round' }, g); },
  warn: (g, c) => { sv('path', { d: 'M0-6.5 7 6H-7Z', fill: 'none', stroke: c, 'stroke-width': 1.4, 'stroke-linejoin': 'round' }, g); sv('path', { d: 'M0-2v3.4M0 3.4v.2', stroke: c, 'stroke-width': 1.5, 'stroke-linecap': 'round' }, g); },
  ok: (g, c) => { sv('circle', { r: 7, fill: 'none', stroke: c, 'stroke-width': 1.5 }, g); sv('path', { d: 'M-3 .2 -.8 2.4 3.2-2', fill: 'none', stroke: c, 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g); },
  dot: (g, c) => sv('circle', { r: 2.1, fill: c }, g),
};
const CELLS = [];
for (let r = 0; r < 6; r++) for (let c = 0; c < 16; c++) {
  const v = rnd(r * 40 + c + 3000), x = 259 + c * 59.4 + (r % 2) * 8, y = 265 + r * 76.2;
  const kind = v < 0.3 ? 'dot' : v < 0.45 ? 'dotd' : v < 0.58 ? 'person' : v < 0.67 ? 'key' : v < 0.8 ? 'agent' : 'warn';
  const col = kind === 'dot' ? '#c9c9cf' : kind === 'dotd' ? '#3a3a40' : kind === 'warn' ? (rnd(v * 1e6) < 0.5 ? '#ef8a2c' : '#1b6fd9') : rnd(v * 1e6) < 0.4 ? '#1b6fd9' : rnd(v * 3e6) < 0.5 ? '#ef8a2c' : '#a6a6ad';
  const g = sv('g', {}, icons), a = sv('g', {}, g), b = sv('g', {}, g);
  GLY[kind === 'dotd' ? 'dot' : kind](a, col); if (kind !== 'dot' && kind !== 'dotd') GLY.ok(b, '#1b6fd9');
  CELLS.push({ g, a, b, x, y, dot: kind.startsWith('dot'), on: 49.75 + rnd(r * 40 + c + 3500) * 0.7, turn: 50.7 + rnd(r * 40 + c + 4000) * 1.0, go: 52.22 + 0.35 * Math.max(0, 1 - (Math.abs(x - 720) / 460 + Math.abs(y - 455) / 200) / 1.3) });
}
function drawL9(T) {
  css(byId.L9.querySelector('.corners'), { opacity: seg(T, 52.5, 52.7) });
  CELLS.forEach((c) => { const p = eo(seg(T, c.on, c.on + 0.25)), q = seg(T, c.turn, c.turn + 0.2), m = 0, out = seg(T, c.go, c.go + 0.1);
    const x = lerp(c.x, 720, m), y = lerp(c.y, 400, m), s = p * (c.dot ? 1 : 1.55);
    c.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(3)})`); c.g.setAttribute('opacity', 1 - out);
    if (!c.dot) { c.a.setAttribute('transform', `scale(${1 - q})`); c.b.setAttribute('transform', `scale(${q})`); } });
  const f = eo(seg(T, 52.5, 52.8)); css(fd, { opacity: f, transform: `scale(${lerp(0.5, 1, f)})` });
  txt(fname, scr('Deep Algorithms', seg(T, 52.95, 53.6), T, 11, 2)); // reference scrambles the name in, no caret
}

// ---------- L10 call to action ----------
const cta = $('#cta'), mx10 = $('#mx10');
function drawL10(T) { const p = eo(seg(T, 53.7, 53.85)); css(cta, { opacity: p, transform: `scale(${lerp(0.9, 1, p)})` }); matrix(mx10, T, 10); css(mx10, { opacity: seg(T, 53.7, 53.9) }); css(byId.L10.querySelector('.corners'), { opacity: seg(T, 53.7, 53.75) }); }

// ---------- L11 footer: a wordmark of points that scatter from the pointer ----------
const dots = $('#dots'), dx = dots.getContext('2d'); let PT = [], simT = -1;
function buildDots() {
  const o = document.createElement('canvas'); o.width = 1440; o.height = 900; const x = o.getContext('2d');
  x.font = '400 150px "DM Sans"'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText('Deep Algorithms', 720, 440);
  const d = x.getImageData(0, 0, 1440, 900).data; PT = [];
  for (let y = 0; y < 900; y += 6) for (let X = (y / 6) % 2 ? 3 : 0; X < 1440; X += 6) if (d[(y * 1440 + X) * 4 + 3] > 128) { const i = PT.length; PT.push({ tx: X, ty: y, sx: X + (rnd(i + 7000) - 0.5) * 140, sy: y + 60 + rnd(i + 8000) * 160, dl: rnd(i + 9000) * 0.5, x: 0, y: 0, vx: 0, vy: 0 }); }
}
const curAt = (T) => [kf(T, CUR.map((k) => [k[0], k[1]])), kf(T, CUR.map((k) => [k[0], k[2]]))];
let mouse = [-999, -999];
function stepDots(T) {
  const F0 = 55.3;
  if (T < F0) { PT.forEach((p) => { p.x = p.tx; p.y = p.ty; p.vx = p.vy = 0; }); simT = -1; return; }
  if (simT < 0 || T < simT || T - simT > 4.5) { PT.forEach((p) => { p.x = p.tx; p.y = p.ty; p.vx = p.vy = 0; }); simT = F0; }
  const dt = 1 / 60;
  while (simT + dt <= T + 1e-9) { simT += dt; const [mx, my] = REC ? curAt(simT) : mouse;
    for (const p of PT) { let ax = (p.tx - p.x) * 14, ay = (p.ty - p.y) * 14; const ddx = p.x - mx, ddy = p.y - my, d2 = ddx * ddx + ddy * ddy; if (d2 < 22500) { const d = Math.sqrt(d2) + 1, f = (150 - d) * 60 / d; ax += ddx * f; ay += ddy * f + 160; } p.vx = (p.vx + ax * dt) * 0.9; p.vy = (p.vy + ay * dt) * 0.9; p.x += p.vx * dt; p.y += p.vy * dt; } }
}
function drawL11(T) {
  stepDots(T); dx.clearRect(0, 0, 1440, 900); dx.fillStyle = `rgba(70,148,247,${(0.95 * seg(T, 54.45, 55.05)).toFixed(3)})`; // formed wordmark fades up as it scrolls in
  for (const p of PT) { dx.beginPath(); dx.arc(p.x, p.y, 1.55, 0, 6.283); dx.fill(); }
  const o = seg(T, 54.3, 54.6); css(byId.L11.querySelector('nav'), { opacity: o }); css(byId.L11.querySelector('.ft'), { opacity: o });
}

// ---------- chrome: rail, cursor ----------
const rail = $('#rail'), railOrb = $('#rail-orb'), cur = $('#cursor');
const CUR = [[0, 1500, 600], [4.9, 1500, 600], [5.6, 1250, 560], [6.6, 1100, 54], [7.2, 1098, 50], [7.7, 1290, 260], [8.3, 1404, 36], [8.5, 1404, 36], [9.3, 1320, 72], [46.3, 1320, 72], [47.2, 400, 330], [49.6, 380, 318], [50.3, 1320, 72], [54.6, 1340, 60], [55.0, 1470, 380], [55.4, 1440, 510], [55.8, 1255, 478], [56.2, 963, 444], [56.6, 731, 513], [57.2, 536, 792], [60, 536, 792]];
const CLICKS = [7.15, 8.45];
function drawChrome(T) {
  const rv = T > 10.6 && T < 18.6; show(rail, rv); css(rail, { left: '1368px' });
  if (rv) { const y = lerp(335, 700, seg(T, 10.6, 18.95)); css(railOrb, { top: y + 'px' }); rail.style.setProperty('--y0', y - 150 + 'px'); css(rail, { opacity: seg(T, 10.6, 11.0) * (1 - seg(T, 18.3, 18.6)) }); }
  if (REC) { const [x, y] = curAt(T); const c = CLICKS.reduce((m, t) => Math.max(m, 1 - Math.abs(T - t) / 0.09), 0); css(cur, { transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${(1 - 0.18 * cl(c)).toFixed(3)})`, visibility: T > 5.2 ? 'visible' : 'hidden' }); }
}

// ---------- scene table ----------
const SC = [
  ['L0', 0, 5.3, drawL0], ['L1', 3.95, 10.05, drawL1], ['L1b', 8.55, 10.5, drawL1b], ['L2', 10.3, 11.95, drawL2], ['L3', 11.7, 18.98, drawL3],
  ['L4', 18.2, 31.95, drawL4], ['L5', 31.15, 36.75, drawL5], ['L6', 35.55, 43.0, drawL6], ['L7', 42.0, 46.15, drawL7], ['L8', 46.1, 49.9, drawL8],
  ['L9', 49.1, 53.75, drawL9], ['L10', 53.4, 55.05, drawL10], ['L11', 54.1, DUR + 1, drawL11],
];
function render(T) {
  for (const [id, a, b, f] of SC) { const el = byId[id], on = T >= a && T < b; show(el, on); if (on) f(T); }
  // slides: a scene leaves upward over the next one
  css(byId.L8, { zIndex: 3 });
  css(byId.L9, { transform: `translateY(${(T < 51 ? (T < 49.15 ? 900 : kf(T, [[49.15, 900], [49.5, 460], [50.0, 60], [50.25, 0]])) : -900 * (T > 53.7 ? 1 : 0)).toFixed(1)}px)`, zIndex: 4 });
  { const p = kf(T, [[54.15, 0], [54.6, 0.42], [55.0, 0.88], [55.4, 1]]); css(byId.L10, { transform: `translateY(${(-900 * p).toFixed(1)}px)`, zIndex: 2 }); css(byId.L11, { transform: `translateY(${(900 * (1 - p)).toFixed(1)}px)`, zIndex: 6 }); }
  css(byId.L7, { transform: `translateY(${(900 * (1 - eio(seg(T, 42.05, 43.0)))).toFixed(1)}px)`, zIndex: T > 42 ? 7 : 'auto' });
  drawChrome(T);
}

// ---------- drivers ----------
const stage = $('#stage');
const fit = () => { const s = Math.min(innerWidth / 1440, innerHeight / 900); css(stage, { transform: `scale(${s})` }); };
addEventListener('resize', fit); fit();
const ready = Promise.all([document.fonts.ready, buildMap(), ...[...document.images].map((i) => i.decode().catch(() => {}))]).then(() => { document.fonts.load('400 168px "DM Sans"').then(buildDots); });
window.DUR = DUR;
if (REC) {
  window.ready = false; ready.then(() => document.fonts.load('400 168px "DM Sans"')).then(() => { buildDots(); window.ready = true; });
  window.seek = (t) => render(t);
} else {
  document.body.classList.add('live');
  $('#spacer').style.height = (DUR - 8.6) * PX + innerHeight + 'px';
  const lenis = new Lenis({ lerp: 0.09 });
  const t0 = performance.now(); let last = t0;
  document.documentElement.style.overflow = 'hidden';
  addEventListener('mousemove', (e) => { const r = stage.getBoundingClientRect(), s = r.width / 1440; mouse = [(e.clientX - r.left) / s, (e.clientY - r.top) / s]; css(cur, { transform: `translate(${mouse[0]}px,${mouse[1]}px)`, visibility: 'visible' }); });
  $('#menu-btn').onclick = () => (liveMenuTo = 1); $('#menu-x').onclick = () => (liveMenuTo = 0); $('#veil').onclick = () => (liveMenuTo = 0);
  const loop = (now) => { lenis.raf(now); const dt = (now - last) / 1000; last = now; liveMenu += cl((liveMenuTo - liveMenu) * dt * 7, -1, 1);
    const clock = (now - t0) / 1000; let T;
    if (clock < OPEN) T = clock; else { document.documentElement.style.overflow = ''; const sc = scrollY / PX; T = sc < 0.25 ? OPEN + sc : 8.6 + sc; } // skips the scripted-menu window (live menu is click-driven)
    render(Math.min(T, DUR)); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}

// pixel-dissolve fill on the CTA: cells switch on in a random order on hover, off in another
{ const pf = document.createElement('span'); pf.className = 'pf'; const cta = document.getElementById('cta'); cta.prepend(pf);
  for (let i = 0; i < 72; i++) { const c = document.createElement('i'); c.style.transitionDelay = `${(rnd(i + 12000) * 0.32).toFixed(3)}s`; pf.appendChild(c); } }
