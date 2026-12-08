# python3 mix.py <gc_dir>  -> <gc_dir>/out/glimpse.mp4
# VO on top, music ducked under the voice (sidechain), SFX placed from sfx.json, loudness -14 LUFS.
import json, subprocess, sys
from pathlib import Path

gc = Path(sys.argv[1]); out = gc / 'out'
total = json.load(open(Path(__file__).with_name('timeline.json')))['total']
sfx = json.load(open(out / 'sfx.json'))

args = ['ffmpeg', '-v', 'error', '-y', '-i', str(out / 'silent.mp4'), '-i', str(gc / 'vo/vo.wav'),
        '-stream_loop', '-1', '-i', str(gc / 'music/480.mp3')]
for s in sfx: args += ['-i', str(gc / f"sfx/{s['id']}.mp3")]

f = ['[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.0,asplit=2[vo][key]',
     f'[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{total},volume=0.32,'
     f'afade=t=in:d=1.2,afade=t=out:st={total - 3}:d=3[mus]',
     '[mus][key]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=450[duck]']
labels = []
for i, s in enumerate(sfx):
    ms = int(s['t'] * 1000)
    f.append(f'[{i + 3}:a]aresample=48000,aformat=channel_layouts=stereo,volume={s["g"] * 0.55:.3f},adelay={ms}|{ms}[s{i}]')
    labels.append(f'[s{i}]')
f.append(''.join(labels) + f'amix=inputs={len(labels)}:normalize=0[fx]')
f.append(f'[vo][duck][fx]amix=inputs=3:normalize=0,atrim=0:{total},loudnorm=I=-14:TP=-1.5:LRA=11[a]')

args += ['-filter_complex', ';'.join(f), '-map', '0:v', '-map', '[a]', '-c:v', 'copy',
         '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', str(out / 'glimpse.mp4')]
subprocess.run(args, check=True)
print(out / 'glimpse.mp4')
