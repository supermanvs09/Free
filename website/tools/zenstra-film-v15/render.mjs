// node render.mjs stills t1 t2 ... | film | range a b | vtt     OUT: output folder (default ./out)
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { dirname, join } from 'path'; import { fileURLToPath, pathToFileURL } from 'url';
const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.env.OUT || join(here, 'out'); mkdirSync(OUT, { recursive: true });
const TL = JSON.parse(readFileSync(join(here, 'timeline.json'), 'utf8'));
const SHOTS = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));
const mode = process.argv[2]; const FPS = 30; const SUB = +process.env.SUB || 1;   // SUB=2: two sub-frames blended per frame, a 180-degree shutter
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
if (mode === 'vtt') await meta();
else if (mode === 'stills') { for (const t of process.argv.slice(3)) await shot(+t, join(OUT, `still-${t}.jpg`)); }
else if (mode === 'range') { const fr = join(OUT, 'frames'); const [a, b] = process.argv.slice(3).map(Number); for (let i = Math.floor(a * FPS); i <= Math.ceil(b * FPS); i++) await shot(i / FPS, join(fr, `${String(i).padStart(5, '0')}.jpg`)); }
else {
  const fr = join(OUT, 'frames'); rmSync(fr, { recursive: true, force: true }); mkdirSync(fr);
  const N = Math.round(TL.total * FPS) * SUB;
  for (let i = 0; i < N; i++) { await shot(i / FPS / SUB, join(fr, `${String(i).padStart(5, '0')}.jpg`)); if (i % 300 === 0) console.log('frame', i, '/', N); }
  await meta();
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS * SUB), '-i', join(fr, '%05d.jpg'), '-vf', (SUB > 1 ? `tmix=frames=${SUB},select='not(mod(n+1\\,${SUB}))',setpts=N/${FPS}/TB,` : '') + 'noise=alls=4:allf=t', '-r', String(FPS), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', join(OUT, 'silent.mp4')]);
  console.log('silent done');
}
await br.close();
