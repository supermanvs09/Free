// node audit.cjs [d|m] -> aud/<mode>/<slug>.json + shots: per route, everything that moves or glows, flagged against the rules.
const { chromium, devices } = require('playwright'); const fs = require('fs');
const mode = process.argv[2] || 'd';
const only = process.argv[3];
const routes = fs.readFileSync(__dirname + '/routes.txt', 'utf8').trim().split(/\s+/).filter((r) => !only || r === only);
fs.mkdirSync(`${__dirname}/${mode}`, { recursive: true });
const ANIMS = () => document.getAnimations().map((a) => {
  const t = a.effect && a.effect.target; const tm = a.effect ? a.effect.getTiming() : {};
  let kf = ''; try { kf = JSON.stringify(a.effect.getKeyframes().map((k) => { const o = {}; for (const x in k) if (!['offset', 'computedOffset', 'easing', 'composite'].includes(x)) o[x] = String(k[x]).slice(0, 70); return o; })).slice(0, 300); } catch {}
  const cls = t ? ((t.className && t.className.baseVal !== undefined ? t.className.baseVal : t.className) + '').slice(0, 60) : '';
  return { type: a.constructor.name, name: a.animationName || a.transitionProperty || '', dur: tm.duration, it: tm.iterations, tag: t ? t.tagName.toLowerCase() : '', cls, kf };
});
const STATIC = () => {
  const out = { glow: [], gradText: [], blurBg: [], pills: [], inline3d: [], fonts: new Set() };
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect(); if (r.width < 6 || r.height < 6) continue;
    const c = getComputedStyle(e); const cls = ((e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className) + '').slice(0, 60);
    if (c.display === 'none' || c.visibility === 'hidden') continue;
    // coloured glow: a shadow with a non-grey colour and a big blur
    const sh = c.boxShadow; if (sh !== 'none') for (const m of sh.matchAll(/rgba?\(([^)]+)\)[^,]*?(\d+)px (\d+)px (\d+)px/g)) { const [R, G, B] = m[1].split(',').map(Number); const blur = +m[4]; if (Math.max(R, G, B) - Math.min(R, G, B) > 40 && blur >= 12) { out.glow.push([e.tagName.toLowerCase(), cls, sh.slice(0, 90)]); break; } }
    if (c.textShadow !== 'none' && /\d+px \d+px [1-9]\d*px/.test(c.textShadow)) out.glow.push([e.tagName.toLowerCase(), cls, 'text-shadow ' + c.textShadow.slice(0, 60)]);
    if (c.webkitBackgroundClip === 'text' || c.backgroundClip === 'text') out.gradText.push([e.tagName.toLowerCase(), cls, e.textContent.trim().slice(0, 40)]);
    if (/blur\((?!0)/.test(c.filter) && r.width > 120) out.blurBg.push([e.tagName.toLowerCase(), cls, c.filter]);
    if (/perspective|rotate[XY]|matrix3d/.test(e.style.transform || '')) out.inline3d.push([cls, e.style.transform.slice(0, 80)]);
    // eyebrow pill: short uppercase-ish text inside a rounded, small element above a heading
    if (r.height < 40 && parseFloat(c.borderRadius) >= 10 && e.children.length <= 2 && e.textContent.trim().length > 2 && e.textContent.trim().length < 40 && (c.textTransform === 'uppercase' || parseFloat(c.letterSpacing) > 0.5)) { const nx = e.nextElementSibling || e.parentElement.nextElementSibling; if (nx && /^H[1-3]$/.test(nx.tagName)) out.pills.push([cls, e.textContent.trim()]); }
    out.fonts.add(c.fontFamily.split(',')[0].replace(/"/g, ''));
  }
  out.fonts = [...out.fonts];
  const h1 = document.querySelector('h1'); if (h1) { const c = getComputedStyle(h1); out.h1 = [c.fontFamily.split(',')[0], c.fontSize, c.fontWeight, c.letterSpacing, h1.textContent.trim().slice(0, 60)]; }
  out.h2 = [...document.querySelectorAll('h2')].slice(0, 30).map((h) => { const c = getComputedStyle(h); return [c.fontSize, c.fontWeight, h.textContent.trim().slice(0, 50)]; });
  out.H = document.documentElement.scrollHeight;
  return out;
};
function flag(a) {
  const f = [];
  if (/blur\((?!0)/.test(a.kf)) f.push('blur');
  if (/rotate[XY]|matrix3d|perspective/.test(a.kf)) f.push('tilt3d');
  if (/scale\(0\.[0-8]|"scale":"0\.[0-8]/.test(a.kf)) f.push('scalepop');
  if (/rotate\(-?[1-9]/.test(a.kf) && a.type === 'CSSAnimation' && a.it !== Infinity) f.push('rotatein');
  if (a.it === Infinity) f.push('loop');
  if (/box-shadow|boxShadow|drop-shadow|text-shadow/.test(a.kf)) f.push('glowanim');
  return f;
}
(async () => {
  const b = await chromium.launch();
  for (const r of routes) {
    const slug = r === '/' ? 'home' : r.slice(1).replace(/\//g, '_');
    const ctx = await b.newContext(mode === 'm' ? { ...devices['iPhone 13'] } : { viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('da-theme', 'dark'); } catch {} });
    const p = await ctx.newPage();
    try {
      await p.goto('http://localhost:4173' + r, { waitUntil: 'load', timeout: 45000 });
      const seen = new Map(); const add = (arr, y) => arr.forEach((a) => { a.flags = flag(a); const k = a.type + a.name + a.cls + a.kf; if (!seen.has(k)) seen.set(k, { ...a, y }); });
      for (const t of [200, 500, 900]) { await p.waitForTimeout(t); add(await p.evaluate(ANIMS), 0); }
      const st = await p.evaluate(STATIC);
      const vh = mode === 'm' ? 844 : 900; const H = Math.min(st.H, 30000);
      for (let y = 0; y < H; y += Math.round(vh * 0.5)) { await p.mouse.wheel(0, Math.round(vh * 0.5)); await p.waitForTimeout(260); add(await p.evaluate(ANIMS), y); }
      await p.waitForTimeout(600);
      const st2 = await p.evaluate(STATIC); // after lazy parts rendered
      for (const k of ['glow', 'gradText', 'blurBg', 'pills', 'inline3d']) st[k] = [...new Map([...st[k], ...st2[k]].map((x) => [JSON.stringify(x), x])).values()].slice(0, 40);
      const anims = [...seen.values()];
      const out = { route: r, ...st, anims: anims.map((a) => ({ ...a, kf: a.kf.slice(0, 160) })) };
      out.sum = {};
      for (const a of anims) for (const f of a.flags) out.sum[f] = (out.sum[f] || 0) + 1;
      out.sum.anims = anims.length; out.sum.glow = st.glow.length; out.sum.gradText = st.gradText.length; out.sum.blurBg = st.blurBg.length; out.sum.pills = st.pills.length;
      fs.writeFileSync(`${__dirname}/${mode}/${slug}.json`, JSON.stringify(out, null, 1));
      await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400);
      await p.screenshot({ path: `${__dirname}/${mode}/${slug}.jpg`, fullPage: true, type: 'jpeg', quality: 50 }).catch(() => {});
      console.log(slug, JSON.stringify(out.sum));
    } catch (e) { console.log(slug, 'ERR', e.message.slice(0, 100)); }
    await ctx.close();
  }
  await b.close();
})();
