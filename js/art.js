/* =========================================================================
   NEELARYAN — top-down dish illustrations (SVG, generated)
   Every plate shares one camera (straight down), one light (top-left) and one
   tableware set (ivory stoneware, navy rim, gold line), so the table looks
   like one photographed spread.
   Art.dish(key, opts) -> SVG string     Art.prop(key) -> SVG string
   Art.keyFor(name, categoryId) -> art key for any menu item
   ========================================================================= */
(function () {
  let uid = 0;
  const R = (seed) => { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  const hash = (str) => { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return Math.abs(h) || 7; };
  const f = (n) => Math.round(n * 10) / 10;

  /* scatter n points inside a circle */
  function scatter(rand, n, cx, cy, r, minD = 0) {
    const pts = []; let guard = 0;
    while (pts.length < n && guard++ < n * 40) {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * r;
      const p = { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, a: rand() * 360, s: 0.8 + rand() * 0.4 };
      if (minD && pts.some(q => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < minD * minD)) continue;
      pts.push(p);
    }
    return pts;
  }

  function svg(inner, defs, vb = 200, cls = "") {
    return `<svg class="art ${cls}" viewBox="0 0 ${vb} ${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>${defs}</defs>${inner}</svg>`;
  }

  /* ---------- shared tableware ------------------------------------------ */
  function plateDefs(id) {
    return `
    <radialGradient id="${id}sh" cx=".5" cy=".5" r=".5"><stop offset=".62" stop-color="#0a1230" stop-opacity=".38"/><stop offset="1" stop-color="#0a1230" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}pl" cx=".38" cy=".34" r=".72"><stop offset="0" stop-color="#fffdf8"/><stop offset=".7" stop-color="#f4ede0"/><stop offset="1" stop-color="#ddd0b8"/></radialGradient>
    <radialGradient id="${id}wl" cx=".42" cy=".4" r=".6"><stop offset="0" stop-color="#fbf7ef"/><stop offset=".85" stop-color="#efe6d4"/><stop offset="1" stop-color="#e4d8c2"/></radialGradient>
    <linearGradient id="${id}gl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3d991"/><stop offset=".5" stop-color="#c9a14a"/><stop offset="1" stop-color="#8f6b26"/></linearGradient>`;
  }
  function plate(id, r = 92, well = 68) {
    const rand = R(r * 13 + well);
    const specks = scatter(rand, 26, 100, 100, r - 4).map(p => `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(0.35 + rand() * 0.55)}" fill="#7b6a55" opacity="${f(0.15 + rand() * 0.25)}"/>`).join("");
    return `
    <circle cx="106" cy="109" r="${r + 7}" fill="url(#${id}sh)"/>
    <circle cx="100" cy="100" r="${r}" fill="url(#${id}pl)"/>
    <circle cx="100" cy="100" r="${r - 1.2}" fill="none" stroke="#0e1f4d" stroke-width="2.2" opacity=".9"/>
    <circle cx="100" cy="100" r="${r - 4.4}" fill="none" stroke="url(#${id}gl)" stroke-width="1"/>
    ${well ? `<circle cx="100" cy="100" r="${well}" fill="url(#${id}wl)" stroke="#000" stroke-opacity=".05"/>` : ""}
    ${specks}`;
  }

  /* ---------- cups ------------------------------------------------------- */
  function cup(id, liquid, { r = 50, glass = false } = {}) {
    const defs = `
      <radialGradient id="${id}cu" cx=".36" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".75" stop-color="#f1ebe0"/><stop offset="1" stop-color="#d9cfbf"/></radialGradient>
      <radialGradient id="${id}gs" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#cfe0ea" stop-opacity=".35"/></radialGradient>
      <clipPath id="${id}lc"><circle cx="100" cy="100" r="${r - 5}"/></clipPath>`;
    const body = glass
      ? `<circle cx="100" cy="100" r="${r + 3}" fill="url(#${id}gs)" stroke="#fff" stroke-width="2.4"/>`
      : `<circle cx="100" cy="100" r="${r + 5}" fill="url(#${id}cu)"/>
         <circle cx="100" cy="100" r="${r + 4.2}" fill="none" stroke="#0e1f4d" stroke-width="1.6"/>`;
    const handle = glass
      ? `<path d="M${100 + r} 90 q 24 0 24 10 q 0 10 -24 10" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="5" stroke-linecap="round"/>`
      : `<rect x="${100 + r - 2}" y="91" width="30" height="18" rx="9" fill="url(#${id}cu)" stroke="#0e1f4d" stroke-width="1.4"/>
         <rect x="${100 + r + 6}" y="96" width="16" height="8" rx="4" fill="#e7dece"/>`;
    return { defs, body: `${handle}${body}<g clip-path="url(#${id}lc)">${liquid}</g>
      <circle cx="100" cy="100" r="${r - 5}" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="2"/>
      <path d="M${100 - r + 10} ${100 - r * 0.45} A ${r - 4} ${r - 4} 0 0 1 ${100 - r * 0.2} ${100 - r + 8}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2.4" stroke-linecap="round"/>` };
  }

  function crema(id, c1, c2, r = 50) {
    return { defs: `<radialGradient id="${id}cr" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${c1}"/><stop offset=".82" stop-color="${c2}"/><stop offset="1" stop-color="#4a2611"/></radialGradient>`,
      body: `<circle cx="100" cy="100" r="${r}" fill="url(#${id}cr)"/>` };
  }

  const FOAM = "#fbf3e4";
  function tulip() {
    return `<g fill="${FOAM}">
      <path d="M100 132 C 74 124 66 102 80 92 C 88 87 96 92 100 99 C 104 92 112 87 120 92 C 134 102 126 124 100 132 Z"/>
      <path d="M100 96 C 82 92 78 78 88 72 C 94 69 98 73 100 78 C 102 73 106 69 112 72 C 122 78 118 92 100 96 Z" opacity=".96"/>
      <path d="M100 74 C 90 72 88 63 94 60 C 97 58 99 61 100 63 C 101 61 103 58 106 60 C 112 63 110 72 100 74 Z" opacity=".95"/>
      </g><path d="M100 56 L100 134" stroke="${FOAM}" stroke-width="2.2" stroke-linecap="round"/>`;
  }
  function heart() {
    return `<path fill="${FOAM}" d="M100 130 C 70 116 66 90 82 82 C 92 77 98 84 100 90 C 102 84 108 77 118 82 C 134 90 130 116 100 130 Z"/>
      <path d="M100 84 L100 131" stroke="#b97a45" stroke-width="1.2" opacity=".5"/>`;
  }
  function rosetta() {
    let s = "";
    for (let k = 0; k < 9; k++) {
      const y = 64 + k * 7.2, w = 30 - k * 2.4 + (k < 2 ? -8 + k * 4 : 0);
      s += `<path d="M${100 - w} ${y + 3} Q 100 ${y - 6} ${100 + w} ${y + 3} Q 100 ${y + 1} ${100 - w} ${y + 3} Z" fill="${FOAM}"/>`;
    }
    return `<g transform="rotate(180 100 100)">${s}</g><path d="M100 58 L100 134" stroke="${FOAM}" stroke-width="2" stroke-linecap="round"/>`;
  }
  function dust(seed, n, col, r = 44, op = .55) {
    const rand = R(seed);
    return scatter(rand, n, 100, 100, r).map(p => `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(.4 + rand() * .9)}" fill="${col}" opacity="${f(op * (0.5 + rand() * .5))}"/>`).join("");
  }
  function froth(seed, r = 44, col = "#fff") {
    const rand = R(seed);
    let s = `<circle cx="100" cy="100" r="${r}" fill="none" stroke="${col}" stroke-opacity=".35" stroke-width="5"/>`;
    for (let i = 0; i < 40; i++) { const a = rand() * Math.PI * 2, d = r - 2 - rand() * 7; s += `<circle cx="${f(100 + Math.cos(a) * d)}" cy="${f(100 + Math.sin(a) * d)}" r="${f(.8 + rand() * 1.8)}" fill="none" stroke="${col}" stroke-opacity=".55" stroke-width=".7"/>`; }
    return s;
  }

  /* ---------- glasses (top-down) ----------------------------------------- */
  function iceCube(x, y, a, s = 1) {
    return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(a)}) scale(${f(s)})"><rect x="-11" y="-11" width="22" height="22" rx="5" fill="#fff" fill-opacity=".38" stroke="#fff" stroke-opacity=".85" stroke-width="1.2"/><path d="M-7 -6 L4 -7" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".9"/></g>`;
  }
  function lemonWheel(x, y, r = 16, a = 0, col = "#f2d14b", seg = "#f8e786") {
    let w = "";
    for (let i = 0; i < 8; i++) { const a0 = i * 45 + 4, a1 = i * 45 + 41; const p = (ang, d) => `${f(Math.cos(ang * Math.PI / 180) * d)} ${f(Math.sin(ang * Math.PI / 180) * d)}`; w += `<path d="M${p(a0, 2.5)} L${p(a0, r - 4)} A ${r - 4} ${r - 4} 0 0 1 ${p(a1, r - 4)} L${p(a1, 2.5)} Z" fill="${seg}"/>`; }
    return `<g transform="translate(${f(x)} ${f(y)}) rotate(${a})"><circle r="${r}" fill="${col}"/><circle r="${r - 2.2}" fill="#fffbe2"/>${w}<circle r="1.6" fill="#fffbe2"/></g>`;
  }
  function mintLeaf(x, y, a, s = 1) {
    return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(a)}) scale(${f(s)})"><path d="M0 0 C 6 -9 18 -9 24 0 C 18 9 6 9 0 0 Z" fill="#3f9a4a"/><path d="M0 0 C 6 -9 18 -9 24 0" fill="none" stroke="#2c7a36" stroke-width=".6"/><path d="M1 0 L22 0" stroke="#a9dd9a" stroke-width=".9"/><path d="M8 0 l3 -4 M13 0 l3 -4 M8 0 l3 4 M13 0 l3 4" stroke="#a9dd9a" stroke-width=".6"/></g>`;
  }
  function straw(x, y, col = "#0e1f4d") {
    return `<g transform="translate(${f(x)} ${f(y)})"><circle r="6.5" fill="${col}"/><circle r="6.5" fill="none" stroke="#c9a14a" stroke-width="1.6" stroke-dasharray="3 3"/><circle r="3.6" fill="#05091c"/></g>`;
  }
  function glass(id, c1, c2, extras, { r = 58 } = {}) {
    const defs = `<radialGradient id="${id}lq" cx=".42" cy=".38" r=".7"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient>
      <clipPath id="${id}gc"><circle cx="100" cy="100" r="${r - 5}"/></clipPath>`;
    const body = `
      <circle cx="104" cy="106" r="${r + 6}" fill="#0a1230" opacity=".18"/>
      <circle cx="100" cy="100" r="${r}" fill="#eef5f8" fill-opacity=".55" stroke="#fff" stroke-width="3"/>
      <circle cx="100" cy="100" r="${r - 5}" fill="url(#${id}lq)"/>
      <g clip-path="url(#${id}gc)">${extras}</g>
      <circle cx="100" cy="100" r="${r - 5}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.5"/>
      <path d="M${100 - r + 9} ${100 - r * 0.4} A ${r - 5} ${r - 5} 0 0 1 ${100 - r * 0.3} ${100 - r + 8}" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".85"/>`;
    return { defs, body };
  }
  function bubbles(seed, n, r = 50) {
    const rand = R(seed);
    return scatter(rand, n, 100, 100, r).map(p => `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(.6 + rand() * 1.4)}" fill="#fff" opacity="${f(.4 + rand() * .5)}"/>`).join("");
  }

  /* ---------- bowls ------------------------------------------------------ */
  function bowl(id, contents, base, { r = 74, ir = 60 } = {}) {
    const defs = `
      <radialGradient id="${id}bw" cx=".36" cy=".32" r=".78"><stop offset="0" stop-color="#fffdf8"/><stop offset=".7" stop-color="#f1e9da"/><stop offset="1" stop-color="#d3c5ad"/></radialGradient>
      <radialGradient id="${id}bs" cx=".5" cy=".5" r=".5"><stop offset=".6" stop-color="#0a1230" stop-opacity=".4"/><stop offset="1" stop-color="#0a1230" stop-opacity="0"/></radialGradient>
      <radialGradient id="${id}fd" cx=".45" cy=".42" r=".62"><stop offset="0" stop-color="${base[0]}"/><stop offset="1" stop-color="${base[1]}"/></radialGradient>
      <radialGradient id="${id}in" cx=".5" cy=".5" r=".5"><stop offset=".8" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></radialGradient>
      <clipPath id="${id}bc"><circle cx="100" cy="100" r="${ir}"/></clipPath>`;
    const body = `
      <circle cx="107" cy="110" r="${r + 9}" fill="url(#${id}bs)"/>
      <circle cx="100" cy="100" r="${r}" fill="url(#${id}bw)"/>
      <circle cx="100" cy="100" r="${r - 1.3}" fill="none" stroke="#0e1f4d" stroke-width="2.4"/>
      <circle cx="100" cy="100" r="${r - 4.6}" fill="none" stroke="#c9a14a" stroke-width="1"/>
      <circle cx="100" cy="100" r="${ir + 1}" fill="#e3d8c4"/>
      <g clip-path="url(#${id}bc)"><circle cx="100" cy="100" r="${ir}" fill="url(#${id}fd)"/>${contents}<circle cx="100" cy="100" r="${ir}" fill="url(#${id}in)"/></g>`;
    return { defs, body };
  }
  function texture(seed, n, cols, r, shape = "oat") {
    const rand = R(seed);
    return scatter(rand, n, 100, 100, r).map(p => {
      const c = cols[Math.floor(rand() * cols.length)];
      if (shape === "oat") return `<ellipse cx="${f(p.x)}" cy="${f(p.y)}" rx="${f(3 + rand() * 2.5)}" ry="${f(1.8 + rand() * 1.2)}" transform="rotate(${f(p.a)} ${f(p.x)} ${f(p.y)})" fill="${c}" opacity=".85"/>`;
      if (shape === "rice") return `<ellipse cx="${f(p.x)}" cy="${f(p.y)}" rx="3.4" ry="1.3" transform="rotate(${f(p.a)} ${f(p.x)} ${f(p.y)})" fill="${c}"/>`;
      return `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(1 + rand() * 2)}" fill="${c}"/>`;
    }).join("");
  }
  function bananaCoin(x, y, s = 1) {
    return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})"><circle r="10" fill="#f3e3a3" stroke="#e2c873" stroke-width="1.2"/><circle r="6.5" fill="#fbf0c4"/><g fill="#8a6b2e" opacity=".55"><circle cx="0" cy="-2.6" r=".9"/><circle cx="2.3" cy="1.4" r=".9"/><circle cx="-2.3" cy="1.4" r=".9"/></g></g>`;
  }
  function almond(x, y, a, s = 1) { return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(a)}) scale(${f(s)})"><path d="M-8 0 C -6 -5 6 -5 9 0 C 6 5 -6 5 -8 0 Z" fill="#b97b45"/><path d="M-6 -1 C -2 -3 3 -3 7 -1" stroke="#dca878" stroke-width="1" fill="none"/></g>`; }
  function berry(x, y, s = 1) { return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})"><circle r="4.4" fill="#2a3266"/><circle cx="-1.4" cy="-1.4" r="1.2" fill="#8d98d6" opacity=".7"/><path d="M-1 1 l1 -1 l1 1" stroke="#141a3c" stroke-width=".7" fill="none"/></g>`; }
  function pomSeed(x, y) { return `<g transform="translate(${f(x)} ${f(y)})"><ellipse rx="3" ry="3.8" fill="#b8132f"/><ellipse cx="-.9" cy="-1.2" rx="1" ry="1.3" fill="#ff8a9b" opacity=".8"/></g>`; }
  function chickpea(x, y, s = 1, col = "#c99653") { return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})"><circle r="5" fill="${col}"/><circle cx="-1.5" cy="-1.6" r="1.6" fill="#fff" opacity=".35"/><path d="M1 -4 q2 2 0 4" stroke="#00000033" fill="none"/></g>`; }
  function corianderLeaf(x, y, a, s = 1) { return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(a)}) scale(${f(s)})"><path d="M0 0 c-4 -2 -6 -7 -2 -9 c1 -3 5 -3 6 0 c4 1 4 6 0 8 z" fill="#3c8f3a"/><path d="M0 0 l2 -6" stroke="#9bd18a" stroke-width=".6"/></g>`; }
  function drizzle(path, col, w = 4) { return `<path d="${path}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/><path d="${path}" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="${w * .3}" stroke-linecap="round" transform="translate(-.8 -.8)"/>`; }
  function zig(seed, cx = 100, cy = 100, r = 40, n = 7) {
    const rand = R(seed); let d = `M${cx - r} ${cy - r * .6}`;
    for (let i = 0; i < n; i++) { const t = i / (n - 1); d += ` L${f(cx - r + (rand() * .3 + .85) * 2 * r * (i % 2 ? 1 : 0.05))} ${f(cy - r * .6 + t * r * 1.3)}`; }
    return d;
  }

  /* ---------- the dishes ------------------------------------------------- */
  const SODA = {
    "salt": ["#f5fbfb", "#d7ecec"], "masala": ["#e3c48c", "#b08445"], "jeera": ["#e8d6a4", "#bc9d5a"], "lemon": ["#fbf7c4", "#e4d872"],
    "orange": ["#ffc56b", "#f08a1c"], "mint": ["#d9f2c4", "#93cc77"], "rose": ["#ffc8d6", "#e57f9c"], "strawberry": ["#ff9aa8", "#d93b55"],
    "mango": ["#ffd46a", "#f2a21b"], "green apple": ["#d3f09a", "#8ec74b"], "blueberry": ["#9aa2ea", "#4a4fa8"], "lemon mint": ["#eaf7bf", "#b6dc7a"],
    "mojito": ["#eefbe1", "#bfe6a2"], "blue lagoon": ["#8fe0ff", "#1f86d1"]
  };
  const SHAKE = {
    "vanilla": "#f3e6c4", "chocolate milkshake": "#6b4128", "peanut butter": "#c99460", "banana smoothie": "#efe0a0", "dates": "#a8714a",
    "butterscotch": "#e0a95a", "cold coffee &": "#8a5a3a", "oreo": "#9b928b", "kesar": "#f0c867", "chocolate peanut": "#7a4a2e",
    "kitkat": "#8b5a39", "pista": "#bcd48e", "plant protein": "#e7d8ad", "whey protein": "#efe3c4"
  };

  const dishes = {
    cappuccino(id) { const c = crema(id, "#d49556", "#8f5226"); const cp = cup(id, c.body + tulip() + dust(11, 60, "#4a2611", 44, .5)); return [c.defs + cp.defs, plate(id, 92, 70) + cp.body]; },
    latte(id) { const c = crema(id, "#d9a066", "#99592b"); const cp = cup(id, c.body + rosetta()); return [c.defs + cp.defs, plate(id, 92, 70) + cp.body]; },
    mocha(id) { const c = crema(id, "#9b5f37", "#5a3019"); const cp = cup(id, c.body + heart() + dust(5, 120, "#2b140a", 44, .7)); return [c.defs + cp.defs, plate(id, 92, 70) + cp.body]; },
    coffee(id) { const c = crema(id, "#c98a4f", "#7a421d"); const cp = cup(id, c.body + heart()); return [c.defs + cp.defs, plate(id, 92, 70) + cp.body]; },
    espresso(id) {
      const c = crema(id, "#d39a5d", "#6b3818", 36); let tiger = ""; const rand = R(3);
      for (let i = 0; i < 18; i++) tiger += `<circle cx="${f(100 + (rand() - .5) * 50)}" cy="${f(100 + (rand() - .5) * 50)}" r="${f(1 + rand() * 2)}" fill="#3e1d0b" opacity=".35"/>`;
      const cp = cup(id, c.body + tiger + `<circle cx="100" cy="100" r="34" fill="none" stroke="#f0c48a" stroke-opacity=".5" stroke-width="3"/>`, { r: 38 });
      return [c.defs + cp.defs, plate(id, 78, 56) + cp.body + `<rect x="34" y="96" width="34" height="8" rx="4" fill="#c9a14a" transform="rotate(-35 51 100)"/>`];
    },
    chai(id) {
      const c = crema(id, "#d6a26c", "#a46a37"); const rand = R(9);
      let flecks = ""; for (let i = 0; i < 26; i++) { const a = rand() * 6.28, d = rand() * 40; flecks += `<ellipse cx="${f(100 + Math.cos(a) * d)}" cy="${f(100 + Math.sin(a) * d)}" rx="1.2" ry=".6" fill="#5b3a1e" opacity=".5" transform="rotate(${f(rand() * 180)} ${f(100 + Math.cos(a) * d)} ${f(100 + Math.sin(a) * d)})"/>`; }
      const cp = cup(id, c.body + froth(4, 42, "#fff3df") + flecks); return [c.defs + cp.defs, plate(id, 92, 70) + cp.body];
    },
    ragi(id) { const c = crema(id, "#a06c4c", "#5e3a26"); const cp = cup(id, c.body + froth(8, 42, "#e9c9a8") + dust(2, 40, "#2a160b", 40)); return [c.defs + cp.defs, plate(id, 92, 70) + cp.body]; },
    blacktea(id) { const c = crema(id, "#c2621f", "#7a2e0b"); const cp = cup(id, c.body + lemonWheel(112, 92, 15, 20), { glass: true }); return [c.defs + cp.defs, plate(id, 92, 70) + cp.body]; },
    greentea(id) { const c = crema(id, "#d9d27a", "#9c9a2e"); const cp = cup(id, c.body + mintLeaf(84, 98, -20, 1.2) + mintLeaf(96, 112, 30, 1), { glass: true }); return [c.defs + cp.defs, plate(id, 92, 70) + cp.body]; },
    minttea(id) { const c = crema(id, "#d39b5f", "#9c6331"); const cp = cup(id, c.body + froth(6, 42, "#fff3df") + mintLeaf(88, 92, 15, 1.1) + mintLeaf(96, 104, 150, .9)); return [c.defs + cp.defs, plate(id, 92, 70) + cp.body]; },

    soda(id, name = "") {
      const n = name.toLowerCase();
      const key = Object.keys(SODA).sort((a, b) => b.length - a.length).find(k => n.includes(k)) || "lemon";
      const [c1, c2] = SODA[key]; const rand = R(hash(name));
      let ex = bubbles(hash(name) + 1, 36, 50);
      const cubes = [[78, 82, 12], [118, 78, -18], [84, 122, 30], [124, 118, 8]];
      cubes.forEach(([x, y, a]) => ex += iceCube(x + rand() * 6, y + rand() * 6, a + rand() * 20, .95));
      if (/lemon|mojito|lagoon|salt|masala|jeera|mint/.test(n)) ex += lemonWheel(106, 98, 17, rand() * 60);
      if (/orange/.test(n)) ex += lemonWheel(106, 98, 18, 0, "#f08a1c", "#ffb54d");
      if (/mint|mojito/.test(n)) ex += mintLeaf(70, 104, -30, 1.1) + mintLeaf(90, 70, 40, 1) + mintLeaf(116, 124, 160, .9);
      if (/strawberry|rose/.test(n)) ex += `<g transform="translate(104 98)"><path d="M0 14 C -14 6 -13 -10 0 -10 C 13 -10 14 6 0 14 Z" fill="#e0263f"/><g fill="#ffe28a">${[[-5, -3], [4, -4], [0, 3], [-6, 5], [6, 4]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx=".8" ry="1.3"/>`).join("")}</g><path d="M-6 -10 l6 -5 l6 5 l-6 -2 z" fill="#3f9a4a"/></g>`;
      if (/mango/.test(n)) ex += `<g transform="translate(104 100) rotate(20)"><rect x="-9" y="-9" width="18" height="18" rx="3" fill="#ffb31a"/><rect x="-5" y="-5" width="7" height="7" rx="2" fill="#ffd46a"/></g>`;
      if (/apple/.test(n)) ex += `<g transform="translate(104 98)"><path d="M-14 0 a14 12 0 0 1 28 0 z" fill="#9bd04f"/><path d="M-12 0 a12 9 0 0 1 24 0 z" fill="#f6f6d6"/></g>`;
      if (/blueberry/.test(n)) ex += berry(98, 96, 1.3) + berry(110, 104, 1.2) + berry(102, 112, 1.25);
      ex += straw(124, 86);
      const g = glass(id, c1, c2, ex);
      return [plateDefs(id) + g.defs, plate(id, 92, 0) + g.body];
    },
    icedcoffee(id, name = "") {
      const choc = /choc|mocha/i.test(name);
      let ex = iceCube(80, 84, 10) + iceCube(120, 80, -20) + iceCube(86, 122, 25) + iceCube(122, 120, 5);
      ex += `<path d="M70 100 C 80 80 120 80 128 100 C 120 118 86 122 78 108" fill="none" stroke="#f6ead6" stroke-width="7" stroke-linecap="round" opacity=".85"/>`;
      if (choc) ex += drizzle("M72 90 L 126 96 L 74 106 L 124 114", "#3a1d0d", 3);
      ex += straw(122, 94);
      const g = glass(id, choc ? "#8a5636" : "#b07a4c", choc ? "#4a2614" : "#6d3f1d", ex);
      return [plateDefs(id) + g.defs, plate(id, 92, 0) + g.body];
    },
    shake(id, name = "") {
      const n = name.toLowerCase();
      const key = Object.keys(SHAKE).sort((a, b) => b.length - a.length).find(k => n.includes(k)) || "vanilla";
      const col = SHAKE[key];
      const defs = `<radialGradient id="${id}wc" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#ffffff"/><stop offset=".8" stop-color="#f3ece2"/><stop offset="1" stop-color="#ddd2c4"/></radialGradient>`;
      let ex = `<circle cx="100" cy="100" r="53" fill="${col}"/>` + dust(hash(name), 50, "#00000022", 52, .5);
      ex += `<circle cx="100" cy="100" r="40" fill="url(#${id}wc)"/>
        <path d="M100 66 C 124 66 134 88 128 104 C 120 126 88 128 76 110 C 66 94 76 76 96 76 C 116 76 122 96 112 106 C 102 116 86 110 88 98 C 90 88 104 88 104 96" fill="none" stroke="#d8cbb9" stroke-width="2.2" stroke-linecap="round"/>`;
      if (/oreo|cookie/.test(n)) { const rand = R(7); for (let i = 0; i < 16; i++) { const a = rand() * 6.28, d = rand() * 34; ex += `<path transform="translate(${f(100 + Math.cos(a) * d)} ${f(100 + Math.sin(a) * d)}) rotate(${f(rand() * 360)})" d="M-3 -2 L3 -3 L4 2 L-2 3 Z" fill="#1f1714"/>`; }
        ex += `<g transform="translate(116 84) rotate(25)"><circle r="12" fill="#231a16"/><circle r="9" fill="none" stroke="#3b2f2a" stroke-width="1" stroke-dasharray="2 2"/><path d="M-12 0 h24" stroke="#f4efe6" stroke-width="2.5"/></g>`; }
      if (/choc|kitkat|cold coffee/.test(n)) ex += drizzle("M76 84 L 124 90 L 78 100 L 122 108 L 82 118", "#3a1d0d", 3.2);
      if (/kitkat/.test(n)) ex += `<rect x="96" y="70" width="12" height="40" rx="2" fill="#7a4524" transform="rotate(30 102 90)"/><rect x="98" y="72" width="8" height="36" rx="1" fill="#93582f" transform="rotate(30 102 90)"/>`;
      if (/peanut|badam|pista|dates|kesar/.test(n)) { const rand = R(hash(n)); for (let i = 0; i < 7; i++) ex += almond(80 + rand() * 40, 80 + rand() * 40, rand() * 180, .7); }
      if (/pista/.test(n)) ex += dust(4, 40, "#7ea33f", 30, .9);
      if (/kesar/.test(n)) { const rand = R(5); for (let i = 0; i < 12; i++) ex += `<path d="M${f(80 + rand() * 40)} ${f(80 + rand() * 40)} l${f(rand() * 6 - 3)} ${f(rand() * 6 - 3)}" stroke="#d9480f" stroke-width="1.2" stroke-linecap="round"/>`; }
      if (/banana/.test(n)) ex += bananaCoin(112, 90, .9) + bananaCoin(92, 112, .8);
      if (/butterscotch/.test(n)) ex += drizzle("M76 88 L 124 92 L 80 104 L 120 112", "#c97a1f", 3.2) + dust(9, 30, "#e7b34a", 30, 1);
      if (/vanilla/.test(n)) ex += `<g transform="translate(116 92) rotate(-30)"><rect x="-2" y="-18" width="4" height="36" rx="2" fill="#3b2414"/></g>`;
      if (/protein/.test(n)) ex += dust(14, 40, "#c79e62", 36, .9);
      ex += straw(126, 80, "#c9a14a");
      const g = glass(id, col, col, ex);
      return [plateDefs(id) + defs + g.defs, plate(id, 92, 0) + g.body];
    },
    oats(id, name = "") {
      const n = name.toLowerCase(); const rand = R(hash(name));
      let c = texture(hash(name), 220, ["#f3e1bb", "#d8b67d", "#ead2a0", "#c9a26a"], 60, "oat");
      if (/chocolate/.test(n)) c += `<circle cx="100" cy="100" r="60" fill="#6b3c22" opacity=".35"/>`;
      if (/protein/.test(n)) c += dust(3, 50, "#b58b55", 50, .8);
      if (/banana/.test(n)) [[78, 80], [92, 74], [106, 72], [120, 78], [80, 96]].forEach(([x, y], i) => c += bananaCoin(x, y, .95));
      if (/apple/.test(n)) for (let i = 0; i < 5; i++) c += `<g transform="translate(${80 + i * 9} ${84 + (i % 2) * 6}) rotate(${-30 + i * 14})"><path d="M-10 0 a10 7 0 0 1 20 0 z" fill="#c8323a"/><path d="M-8.5 0 a8.5 5.5 0 0 1 17 0 z" fill="#f8f1d6"/></g>`;
      if (/pomegranate/.test(n)) scatter(rand, 26, 92, 90, 22).forEach(p => c += pomSeed(p.x, p.y));
      if (/cinnamon/.test(n)) c += `<g transform="translate(118 110) rotate(-35)"><rect x="-22" y="-4" width="44" height="8" rx="3" fill="#8b4a22"/><path d="M-20 -1 h40" stroke="#b06a37" stroke-width="1.4"/></g>` + dust(2, 60, "#7a3e1c", 40, .7);
      if (/peanut|chocolate/.test(n)) c += drizzle("M72 112 C 86 100 96 124 110 110 C 120 100 128 116 132 108", /chocolate/.test(n) ? "#3d1f0f" : "#b0702f", 5);
      if (/dry fruit|seeds|nut|peanut/.test(n)) for (let i = 0; i < 6; i++) c += almond(108 + rand() * 22, 112 + rand() * 18, rand() * 180, .8);
      if (/seeds|dry fruit|light/.test(n)) c += dust(6, 40, "#3a3a2a", 22, .8) + `<g>${scatter(rand, 8, 86, 120, 12).map(p => `<ellipse cx="${f(p.x)}" cy="${f(p.y)}" rx="2.2" ry="3.2" fill="#6e3b56"/>`).join("")}</g>`;
      c += berry(96, 118, 1) + berry(104, 124, .95) + berry(124, 96, 1.05);
      c += `<g transform="translate(70 120) rotate(-40)"><path d="M0 0 C 5 -7 13 -7 18 0 C 13 7 5 7 0 0 Z" fill="#4f9a3f"/></g>`;
      const b = bowl(id, c, ["#ecd6a8", "#c9a46b"]);
      return [b.defs, b.body];
    },
    chaat(id, name = "") {
      const n = name.toLowerCase(); const rand = R(hash(name));
      let c = "";
      if (/makhana/.test(n)) { c += scatter(rand, 26, 100, 100, 54, 13).map(p => `<g transform="translate(${f(p.x)} ${f(p.y)}) rotate(${f(p.a)})"><circle r="8.5" fill="#f6efe0"/><path d="M-6 -2 q3 -5 8 -2 M-4 4 q4 2 8 -2" stroke="#c4a777" stroke-width="1" fill="none"/><circle cx="2" cy="1" r="2.2" fill="#b58a52" opacity=".5"/></g>`).join("") + dust(4, 80, "#c2401d", 56, .8); }
      else if (/phata/.test(n)) { c += scatter(rand, 44, 100, 100, 56, 6).map(p => `<path transform="translate(${f(p.x)} ${f(p.y)}) rotate(${f(p.a)})" d="M-8 -1 C -4 -4 4 -4 8 -1 C 4 2 -4 2 -8 -1 Z" fill="${rand() > .5 ? "#f0a53a" : "#e78a2a"}"/>`).join("") + dust(8, 60, "#b5121b", 56, .9); }
      else if (/salad|vegetable/.test(n) && !/chana/.test(n)) { c += scatter(rand, 18, 100, 100, 54).map(p => `<g transform="translate(${f(p.x)} ${f(p.y)}) rotate(${f(p.a)})"><path d="M-12 0 C -6 -10 8 -10 14 0 C 8 8 -6 8 -12 0 Z" fill="${rand() > .5 ? "#6fb84f" : "#4c9a3a"}"/></g>`).join("");
        c += scatter(rand, 10, 100, 100, 46).map(p => `<g transform="translate(${f(p.x)} ${f(p.y)})"><circle r="6" fill="#e3342f"/><circle r="3" fill="#ff8a7a"/></g>`).join("");
        c += scatter(rand, 10, 100, 100, 46).map(p => `<g transform="translate(${f(p.x)} ${f(p.y)}) rotate(${f(p.a)})"><circle r="7" fill="#d9f0c7" stroke="#5aa44a" stroke-width="1.5"/><circle r="2" fill="#bfe0a8"/></g>`).join(""); }
      else {
        const col = /black/.test(n) ? "#5a3624" : /peanut/.test(n) ? "#c98a52" : /corn/.test(n) ? "#f5c542" : "#c99653";
        c += scatter(rand, 46, 100, 100, 56, 8).map(p => /corn/.test(n) ? `<rect x="${f(p.x - 3.5)}" y="${f(p.y - 4)}" width="7" height="8" rx="3" fill="${col}" stroke="#e0a520" stroke-width=".8"/>` : chickpea(p.x, p.y, /peanut/.test(n) ? .7 : 1, col)).join("");
        if (!/^roasted chana$/.test(n)) {
          c += scatter(rand, 16, 100, 100, 50).map(p => `<rect x="${f(p.x)}" y="${f(p.y)}" width="5" height="5" rx="1" fill="#f0e3f0" stroke="#b56fa6" stroke-width=".7" transform="rotate(${f(p.a)} ${f(p.x)} ${f(p.y)})"/>`).join("");
          c += scatter(rand, 12, 100, 100, 50).map(p => `<rect x="${f(p.x)}" y="${f(p.y)}" width="5" height="5" rx="1" fill="#e3342f" transform="rotate(${f(p.a)} ${f(p.x)} ${f(p.y)})"/>`).join("");
          c += scatter(rand, 9, 100, 100, 50).map(p => corianderLeaf(p.x, p.y, p.a, .9)).join("");
          c += lemonWheel(126, 120, 12, 30);
        } else c += dust(3, 60, "#3b2412", 56, .5);
      }
      const b = bowl(id, c, ["#e6c48f", "#b98a52"]);
      return [b.defs, b.body];
    },
    ricebowl(id, name = "") {
      const n = name.toLowerCase(); const rand = R(hash(name));
      let c = texture(hash(name), 260, ["#fbf8f1", "#f1eadb", "#fffdf7"], 60, "rice");
      if (/paneer/.test(n)) [[80, 84], [96, 78], [86, 100], [102, 94], [112, 82]].forEach(([x, y], i) => c += `<g transform="translate(${x} ${y}) rotate(${i * 17})"><rect x="-7" y="-7" width="14" height="14" rx="2" fill="#f7ecd0"/><path d="M-7 -3 l14 0 M-7 3 l14 0" stroke="#b4682c" stroke-width="2" opacity=".7"/></g>`);
      if (/chicken/.test(n)) [[80, 84], [98, 78], [88, 100], [106, 94], [114, 80], [96, 112]].forEach(([x, y], i) => c += `<g transform="translate(${x} ${y}) rotate(${i * 31})"><path d="M-8 -5 C -2 -9 8 -6 9 0 C 8 7 -3 8 -8 3 Z" fill="#a8582a"/><path d="M-5 -3 C 0 -5 4 -3 6 0" stroke="#d58a50" stroke-width="1.4" fill="none"/></g>`);
      if (/egg/.test(n)) [[86, 88, 0], [110, 86, 30]].forEach(([x, y, a]) => c += `<g transform="translate(${x} ${y}) rotate(${a})"><ellipse rx="14" ry="10" fill="#fbfaf5" stroke="#e8e0cf"/><circle r="6.5" fill="#f4a51c"/><circle cx="-1.5" cy="-1.5" r="2" fill="#ffd36b"/></g>`);
      c += scatter(rand, 8, 118, 116, 14).map(p => corianderLeaf(p.x, p.y, p.a)).join("");
      c += `<g transform="translate(80 120)">${[0, 1, 2, 3, 4].map(i => `<ellipse cx="${i * 5 - 10}" cy="${(i % 2) * 4}" rx="4" ry="2.2" fill="#f18a1f" transform="rotate(${i * 30})"/>`).join("")}</g>`;
      c += drizzle("M74 70 C 90 64 112 66 128 74", "#8a2b12", 2.5);
      const b = bowl(id, c, ["#fffaf0", "#e9e1d2"]);
      return [b.defs, b.body];
    },
    sandwich(id, name = "") {
      const n = name.toLowerCase();
      const fill = /chocolate/.test(n) ? ["#4a2614", "#6b3a1d"] : /egg/.test(n) ? ["#f6c945", "#fff6d8"] : /chicken/.test(n) ? ["#b06a36", "#5aa44a"] : /paneer/.test(n) ? ["#f7ecd0", "#5aa44a"] : ["#5aa44a", "#e3342f"];
      const defs = `<linearGradient id="${id}br" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f0c27a"/><stop offset="1" stop-color="#d79a4f"/></linearGradient>`;
      const tri = (tx, ty, a) => `<g transform="translate(${tx} ${ty}) rotate(${a})">
        <path d="M-34 26 L34 26 L0 -34 Z" fill="${fill[0]}" stroke="${fill[1]}" stroke-width="5" stroke-linejoin="round"/>
        <path d="M-33 23 L33 23 L0 -32 Z" fill="#b8742f" stroke="#b8742f" stroke-width="7" stroke-linejoin="round"/>
        <path d="M-27 19 L27 19 L0 -25 Z" fill="url(#${id}br)" stroke="url(#${id}br)" stroke-width="6" stroke-linejoin="round"/>
        <g stroke="#8a4d1f" stroke-width="3" stroke-linecap="round" opacity=".75"><path d="M-20 14 L 4 -22"/><path d="M-8 18 L 12 -12"/><path d="M6 18 L 18 0"/><path d="M-24 4 L -10 -12"/></g></g>`;
      const dip = `<g transform="translate(100 150) scale(.8)"><circle r="17" fill="#fffaf0" stroke="#0e1f4d" stroke-width="1.6"/><circle r="12.5" fill="${/chocolate/.test(n) ? "#f3e6c4" : "#5f9c3a"}"/><circle cx="-3" cy="-3" r="3" fill="#fff" opacity=".3"/></g>`;
      return [plateDefs(id) + defs, plate(id, 92, 70) + `<g transform="translate(66 96) scale(1)">${tri(0, 0, -90)}</g><g transform="translate(134 100) scale(1)">${tri(0, 0, 90)}</g>` + dip];
    },
    wrap(id, name = "") {
      const n = name.toLowerCase();
      const inner = /chicken/.test(n) ? "#a8582a" : /paneer/.test(n) ? "#f6ead0" : "#f6c945";
      const roll = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><circle r="30" fill="#e6c286" stroke="#c99752" stroke-width="2"/>
        <path d="M0 0 m-22 0 a22 22 0 1 1 22 22 a18 18 0 1 1 -18 -18 a13 13 0 1 1 12 12" fill="none" stroke="#d3a660" stroke-width="2.4"/>
        <circle r="18" fill="${inner}" opacity=".9"/><circle cx="-6" cy="-4" r="5" fill="#5aa44a"/><circle cx="7" cy="5" r="4.5" fill="#e3342f"/><circle cx="5" cy="-8" r="3.5" fill="#f0e3f0"/><circle cx="-7" cy="8" r="3.5" fill="#5aa44a"/>
        <path d="M-28 10 A30 30 0 0 0 10 28" fill="none" stroke="#8a5a2a" stroke-width="3" opacity=".5" stroke-dasharray="4 5"/></g>`;
      return [plateDefs(id), plate(id, 92, 70) + `<path d="M50 120 L150 70 L158 92 L62 140 Z" fill="#fff" opacity=".0"/>` + roll(78, 88, 1) + roll(122, 114, 1) + `<g transform="translate(140 72)"><circle r="12" fill="#fffaf0" stroke="#0e1f4d" stroke-width="1.4"/><circle r="8.5" fill="#d12c2c"/></g>`];
    },
    omelette(id, name = "") {
      const n = name.toLowerCase(); const rand = R(hash(name));
      const defs = `<radialGradient id="${id}om" cx=".45" cy=".4" r=".7"><stop offset="0" stop-color="#ffe17a"/><stop offset=".8" stop-color="#f3c143"/><stop offset="1" stop-color="#d39a26"/></radialGradient>`;
      let s = `<path d="M44 110 C 44 66 92 50 128 62 C 156 72 162 104 150 122 C 120 132 74 134 44 110 Z" fill="url(#${id}om)"/>`;
      s += scatter(rand, 14, 100, 96, 36).map(p => `<ellipse cx="${f(p.x)}" cy="${f(p.y)}" rx="${f(3 + rand() * 4)}" ry="${f(2 + rand() * 2)}" fill="#c27a1c" opacity=".35"/>`).join("");
      if (/onion|masala/.test(n)) s += scatter(rand, 14, 100, 96, 34).map(p => `<path d="M${f(p.x)} ${f(p.y)} a4 4 0 0 1 6 0" stroke="#b56fa6" stroke-width="1.6" fill="none"/>`).join("");
      if (/tomato/.test(n)) s += scatter(rand, 10, 100, 96, 34).map(p => `<rect x="${f(p.x)}" y="${f(p.y)}" width="5" height="5" rx="1" fill="#e3342f"/>`).join("");
      if (/masala|tomato|onion/.test(n)) s += scatter(rand, 10, 100, 96, 34).map(p => corianderLeaf(p.x, p.y, p.a, .8)).join("") + dust(7, 40, "#2f7a2a", 34, .8);
      s += `<g transform="translate(140 138) rotate(-20)"><rect x="-18" y="-14" width="36" height="28" rx="6" fill="#d9974a"/><rect x="-14" y="-10" width="28" height="20" rx="4" fill="#f2cf8e"/></g>`;
      return [plateDefs(id) + defs, plate(id, 92, 70) + s];
    },
    eggs(id, name = "") {
      const masala = /masala/i.test(name);
      let s = [[78, 82, -20], [120, 80, 20], [80, 122, 15], [122, 120, -15]].map(([x, y, a]) => `<g transform="translate(${x} ${y}) rotate(${a})"><ellipse rx="22" ry="16" fill="#fffdf6" stroke="#e8e1d1" stroke-width="1.4"/><circle cx="2" r="9.5" fill="#f2a516"/><circle cx="0" cy="-2" r="3" fill="#ffd36b"/></g>`).join("");
      if (masala) s += dust(12, 90, "#c1271b", 50, .9) + scatter(R(2), 8, 100, 100, 44).map(p => corianderLeaf(p.x, p.y, p.a, .7)).join("");
      else s += dust(12, 40, "#2b2b2b", 50, .7);
      return [plateDefs(id), plate(id, 92, 70) + s];
    },
    icecream(id, name = "") {
      const n = name.toLowerCase(); const rand = R(hash(name));
      const cols = /overload|chocolate scoop|chocolate hazelnut/.test(n) ? ["#6b3c22", "#4a2614", "#7a4a2e"] : /butterscotch/.test(n) ? ["#f0c27a"] : /vanilla/.test(n) ? ["#fbf3dc", "#f6e9c6"] : /oreo/.test(n) ? ["#ece6de", "#d9d2c8"] : /royal|dry fruit/.test(n) ? ["#f6dfa0", "#f0c8d0", "#d7e8b0"] : /nutty/.test(n) ? ["#e9cfa0", "#c99460"] : ["#fbf3dc"];
      const scoopN = /scoop/.test(n) ? 1 : 3;
      const pos = scoopN === 1 ? [[100, 100, 30]] : [[86, 88, 24], [116, 92, 23], [100, 118, 23]];
      let c = "";
      pos.forEach(([x, y, r], i) => {
        const col = cols[i % cols.length];
        c += `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${col}"/><circle r="${r}" fill="url(#${id}sc)"/>
          <path d="M${-r * .7} ${-r * .2} q ${r * .35} ${-r * .3} ${r * .7} 0 q ${r * .35} ${r * .3} ${r * .7} 0" stroke="#000" stroke-opacity=".08" stroke-width="2" fill="none"/>
          <path d="M${-r * .6} ${r * .35} q ${r * .3} ${-r * .25} ${r * .6} 0 q ${r * .3} ${r * .25} ${r * .6} 0" stroke="#000" stroke-opacity=".08" stroke-width="2" fill="none"/>
          <path d="M${-r * .25 - r * .3} ${-r * .55} a ${r * .5} ${r * .5} 0 0 1 ${r * .55} -${r * .18}" stroke="#fff" stroke-opacity=".55" stroke-width="2.5" stroke-linecap="round" fill="none"/></g>`;
      });
      if (/overload|chocolate|hazelnut|nutty|oreo|royal/.test(n) && scoopN > 1) c += drizzle("M66 80 C 80 96 96 74 108 92 C 120 108 132 90 136 104 M 76 120 C 90 108 104 132 124 116", /oreo|vanilla|royal/.test(n) ? "#5a3624" : "#2b140a", 4);
      if (/nutty|hazelnut|royal|overload|dry fruit/.test(n)) for (let i = 0; i < 10; i++) c += almond(78 + rand() * 44, 76 + rand() * 46, rand() * 180, .65);
      if (/oreo/.test(n)) for (let i = 0; i < 12; i++) c += `<path transform="translate(${f(76 + rand() * 48)} ${f(76 + rand() * 48)}) rotate(${f(rand() * 360)})" d="M-3 -2 L3 -3 L4 2 L-2 3 Z" fill="#1f1714"/>`;
      if (scoopN === 1) { c += dust(hash(n), 40, "#2b1a10", 26, .8) + `<g transform="translate(126 120) rotate(-40)"><rect x="-4" y="-22" width="8" height="34" rx="4" fill="#e3b26a"/><path d="M-4 -16 l8 4 M-4 -6 l8 4 M-4 4 l8 4" stroke="#b37a3a" stroke-width="1.2"/></g>` + mintLeaf(82, 76, -50, .9) + mintLeaf(86, 72, 10, .8);
        if (/butterscotch/.test(n)) c += dust(3, 30, "#c97a1f", 24, 1); if (/chocolate/.test(n)) c += drizzle("M84 92 C 94 84 104 100 116 92", "#2b140a", 3); }
      if (scoopN > 1) c += `<g transform="translate(128 74) rotate(-40)"><rect x="-4" y="-26" width="8" height="40" rx="4" fill="#e3b26a"/><path d="M-4 -20 l8 4 M-4 -10 l8 4 M-4 0 l8 4" stroke="#b37a3a" stroke-width="1.2"/></g>
        <g transform="translate(96 70)"><circle r="6" fill="#c8102e"/><circle cx="-2" cy="-2" r="1.8" fill="#ff8a9b"/><path d="M0 -6 q 4 -8 10 -10" stroke="#3f6b2a" stroke-width="1.4" fill="none"/></g>`;
      const b = bowl(id, c, ["#cfc0a6", "#a8977b"], { r: 74, ir: 62 });
      return [b.defs + `<radialGradient id="${id}sc" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>`, b.body];
    }
  };

  /* map any menu item to an art key */
  function keyFor(name, cat) {
    const n = name.toLowerCase();
    if (cat === "brews") {
      if (/cappuccino/.test(n)) return "cappuccino"; if (/latte/.test(n)) return "latte"; if (/mocha/.test(n)) return "mocha";
      if (/espresso/.test(n)) return "espresso"; if (/coffee/.test(n)) return "coffee"; if (/ragi/.test(n)) return "ragi";
      if (/black tea/.test(n)) return "blacktea"; if (/green tea/.test(n)) return "greentea"; if (/mint/.test(n)) return "minttea"; return "chai";
    }
    if (cat === "soda") return "soda"; if (cat === "iced") return "icedcoffee";
    if (cat === "chaat" || cat === "phata") return "chaat";
    if (cat === "eggs") return /omelette/.test(n) ? "omelette" : "eggs";
    if (cat === "sandwich") return "sandwich"; if (cat === "wraps") return "wrap"; if (cat === "rice") return "ricebowl";
    if (cat === "oats") return "oats"; if (cat === "shakes") return "shake"; if (cat === "desserts") return "icecream";
    return "chai";
  }

  const cache = new Map();
  function dish(key, name = "") {
    const ck = key + "|" + name;
    if (!cache.has(ck)) {
      const id = "d" + (uid++) + "_";
      const fn = dishes[key] || dishes.chai;
      const [defs, body] = fn(id, name);
      cache.set(ck, svg(body, (defs.includes(id + "sh") ? "" : plateDefs(id)) + defs));
    }
    // ids must be unique per instance in the DOM
    const fresh = "u" + (uid++) + "_";
    return cache.get(ck).replace(/\bd\d+_/g, fresh);
  }

  /* ---------- loose ingredients (props) ---------------------------------- */
  const props = {
    bean: `<g transform="rotate(-25 30 30)"><ellipse cx="30" cy="30" rx="13" ry="18" fill="#5a2e14"/><ellipse cx="27" cy="26" rx="6" ry="9" fill="#7a4222" opacity=".6"/><path d="M30 13 C 24 24 36 36 30 47" stroke="#2a1206" stroke-width="2.6" fill="none" stroke-linecap="round"/></g>`,
    cinnamon: `<g transform="rotate(-30 30 30)"><rect x="6" y="23" width="48" height="14" rx="6" fill="#8b4a22"/><path d="M8 30 h44" stroke="#b06a37" stroke-width="2"/><ellipse cx="53" cy="30" rx="3" ry="7" fill="#c47a42"/><path d="M53 25 a4 4 0 1 0 0 10" stroke="#6a3416" fill="none"/></g>`,
    cocoa: `<g><path d="M14 22 L40 14 L48 38 L22 46 Z" fill="#3b1d0e"/><path d="M14 22 L40 14 L42 20 L17 28 Z" fill="#5a2f17"/><path d="M27 18 L34 42" stroke="#241006" stroke-width="1.5"/></g>`,
    star: `<g transform="translate(30 30)">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<g transform="rotate(${i * 45})"><path d="M0 0 C 4 -6 4 -18 0 -22 C -4 -18 -4 -6 0 0 Z" fill="#7a3c1c"/><ellipse cx="0" cy="-11" rx="1.8" ry="3" fill="#c88a4a"/></g>`).join("")}<circle r="3" fill="#4a220e"/></g>`,
    cardamom: `<g transform="rotate(30 30 30)"><path d="M30 8 C 44 16 44 44 30 52 C 16 44 16 16 30 8 Z" fill="#8fae5a"/><path d="M30 10 C 34 22 34 38 30 50" stroke="#5e7d34" stroke-width="1.6" fill="none"/><path d="M30 10 C 24 22 24 38 30 50" stroke="#b8d08a" stroke-width="1" fill="none" opacity=".7"/><path d="M30 8 l-2 -5 l4 0 z" fill="#6c8a3c"/></g>`,
    ginger: `<g><path d="M12 34 C 10 24 20 20 26 24 C 28 14 40 12 42 22 C 52 22 52 34 44 38 C 42 46 30 48 26 42 C 18 46 12 42 12 34 Z" fill="#d9b072"/><path d="M18 32 q 10 -4 20 2 M28 24 q2 8 -2 14" stroke="#a8803f" stroke-width="1.4" fill="none"/></g>`,
    leaf: `<g transform="rotate(-20 30 30)"><path d="M8 32 C 18 12 44 10 54 26 C 42 44 20 46 8 32 Z" fill="#2f6b2a"/><path d="M10 31 C 24 26 38 24 52 26" stroke="#8fc07a" stroke-width="1.2" fill="none"/></g>`,
    lemon: `<g>${lemonWheel(30, 30, 22, 10).replace(/translate\([^)]+\)/, "translate(30 30)")}</g>`,
    ice: `<g transform="rotate(14 30 30)"><rect x="12" y="12" width="36" height="36" rx="8" fill="#e6f4fb" fill-opacity=".85" stroke="#fff" stroke-width="2"/><rect x="18" y="18" width="24" height="24" rx="6" fill="#fff" opacity=".45"/><path d="M18 20 L34 18" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>`,
    mint: `<g transform="translate(8 30) scale(1.8)">${mintLeaf(0, 0, -10, 1).replace(/translate\([^)]+\)/, "translate(0 0)")}</g>`,
    oreo: `<g><circle cx="30" cy="30" r="21" fill="#231a16"/><circle cx="30" cy="30" r="16" fill="none" stroke="#3d312c" stroke-width="1.5" stroke-dasharray="3 3"/><circle cx="30" cy="30" r="8" fill="none" stroke="#3d312c" stroke-width="1.5"/><path d="M14 22 a21 21 0 0 1 12 -12" stroke="#4a3d37" stroke-width="2.5" fill="none" stroke-linecap="round"/></g>`,
    choc: `<g transform="rotate(-12 30 30)"><rect x="10" y="14" width="40" height="32" rx="3" fill="#4a2614"/><g fill="#5c321b" stroke="#2e170a" stroke-width="1"><rect x="13" y="17" width="10" height="12" rx="1.5"/><rect x="25" y="17" width="10" height="12" rx="1.5"/><rect x="37" y="17" width="10" height="12" rx="1.5"/><rect x="13" y="31" width="10" height="12" rx="1.5"/><rect x="25" y="31" width="10" height="12" rx="1.5"/><rect x="37" y="31" width="10" height="12" rx="1.5"/></g></g>`,
    banana: `<g transform="translate(30 30) scale(2)">${bananaCoin(0, 0, 1).replace(/translate\([^)]+\)/, "translate(0 0)")}</g>`,
    peanut: `<g transform="rotate(40 30 30)"><path d="M30 8 C 42 8 42 24 36 30 C 42 36 42 52 30 52 C 18 52 18 36 24 30 C 18 24 18 8 30 8 Z" fill="#d6a86a"/><g stroke="#b5864a" stroke-width="1"><path d="M24 16 h12 M23 42 h14 M24 48 h12 M25 12 h10"/></g></g>`,
    almond: `<g transform="translate(30 30) scale(2.3)">${almond(0, 0, 30, 1).replace(/translate\([^)]+\) rotate\([^)]+\)/, "rotate(30)")}</g>`,
    seed: `<g>${[[22, 24, 20], [34, 22, -30], [28, 36, 60], [40, 36, 10]].map(([x, y, a]) => `<ellipse cx="${x}" cy="${y}" rx="4" ry="7" fill="#e9dcc0" stroke="#8a7a5a" transform="rotate(${a} ${x} ${y})"/>`).join("")}</g>`,
    tomato: `<g><circle cx="30" cy="31" r="20" fill="#d9262c"/><circle cx="30" cy="31" r="14" fill="#f2554f"/><g fill="#ffd8a8">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="${30 + Math.cos(a * Math.PI / 180) * 8}" cy="${31 + Math.sin(a * Math.PI / 180) * 8}" rx="2.2" ry="1.4"/>`).join("")}</g><circle cx="30" cy="31" r="4" fill="#ffb3a0"/></g>`,
    coriander: `<g>${[[24, 34, 0], [32, 26, 60], [38, 36, 130], [28, 22, -60]].map(([x, y, a]) => corianderLeaf(x, y, a, 1.6)).join("")}<path d="M30 52 L30 32" stroke="#4a8a3a" stroke-width="1.4"/></g>`,
    chilli: `<g transform="rotate(-30 30 30)"><path d="M10 30 C 20 22 40 24 50 32 C 40 38 20 38 10 30 Z" fill="#c8102e"/><path d="M14 28 C 24 25 38 26 46 30" stroke="#ff6b6b" stroke-width="1.6" fill="none"/><path d="M50 32 q 6 -2 7 -8" stroke="#3f6b2a" stroke-width="3" fill="none" stroke-linecap="round"/></g>`,
    onion: `<g><circle cx="30" cy="30" r="20" fill="none" stroke="#b56fa6" stroke-width="3"/><circle cx="30" cy="30" r="14" fill="none" stroke="#d9a6cf" stroke-width="2.4"/><circle cx="30" cy="30" r="8" fill="none" stroke="#b56fa6" stroke-width="2"/></g>`,
    cherry: `<g><circle cx="28" cy="36" r="13" fill="#b00d26"/><circle cx="23" cy="31" r="4" fill="#ff7a8a" opacity=".7"/><path d="M28 23 C 30 14 38 8 46 6" stroke="#3f6b2a" stroke-width="2.4" fill="none" stroke-linecap="round"/></g>`,
    hazelnut: `<g><path d="M30 10 C 44 10 48 28 46 38 C 42 50 18 50 14 38 C 12 28 16 10 30 10 Z" fill="#9a5b2c"/><path d="M14 36 C 22 30 38 30 46 36 C 42 50 18 50 14 36 Z" fill="#d9b07a"/><path d="M24 16 q 4 -2 8 0" stroke="#c88a54" stroke-width="2" fill="none"/></g>`
  };
  function prop(key) { return `<svg class="prop-svg" viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${props[key] || props.bean}</svg>`; }

  window.Art = { dish, prop, keyFor };
})();
