// node render.mjs stills t1 t2 ... | film | range a b | vtt   (OUT: output folder; SHOTS: folder of extracted footage frames, see shots.sh)
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { dirname, join } from 'path'; import { fileURLToPath, pathToFileURL } from 'url';
const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.env.OUT || join(here, 'out'); mkdirSync(OUT, { recursive: true });
const TL = JSON.parse(readFileSync(join(here, 'timeline.json'), 'utf8'));
const BEATS = JSON.parse(readFileSync(join(here, 'beats.json'), 'utf8'));
const mode = process.argv[2]; const FPS = 30;
const br = await chromium.launch({ args: ['--allow-file-access-from-files'], executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' }); const pg = await br.newPage({ viewport: { width: 1920, height: 1080 } });
pg.on('pageerror', (e) => console.log('ERR', e.message)); await pg.addInitScript(([tl, bt]) => { window.TL = tl; window.BEATS = bt; }, [TL, BEATS]);
await pg.goto(pathToFileURL(join(here, 'film.html')).href); await pg.evaluate(() => window.ready);
if (mode === 'vtt') {
  const ts = (x) => new Date(x * 1000).toISOString().slice(11, 23);
  const cues = await pg.evaluate(() => window.CUES);
  writeFileSync(join(OUT, 'sfx.json'), JSON.stringify(await pg.evaluate(() => window.SFX)));
  writeFileSync(join(OUT, 'captions.vtt'), 'WEBVTT\n\n' + cues.map((c, i) => `${i + 1}\n${ts(c.a)} --> ${ts(c.b)}\n${c.s}\n`).join('\n'));
} else if (mode === 'range') {   // re-render frames between two times into an existing frames folder
  const fr = join(OUT, 'frames'); const [a, b] = process.argv.slice(3).map(Number);
  for (let i = Math.floor(a * FPS); i <= Math.ceil(b * FPS); i++) { await pg.evaluate((t) => window.seek(t), i / FPS); await pg.screenshot({ path: join(fr, `${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 }); }
} else if (mode === 'stills') {
  for (const t of process.argv.slice(3)) { await pg.evaluate((t) => window.seek(t), +t); await pg.screenshot({ path: join(OUT, `still-${t}.png`) }); }
} else {
  const fr = join(OUT, 'frames'); rmSync(fr, { recursive: true, force: true }); mkdirSync(fr);
  const N = Math.round(TL.total * FPS);
  for (let i = 0; i < N; i++) { await pg.evaluate((t) => window.seek(t), i / FPS); await pg.screenshot({ path: join(fr, `${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 }); if (i % 150 === 0) console.log('frame', i, '/', N); }
  const sfx = await pg.evaluate(() => window.SFX); writeFileSync(join(OUT, 'sfx.json'), JSON.stringify(sfx));
  const ts = (x) => new Date(x * 1000).toISOString().slice(11, 23);
  const cues = await pg.evaluate(() => window.CUES);
  writeFileSync(join(OUT, 'sfx.json'), JSON.stringify(await pg.evaluate(() => window.SFX)));
  writeFileSync(join(OUT, 'captions.vtt'), 'WEBVTT\n\n' + cues.map((c, i) => `${i + 1}\n${ts(c.a)} --> ${ts(c.b)}\n${c.s}\n`).join('\n'));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(fr, '%05d.jpg'), '-vf', 'noise=alls=5:allf=t', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', join(OUT, 'silent.mp4')]);
  console.log('silent done');
}
await br.close();
