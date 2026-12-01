// Renders the AI-SPM explainer: frames from explainer.html, timed by the
// narration (timeline.json, made by tts.py), then narration + score.
//   node tools/explainer/render.mjs stills 5,30,60     -> out/still-<t>.png
//   node tools/explainer/render.mjs film               -> out/explainer.mp4
//   node tools/explainer/render.mjs teaser             -> out/teaser.mp4 (silent loop for the home card)
// VO: the wav files tts.py writes (Kokoro TTS, voice af_heart, Apache-2.0),
// mixed by mix() below. MUSIC: a Mixkit track (see README.md).
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const here = dirname(fileURLToPath(import.meta.url));
const TL = JSON.parse(readFileSync(join(here, 'timeline.json'), 'utf8'));
const OUT = process.env.OUT || join(here, 'out'); const VO = process.env.VO || here; const MUSIC = process.env.MUSIC;
mkdirSync(OUT, { recursive: true });
const fps = 25, W = 1920, H = 1080;
async function page() {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const br = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const pg = await br.newPage({ viewport: { width: W, height: H } });
  await pg.addInitScript((tl) => { window.TL = tl; }, TL);
  await pg.goto(pathToFileURL(join(here, 'explainer.html')).href); await pg.evaluate(() => document.fonts.ready);
  // the characters are images: every one decoded before the first frame
  await pg.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {})))); await pg.waitForTimeout(400);
  return { br, shot: async (t) => { await pg.evaluate((t) => window.seek(t), t); return pg.screenshot({ type: 'png', clip: { x: 0, y: 0, width: W, height: H } }); } };
}
const [cmd, arg] = process.argv.slice(2);
if (cmd === 'stills') {
  const { br, shot } = await page();
  for (const t of arg.split(',').map(Number)) writeFileSync(join(OUT, `still-${t}.png`), await shot(t));
  await br.close();
} else if (cmd === 'film') {
  const { br, shot } = await page(); const silent = join(OUT, 'silent.mp4');
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(fps), silent], { stdio: ['pipe', 'inherit', 'inherit'] });
  const n = Math.round(TL.total * fps);
  for (let i = 0; i < n; i++) { const b = await shot(i / fps); if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r)); if (i % 250 === 0) console.log(`frame ${i}/${n}`); }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); await br.close();
  // narration up front; the score ducks under it; a soft click on "the answer"
  const click = TL.lines.find((l) => l.k === 'solution').at + 0.5;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', silent, '-i', join(VO, 'vo.wav'), '-i', MUSIC,
    '-f', 'lavfi', '-i', `sine=frequency=1400:duration=0.05`,
    '-filter_complex', `[1:a]aresample=48000,volume=1.6,asplit=2[vo][sc];[2:a]aresample=48000,atrim=0:${TL.total},afade=t=in:d=1.5,afade=t=out:st=${TL.total - 4}:d=4,volume=0.6[m];[m][sc]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[md];[3:a]aresample=48000,volume=0.35,adelay=${Math.round(click * 1000)}|${Math.round(click * 1000)}[ck];[vo][md][ck]amix=inputs=3:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=9[a]`,
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', join(OUT, 'explainer.mp4')], { stdio: 'inherit' });
  console.log('done', join(OUT, 'explainer.mp4'));
} else if (cmd === 'teaser') {
  // the silent loop for the home card: the strongest moments, each faded in
  // and out through the film's paper colour, so the loop has no hard cut
  const src = arg || join(OUT, 'explainer.mp4');
  const cuts = [[1.2, 3.2], [10.6, 3.0], [16.6, 3.4], [21.3, 3.2], [27.6, 2.6], [53.6, 3.2], [58.6, 2.8], [67.6, 4.4], [80.4, 3.6], [98.2, 3.4], [115.8, 2.8], [119.0, 3.2], [124.1, 4.4], [133.2, 3.6]];
  const f = cuts.map(([a, d], i) => `[0:v]trim=start=${a}:duration=${d},setpts=PTS-STARTPTS,scale=1280:720,fade=t=in:st=0:d=0.3:color=0xf4eee3,fade=t=out:st=${d - 0.3}:d=0.3:color=0xf4eee3[v${i}]`).join(';');
  const cat = cuts.map((_, i) => `[v${i}]`).join('') + `concat=n=${cuts.length}:v=1:a=0[v]`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-filter_complex', `${f};${cat}`, '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(OUT, 'teaser.mp4')], { stdio: 'inherit' });
  console.log('done', join(OUT, 'teaser.mp4'));
}
