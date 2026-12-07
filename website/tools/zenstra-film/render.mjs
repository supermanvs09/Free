// Renders "Zenstra AI · Deep Govern": frames from film.html (timed by timeline.json, made by voice.py), then the mix.
//   WORLD=<dir> STAR=<dir> CLOSE=<dir> node render.mjs stills 5,30,60   -> out/still-<t>.png
//   ... node render.mjs film                                            -> out/zenstra.mp4
//   ... node render.mjs mix                                             -> the sound only, onto out/silent.mp4
// WORLD, STAR, CLOSE: the Blender frame folders (3d/world.py, 3d/star.py, 3d/world.py with GOVERNED=1).
// VO: the folder with vo.wav. MUSIC: Mixkit track 594 ("River Flow", Eugenio Mininni). SFX_DIR: Mixkit sound effects as <id>.mp3.
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const here = dirname(fileURLToPath(import.meta.url));
const TL = JSON.parse(readFileSync(join(here, 'timeline.json'), 'utf8'));
const OUT = process.env.OUT || join(here, 'out'); const VO = process.env.VO || here; const MUSIC = process.env.MUSIC;
mkdirSync(OUT, { recursive: true });
const fps = 25, W = 1920, H = 1080;
const ASSETS = Object.fromEntries(['world', 'star', 'close'].map((k) => [k, process.env[k.toUpperCase()] && pathToFileURL(resolve(process.env[k.toUpperCase()])).href]));
async function page() {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const br = await chromium.launch({ args: ['--allow-file-access-from-files'], executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
  const pg = await br.newPage({ viewport: { width: W, height: H } });
  await pg.addInitScript(([tl, a]) => { window.TL = tl; window.ASSETS = a; }, [TL, ASSETS]);
  await pg.goto(pathToFileURL(join(here, 'film.html')).href); await pg.evaluate(() => document.fonts.ready);
  await pg.evaluate(() => Promise.all([...document.images].filter((i) => i.src).map((i) => i.decode().catch(() => {})))); await pg.waitForTimeout(300);
  return { br, pg, shot: async (t) => { await pg.evaluate((t) => window.seek(t), t); return pg.screenshot({ type: 'png', clip: { x: 0, y: 0, width: W, height: H } }); } };
}
// where each effect is loudest (s), so it can be placed to hit its cue
const PEAK = { 1109: .05, 1490: .71, 166: .3, 175: .45, 2150: .17, 2350: .46, 2354: .07, 2356: .09, 2358: .06, 2573: .16, 2580: .04, 2638: 1.34, 2655: .2, 2861: .61, 2867: .24, 2903: .92, 2997: .02, 3005: .06, 3120: .14, 772: .51, 896: .46, 914: .49, 993: .14 };
function mix(silent, cues) {
  // The music sits about 9 dB under the voice, as in Auth0's film. The track's lift (118.05 s into it) lands on "Zenstra";
  // the bed takes a breath just before it, and its own ending decays under the logo.
  const T = TL.total, NAME = 52.3, OFF = 118.05 - NAME;
  const SFXD = process.env.SFX_DIR; const ins = [], fx = [];
  cues.forEach(([t, id, g, from, len], i) => {
    ins.push(...(from ? ['-ss', String(from)] : []), ...(len ? ['-t', String(len)] : []), '-i', join(SFXD, `${id}.mp3`));
    const ms = Math.max(0, Math.round((t - (PEAK[id] ?? 0)) * 1000));
    fx.push(`[${3 + i}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${g}${len ? `,afade=t=out:st=${Math.max(0, len - .1).toFixed(2)}:d=0.1` : ''},adelay=${ms}|${ms}[s${i}]`);
  });
  const filter = [
    '[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.6,asplit=2[vo][sc]',
    `[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${T},asetpts=PTS-STARTPTS,afade=t=in:d=2.5,afade=t=out:st=${T - 3}:d=3,volume='1-0.55*clip((t-${NAME - 3.2})/1.2,0,1)*clip((${NAME - .05}-t)/0.25,0,1)':eval=frame,volume='1-0.45*clip((t-60)/4,0,1)+0.12*clip((t-155)/2,0,1)':eval=frame,volume=${process.env.MUSIC_GAIN || 0.2}[m]`,   // the track is denser after its lift: it steps back under the product, and comes up a little for the close
    '[m][sc]sidechaincompress=threshold=0.04:ratio=3:attack=60:release=700[md]',
    ...fx, `${cues.map((_, i) => `[s${i}]`).join('')}amix=inputs=${cues.length}:normalize=0:duration=longest[fx]`,
    '[vo][md][fx]amix=inputs=3:normalize=0:duration=first,loudnorm=I=-16:TP=-1.5:LRA=9[a]',
  ].join(';');
  writeFileSync(join(OUT, 'sfx.json'), JSON.stringify(cues));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', silent, '-i', join(VO, 'vo.wav'), '-ss', String(OFF), '-i', MUSIC, ...ins,
    '-filter_complex', filter, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', String(T), join(OUT, 'zenstra.mp4')], { stdio: 'inherit' });
}
const [cmd, arg] = process.argv.slice(2);
if (cmd === 'stills') {
  const { br, shot } = await page();
  for (const t of arg.split(',').map(Number)) writeFileSync(join(OUT, `still-${t}.png`), await shot(t));
  await br.close();
} else if (cmd === 'film') {
  // FROM/TO (s): render a part into silent-<FROM>.mp4, for rendering in pieces; without them, the whole film, then the mix
  const { br, pg, shot } = await page(); const from = Math.round((+process.env.FROM || 0) * fps), n = Math.round((+process.env.TO || TL.total) * fps);
  const part = process.env.FROM || process.env.TO; const dst = join(OUT, part ? `silent-${process.env.FROM || 0}.mp4` : 'silent.mp4');
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(fps), dst], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = from; i < n; i++) { const b = await shot(i / fps); if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r)); if (i % 250 === 0) console.log(`frame ${i}/${n}`); }
  const cues = await pg.evaluate(() => window.SFX());
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); await br.close();
  if (!part) mix(dst, cues);
  console.log('done', dst);
} else if (cmd === 'mix') {
  const { br, pg } = await page(); const cues = await pg.evaluate(() => window.SFX()); await br.close();
  mix(join(OUT, 'silent.mp4'), cues); console.log('done', join(OUT, 'zenstra.mp4'));
}
