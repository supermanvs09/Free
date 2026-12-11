// node render.mjs stills t1 t2 ... | film | range a b | vtt     OUT: output folder (default ./out)
// film: WORKERS=3 parallel browsers; SUB=6 sub-frames blended per frame over a 180-degree shutter (motion blur).
// A frame whose shutter window crosses a cut or a scene edge is rendered from one sample, so cuts never ghost.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, mkdirSync, writeFileSync, rmSync, renameSync } from 'fs';
import { execFileSync, spawn } from 'child_process';
import { dirname, join } from 'path'; import { fileURLToPath, pathToFileURL } from 'url';
const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.env.OUT || join(here, 'out'); mkdirSync(OUT, { recursive: true });
const TL = JSON.parse(readFileSync(join(here, 'timeline.json'), 'utf8'));
const SHOTS = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));
const mode = process.argv[2]; const FPS = 30; const SUB = +process.env.SUB || 1, SHUT = .5 / FPS, WORKERS = +process.env.WORKERS || 1;
const fr = join(OUT, 'frames'), N = Math.round(TL.total * FPS), F0 = +process.env.F0 || 0, F1 = +process.env.F1 || N;   // F0/F1: a test slice
if (mode === 'film' && WORKERS > 1) {   // fan out, then encode once
  rmSync(fr, { recursive: true, force: true }); mkdirSync(fr);
  await Promise.all(Array.from({ length: WORKERS }, (_, w) => new Promise((ok, no) => {
    const p = spawn(process.execPath, [fileURLToPath(import.meta.url), 'part', String(w), String(WORKERS)], { stdio: 'inherit', env: process.env });
    p.on('exit', (c) => (c ? no(new Error('worker ' + w + ' failed')) : ok())); })));
}
const br = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const pg = await br.newPage({ viewport: { width: 1920, height: 1080 } });
pg.on('pageerror', (e) => console.log('ERR', e.message, e.stack)); pg.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
await pg.addInitScript(([tl, sh]) => { window.TL = tl; window.SHOTS = sh; }, [TL, SHOTS]);
await pg.goto(pathToFileURL(join(here, 'film.html')).href); await pg.evaluate(() => window.ready);
const ts = (x) => new Date(x * 1000).toISOString().slice(11, 23);
const meta = async () => {
  writeFileSync(join(OUT, 'sfx.json'), JSON.stringify(await pg.evaluate(() => window.SFX)));
  const cues = await pg.evaluate(() => window.CUES);
  writeFileSync(join(OUT, 'captions.vtt'), 'WEBVTT\n\n' + cues.map((c, i) => `${i + 1}\n${ts(c.a)} --> ${ts(c.b)}\n${c.s}\n`).join('\n'));
};
const shot = async (t, path, type = 'jpeg') => { await pg.evaluate((t) => window.seek(t), t); await pg.screenshot(type === 'jpeg' ? { path, type, quality: 92 } : { path }); };
const encode = () => execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(fr, '%05d.jpg'), '-vf', 'noise=alls=4:allf=t',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', join(OUT, 'silent.mp4')]);
if (mode === 'vtt') await meta();
else if (mode === 'stills') { for (const t of process.argv.slice(3)) await shot(+t, join(OUT, `still-${t}.jpg`)); }
else if (mode === 'range') { mkdirSync(fr, { recursive: true }); const [a, b] = process.argv.slice(3).map(Number); for (let i = Math.floor(a * FPS); i <= Math.ceil(b * FPS); i++) await shot(i / FPS, join(fr, `${String(i).padStart(5, '0')}.jpg`)); }
else if (mode === 'part' || (mode === 'film' && WORKERS === 1)) {
  const [w, W] = mode === 'part' ? process.argv.slice(3).map(Number) : [0, 1];
  if (mode === 'film') rmSync(fr, { recursive: true, force: true }); mkdirSync(fr, { recursive: true });
  const edges = await pg.evaluate(() => [...window.CUTS, ...window.SCN.flat()]);
  const tmp = join(OUT, `sub${w}`); mkdirSync(tmp, { recursive: true });
  for (let i = F0 + w; i < F1; i += W) {
    const t = i / FPS, out = join(fr, `${String(i).padStart(5, '0')}.jpg`);
    const clean = SUB === 1 || edges.some((e) => e > t + 1e-4 && e <= t + SHUT + 1e-4);
    if (clean) await shot(t, out);
    else {
      for (let j = 0; j < SUB; j++) await shot(t + SHUT * j / SUB, join(tmp, `${j}.jpg`));
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(tmp, '%d.jpg'), '-vf', `tmix=frames=${SUB},select=eq(n\\,${SUB - 1})`, '-frames:v', '1', '-q:v', '2', join(tmp, 'b.jpg')]);
      renameSync(join(tmp, 'b.jpg'), out);
    }
    if (i % 300 < W) console.log('frame', i, '/', N);
  }
  rmSync(tmp, { recursive: true, force: true });
  if (mode === 'film') { await meta(); encode(); console.log('silent done'); }
}
else if (mode === 'film') { await meta(); encode(); console.log('silent done'); }
await br.close();
