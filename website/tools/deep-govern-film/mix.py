# python3 mix.py <out_dir> <vo.wav> <music.mp3> <sfx_dir>  -> <out_dir>/zenstra-deep-govern-motion.mp4
# Voice on top; the score ducked under it (sidechain), dipped under the turn line and lifted for the name;
# effects placed from sfx.json; loudness -14 LUFS, true peak -1.5 dB.
import json, re, subprocess, sys
from pathlib import Path

out, vo, music, sfxd = (Path(a) for a in sys.argv[1:5])
tl = json.load(open(Path(__file__).with_name('timeline.json')))
L = {l['k']: l for l in tl['lines']}; total = tl['total']
sfx = json.load(open(out / 'sfx.json'))
OFFSET = 49.5   # seconds into the track at frame 0: puts its quiet stretch under the turn line

turn_a, turn_b = L['turn']['at'] - 1.2, L['name']['at'] - .2
# volume envelope: base level, a dip under the turn, back up as the name lands
vol = (f"volume='0.20*(1-0.55*between(t,{turn_a},{turn_b}))"
       f"*(1+0.35*between(t,{turn_b},{turn_b + 6}))':eval=frame")

args = ['ffmpeg', '-v', 'error', '-y', '-i', str(out / 'silent.mp4'), '-i', str(vo), '-ss', str(OFFSET), '-i', str(music)]
for s in sfx: args += ['-i', str(sfxd / f"{s['id']}.mp3")]
f = ['[1:a]aresample=48000,aformat=channel_layouts=stereo,asplit=2[vo][key]',
     f'[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{total},asetpts=PTS-STARTPTS,{vol},'
     f'afade=t=in:d=1.5,afade=t=out:st={total - 6}:d=6[mus]',
     '[mus][key]sidechaincompress=threshold=0.05:ratio=3:attack=40:release=600[duck]']
labels = []
for i, s in enumerate(sfx):
    ms = int(s['t'] * 1000)
    f.append(f'[{i + 3}:a]aresample=48000,aformat=channel_layouts=stereo,volume={s["g"] * 0.5:.3f},adelay={ms}|{ms}[s{i}]')
    labels.append(f'[s{i}]')
f.append(''.join(labels) + f'amix=inputs={len(labels)}:normalize=0[fx]')
f.append(f'[vo][duck][fx]amix=inputs=3:normalize=0,atrim=0:{total}[a]')
# premix, then a linear gain to -14 LUFS and a peak limiter (single-pass loudnorm would lift the quiet passages)
pre = out / 'premix.wav'
subprocess.run(args + ['-filter_complex', ';'.join(f), '-map', '[a]', '-c:a', 'pcm_s24le', str(pre)], check=True)
m = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(pre), '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
I = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', m)[-1]); gain = -14 - I
dst = out / 'zenstra-deep-govern-motion.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(out / 'silent.mp4'), '-i', str(pre), '-af',
                f'volume={gain:.2f}dB,alimiter=limit=0.84:attack=2:release=60:level=false', '-map', '0:v', '-map', '1:a',
                '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-shortest', str(dst)], check=True)
print(dst, len(sfx), 'effects')
