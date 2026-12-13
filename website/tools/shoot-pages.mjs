// Full-page screenshots of every prerendered page, light theme, desktop: node tools/shoot-pages.mjs <outDir> [paths...]
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const out = process.argv[2];
let paths = process.argv.slice(3);
if (!paths.length) paths = [...readFileSync(new URL('../dist/sitemap.xml', import.meta.url), 'utf8').matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1] || '/');
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('da-theme', 'light'); sessionStorage.setItem('da-intro', '1'); } catch {} });
const p = await ctx.newPage();
for (const path of paths) {
  await p.goto('http://127.0.0.1:4173' + path, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1200);
  const h = await p.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 700) { await p.evaluate((yy) => window.scrollTo(0, yy), y); await p.waitForTimeout(120); }
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(500);
  const name = (path === '/' ? 'home' : path.slice(1).replace(/\//g, '_'));
  await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 70, fullPage: true });
  console.log(name, h);
}
await b.close();
