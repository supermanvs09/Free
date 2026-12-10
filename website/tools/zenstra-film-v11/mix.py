# python3 mix.py <out_dir> <vo.wav> <music.mp3> <sfx_dir>  -> <out_dir>/zenstra-deep-govern-v11.mp4
# Voice on top; the score (Mixkit track 593, free licence) ducked under it by sidechain, lifted for the ident and the end card;
# effects placed from sfx.json (written by render.mjs); loudness -14 LUFS, true peak about -1.5 dB.
import json, re, subprocess, sys
from pathlib import Path

out, vo, music, sfxd = (Path(a) for a in sys.argv[1:5])
tl = json.load(open(Path(__file__).with_name('timeline.json'))); total = tl['total']
L = {l['k']: l for l in tl['lines']}
sfx = json.load(open(out / 'sfx.json'))
OFFSET = 27.1   # seconds into track 593 at frame 0: its first build peaks (track 62 s) on "Zenstra Deep Govern is..." (film 34.9 s)

first, last = tl['lines'][0]['at'], tl['lines'][-1]['end']
vol = (f"volume='0.24*(1+0.6*lt(t,{first - .3}))*(1+0.5*gt(t,{last + .2}))':eval=frame")
args = ['ffmpeg', '-v', 'error', '-y', '-i', str(out / 'silent.mp4'), '-i', str(vo), '-ss', str(OFFSET), '-i', str(music)]
for s in sfx: args += ['-i', str(sfxd / f"{s['id']}.mp3")]
f = ['[1:a]aresample=48000,aformat=channel_layouts=stereo,asplit=2[vo][key]',
     f'[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{total},asetpts=PTS-STARTPTS,{vol},'
     f'afade=t=in:d=1.2,afade=t=out:st={total - 3.5}:d=3.5[mus]',
     '[mus][key]sidechaincompress=threshold=0.04:ratio=4:attack=30:release=500[duck]']
labels = []
for i, s in enumerate(sfx):
    ms = int(s['t'] * 1000)
    f.append(f'[{i + 3}:a]aresample=48000,aformat=channel_layouts=stereo,volume={s["g"] * 0.35:.3f},adelay={ms}|{ms}[s{i}]')
    labels.append(f'[s{i}]')
f.append(''.join(labels) + f'amix=inputs={len(labels)}:normalize=0[fx]')
f.append(f'[vo][duck][fx]amix=inputs=3:normalize=0,atrim=0:{total}[a]')
pre = out / 'premix.wav'
subprocess.run(args + ['-filter_complex', ';'.join(f), '-map', '[a]', '-c:a', 'pcm_s24le', str(pre)], check=True)
m = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(pre), '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
I = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', m)[-1]); gain = -14 - I
dst = out / 'zenstra-deep-govern-v11.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(out / 'silent.mp4'), '-i', str(pre), '-af',
                f'volume={gain:.2f}dB,alimiter=limit=0.84:attack=2:release=60:level=false', '-map', '0:v', '-map', '1:a',
                '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-shortest', str(dst)], check=True)
print(dst, len(sfx), 'effects', f'gain {gain:.1f} dB')
