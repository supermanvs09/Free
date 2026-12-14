// Record a prototype frame-exactly: node rec.mjs <page.html> <seconds> <out.mp4> [stills: t1,t2,...]
// Needs a static server on :4180 rooted at website/ (python3 -m http.server 4180).
import { createRequire } from 'node:module';
import { mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const [page, dur, out, stills] = process.argv.slice(2);
const FPS = +(process.env.FPS || 30);
const dir = out + '.frames'; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1920), height: +(process.env.H || 1080) } });
p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.goto(`http://127.0.0.1:4180/tools/intro-proto/${page}${page.includes("?") ? "&" : "?"}rec`, { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
await p.waitForFunction(() => window.ready === undefined || window.ready === true, null, { timeout: 60000 });
const shoot = async (t, f) => { await p.evaluate((tt) => window.seek(tt), t); await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: f, type: 'jpeg', quality: 88 }); };
if (stills) { for (const t of stills.split(',')) await shoot(+t, `${dir}/s-${t}.jpg`); }
else {
  const N = Math.round(+dur * FPS);
  for (let i = 0; i < N; i++) await shoot(i / FPS, `${dir}/${String(i).padStart(4, '0')}.jpg`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', `${dir}/%04d.jpg`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', out]);
}
await b.close();
console.log('ok', out);
