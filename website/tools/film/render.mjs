// Renders the brand film: graded footage (edit.json) under the graphics layer
// (film.html, a pure function of time), with the score.
//   node tools/film/render.mjs base               cut and grade the footage -> out/base.mp4
//   node tools/film/render.mjs stills 3,40,52     composite single frames -> out/still-<t>.png
//   node tools/film/render.mjs film               the full film -> out/deep-algorithms-film.mp4
// Footage and music are not in the repo: put the Mixkit clips in FOOTAGE (named
// <id>.mp4) and the track in MUSIC; see README.md for where each comes from.
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const EDIT = JSON.parse(readFileSync(join(here, 'edit.json'), 'utf8'));
const FOOTAGE = process.env.FOOTAGE || join(here, 'footage');
const MUSIC = process.env.MUSIC || join(here, 'music');
const OUT = process.env.OUT || join(here, 'out');
mkdirSync(OUT, { recursive: true });
const { fps, duration } = EDIT;
const W = 1920, H = 1080;

/* the film's look: cool, slightly crushed, desaturated, the way enterprise security films are graded */
const GRADE = 'eq=contrast=1.07:brightness=-0.035:saturation=0.7,colorbalance=rs=-0.07:gs=-0.01:bs=0.11:rm=-0.05:bm=0.07:rh=-0.03:bh=0.05,unsharp=3:3:0.25';

const run = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });
const rate = (f) => { const [a, b] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', f]).toString().trim().split('/').map(Number); return a / (b || 1); };

function base() {
  const parts = []; let t = 0; let i = 0;
  const black = (d) => { const f = join(OUT, `seg${String(i++).padStart(2, '0')}.mp4`); run(['-f', 'lavfi', '-i', `color=c=black:s=${W}x${H}:r=${fps}:d=${d}`, '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', f]); parts.push(f); };
  for (const s of EDIT.shots) {
    if (s.at > t + 1e-6) black(+(s.at - t).toFixed(3));
    const src = join(FOOTAGE, `${s.clip}.mp4`), r = rate(src), d = s.end - s.at;
    // ~24 fps clips play 4% faster at 25 instead of repeating frames; others are resampled
    const time = Math.abs(r - 24) < 0.2 ? `setpts=N/(${fps}*TB),fps=${fps}` : `fps=${fps}`;
    const f = join(OUT, `seg${String(i++).padStart(2, '0')}.mp4`);
    run(['-ss', String(s.in), '-i', src, '-t', String(d * (Math.abs(r - 24) < 0.2 ? r / fps : 1) + 0.2), '-an', '-vf', `${time},scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},${GRADE},trim=duration=${d},setpts=PTS-STARTPTS`, '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', '-r', String(fps), f]);
    parts.push(f); t = s.end;
  }
  if (duration > t) black(+(duration - t).toFixed(3));
  writeFileSync(join(OUT, 'parts.txt'), parts.map((p) => `file '${p}'`).join('\n'));
  run(['-f', 'concat', '-safe', '0', '-i', join(OUT, 'parts.txt'), '-c', 'copy', join(OUT, 'base.mp4')]);
  console.log('base.mp4', duration, 's');
}

async function page() {
  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright');
  const br = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const pg = await br.newPage({ viewport: { width: W, height: H } });
  await pg.goto(pathToFileURL(join(here, 'film.html')).href);
  await pg.evaluate(() => document.fonts.ready);
  await pg.waitForTimeout(300);
  return { br, pg, frame: async (t) => { await pg.evaluate((t) => window.seek(t), t); return pg.screenshot({ type: 'png', omitBackground: true, clip: { x: 0, y: 0, width: W, height: H } }); } };
}

async function stills(list) {
  const { br, frame } = await page();
  for (const t of list) {
    const png = join(OUT, `g-${t}.png`); writeFileSync(png, await frame(t));
    run(['-ss', String(t), '-i', join(OUT, 'base.mp4'), '-i', png, '-filter_complex', 'overlay', '-frames:v', '1', join(OUT, `still-${t}.png`)]);
  }
  await br.close();
}

async function film() {
  if (!existsSync(join(OUT, 'base.mp4'))) base();
  const { br, frame } = await page();
  const silent = join(OUT, 'film-silent.mp4');
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-i', join(OUT, 'base.mp4'), '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
    '-filter_complex', '[0:v][1:v]overlay=shortest=1,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-tune', 'film', '-r', String(fps), silent], { stdio: ['pipe', 'inherit', 'inherit'] });
  const n = Math.round(duration * fps);
  for (let i = 0; i < n; i++) {
    const buf = await frame(i / fps);
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % 250 === 0) console.log(`frame ${i}/${n}`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  await br.close();
  // the score: in, out, loudness for the web
  const m = EDIT.music;
  run(['-i', silent, '-ss', String(m.start), '-i', join(MUSIC, m.file), '-filter_complex', `[1:a]atrim=0:${duration},afade=t=in:d=${m.fadeIn},afade=t=out:st=${duration - m.fadeOut}:d=${m.fadeOut},loudnorm=I=-18:TP=-1.5:LRA=11[a]`, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-shortest', join(OUT, 'deep-algorithms-film.mp4')]);
  console.log('done:', join(OUT, 'deep-algorithms-film.mp4'));
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'base') base();
else if (cmd === 'stills') await stills((arg || '3').split(',').map(Number));
else if (cmd === 'film') await film();
else console.log('usage: node tools/film/render.mjs base | stills 3,40 | film');
