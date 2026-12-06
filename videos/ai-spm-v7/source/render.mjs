// Renders the AI-SPM explainer: frames from explainer.html, timed by the
// narration (timeline.json, made by tts.py), then narration + score.
//   node tools/explainer/render.mjs stills 5,30,60     -> out/still-<t>.png
//   node tools/explainer/render.mjs film               -> out/explainer.mp4
//   node tools/explainer/render.mjs teaser             -> out/teaser.mp4 (silent loop for the home card)
// VO: the wav files tts.py writes (Kokoro TTS, voice af_heart, Apache-2.0),
// mixed below. MUSIC: the score already cut to the film by score.py; SFX_DIR: the Mixkit
// sound effects SFX() names, as <id>.mp3 (see README.md).
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const here = dirname(fileURLToPath(import.meta.url));
const TL = JSON.parse(readFileSync(process.env.TLF || join(here, 'timeline.json'), 'utf8'));
const OUT = process.env.OUT || join(here, 'out'); const VO = process.env.VO || here; const MUSIC = process.env.MUSIC;
mkdirSync(OUT, { recursive: true });
const fps = 25, W = 1920, H = 1080;
async function page() {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const br = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
  const pg = await br.newPage({ viewport: { width: W, height: H } });
  await pg.addInitScript((tl) => { window.TL = tl; }, TL);
  await pg.goto(pathToFileURL(join(here, 'explainer.html')).href); await pg.evaluate(() => document.fonts.ready);
  // the characters are images: every one decoded before the first frame
  await pg.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {})))); await pg.waitForTimeout(400); await pg.waitForFunction(() => !window.RD || window.lgReady, null, { timeout: 20000 });
  return { br, shot: async (t) => { await pg.evaluate((t) => window.seek(t), t); await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); return pg.screenshot({ type: 'png', clip: { x: 0, y: 0, width: W, height: H } }); } };
}
function mix(silent, cues) {
  // The mix, measured against Okta's films: the music sits a steady ~6 dB under the voice (gentle ducking, slow
  // release), dark until "the answer?", then crossfades to a brighter track on the button press. Sound effects
  // come from SFX() in explainer.html, each shifted so its loudest moment lands on its cue.
  const X = TL.lines.find((l) => l.k === 'solution').at + 0.5, T = TL.total;
  const PEAK = { 166: .30, 3005: .05, 2655: .19, 996: .26, 2585: .05, 2350: .46, 2903: .91, 1490: .70, 1109: .05, 2867: .23, 2531: 0, 2861: .60 };
  const SFXD = process.env.SFX_DIR; const ins = [], fx = [];
  cues.forEach(([t, id, g, from, len], i) => {
    ins.push(...(from ? ['-ss', String(from)] : []), ...(len ? ['-t', String(len)] : []), '-i', join(SFXD, `${id}.mp3`));
    const ms = Math.max(0, Math.round((t - (PEAK[id] ?? 0)) * 1000));
    fx.push(`[${3 + i}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${g}${len ? `,afade=t=out:st=${Math.max(0, len - Math.min(1.5, len / 2))}:d=${Math.min(1.5, len / 2)}` : ''},adelay=${ms}|${ms}[s${i}]`);
  });
  const filter = [
    '[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.6,asplit=2[vo][sc]',
    // the score arrives already cut to the film (score.py); here: in, a breath just before "the answer?", the lift on the press, out
    `[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${T},afade=t=in:d=1.2,afade=t=out:st=${T - 2.5}:d=2.5,volume='1-0.5*clip((t-${(X - 2.0).toFixed(2)})/0.6,0,1)*clip((${(X - 0.1).toFixed(2)}-t)/0.35,0,1)':eval=frame,volume='1-0.3*clip((t-${(X + 1.2).toFixed(2)})/2.2,0,1)':eval=frame,volume=${process.env.MUSIC_GAIN || 0.22}[m]`,   // the press lifts it, then it settles under the name
'[m][sc]sidechaincompress=threshold=0.05:ratio=2.5:attack=80:release=900[md]',
    ...fx, `${cues.map((_, i) => `[s${i}]`).join('')}amix=inputs=${cues.length}:normalize=0:duration=longest[fx]`,
    '[vo][md][fx]amix=inputs=3:normalize=0:duration=first,loudnorm=I=-16:TP=-1.5:LRA=9[a]',
  ].join(';');
  writeFileSync(join(OUT, 'sfx.json'), JSON.stringify(cues));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', silent, '-i', join(VO, 'vo.wav'), '-i', MUSIC, ...ins,
    '-filter_complex', filter, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', String(T), join(OUT, 'explainer.mp4')], { stdio: 'inherit' });
}
const [cmd, arg] = process.argv.slice(2);
if (cmd === 'stills') {
  const { br, shot } = await page();
  for (const t of arg.split(',').map(Number)) writeFileSync(join(OUT, `still-${t}.png`), await shot(t));
  await br.close();
} else if (cmd === 'film') {
  const { br, shot } = await page(); const silent = join(OUT, 'silent.mp4'); const tail = process.env.FROM ? join(OUT, 'silent-tail.mp4') : silent;
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(fps), tail], { stdio: ['pipe', 'inherit', 'inherit'] });
  const n = Math.round((+process.env.END || TL.total) * fps), from = Math.round((+process.env.FROM || 0) * fps);
  for (let i = from; i < n; i++) { const b = await shot(i / fps); if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r)); if (i % 250 === 0) console.log(`frame ${i}/${n}`); }
  const cues = await br.contexts()[0].pages()[0].evaluate(() => window.SFX());
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); await br.close();
  if (process.env.FROM) {   // join: the old frames up to FROM, then the new end
    const old = join(OUT, 'silent-old.mp4'); execFileSync('cp', [silent, old]);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', old, '-i', tail, '-filter_complex', `[0:v]trim=end_frame=${from},setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=1[v]`, '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(fps), silent], { stdio: 'inherit' });
  }
  mix(silent, cues);
  console.log('done', join(OUT, 'explainer.mp4'));
} else if (cmd === 'mix') {
  // the sound only, onto the last silent render (out/silent.mp4): for tuning the mix without re-rendering frames
  const { br } = await page(); const cues = await br.contexts()[0].pages()[0].evaluate(() => window.SFX()); await br.close();
  mix(join(OUT, 'silent.mp4'), cues); console.log('done', join(OUT, 'explainer.mp4'));
} else if (cmd === 'teaser') {
  // the silent loop for the home card: the strongest moments, each faded in
  // and out through the film's paper colour, so the loop has no hard cut
  const src = arg || join(OUT, 'explainer.mp4');
  const cuts = [[4.6, 2.6], [12.1, 2.4], [19.4, 3.0], [30.0, 3.0], [62.5, 2.6], [70.0, 2.8], [74.9, 2.6], [84.2, 3.4], [91.5, 4.0], [103.2, 3.2], [118.0, 3.0], [131.6, 3.4], [142.8, 2.4], [145.7, 4.4], [159.5, 2.8], [163.0, 2.6], [169.0, 4.4]];
  const f = cuts.map(([a, d], i) => `[0:v]trim=start=${a}:duration=${d},setpts=PTS-STARTPTS,scale=1280:720,fade=t=in:st=0:d=0.3:color=0xf4eee3,fade=t=out:st=${d - 0.3}:d=0.3:color=0xf4eee3[v${i}]`).join(';');
  const cat = cuts.map((_, i) => `[v${i}]`).join('') + `concat=n=${cuts.length}:v=1:a=0[v]`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-filter_complex', `${f};${cat}`, '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(OUT, 'teaser.mp4')], { stdio: 'inherit' });
  console.log('done', join(OUT, 'teaser.mp4'));
}
