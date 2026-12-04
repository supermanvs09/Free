# python3 tts.py [--all] [key=text ...]   (run where kokoro-v1.0.onnx and voices-v1.0.bin are)
# Voices narration lines: Kokoro af_heart at 0.96, melody widened 1.3x (Praat PSOLA, expand.py), then a broadcast
# polish (low-cut, mud dip, presence, de-ess, gentle compression) and equal loudness per line. Keeps every pause
# between lines, rebuilds timeline.json and vo.wav.
import json, sys, subprocess, soundfile as sf, numpy as np
from kokoro_onnx import Kokoro
from expand import expand
import os; E = os.path.dirname(os.path.abspath(__file__)) + '/'
sc = json.load(open(E + 'script.json')); t = json.load(open(E + 'timeline.json'))
k = Kokoro("kokoro-v1.0.onnx", "voices-v1.0.bin")
d = dict((a, b) for a, b in sc); todo = []
for arg in sys.argv[1:]:
    if arg == '--all': todo = list(d)
    else: key, text = arg.split('=', 1); d[key] = text; todo.append(key)
POLISH = 'highpass=f=70,equalizer=f=300:t=q:w=1:g=-2,equalizer=f=4500:t=q:w=1.2:g=1.5,deesser=i=0.35,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=150:makeup=1.5'
for key in dict.fromkeys(todo):
    a, sr = k.create(d[key], voice='af_heart', speed=0.96, lang='en-us')
    sf.write(f'raw-{key}.wav', a, sr); expand(f'raw-{key}.wav', f'exp-{key}.wav', 1.3)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'exp-{key}.wav', '-af', POLISH, '-ar', '24000', '-ac', '1', f'pol-{key}.wav'], check=True)
    y, _ = sf.read(f'pol-{key}.wav', dtype='float32')
    fr = np.lib.stride_tricks.sliding_window_view(y, 480)[::240]; r = np.sqrt((fr ** 2).mean(1)); act = np.median(r[r > np.percentile(r, 40)])
    y = y * (0.1 / act); y = np.clip(y, -0.98, 0.98)                      # every line at the same speaking level
    fade = int(.012 * 24000); y[:fade] *= np.linspace(0, 1, fade); y[-fade * 3:] *= np.linspace(1, 0, fade * 3)
    sf.write(f'l-{key}.wav', y, 24000); print(key, round(len(y) / 24000, 2))
json.dump([[kk, d[kk]] for kk, _ in sc], open(E + 'script.json', 'w'), indent=1)
ol = t['lines']; gap = {ol[i]['k']: ol[i + 1]['at'] - ol[i]['end'] for i in range(len(ol) - 1)}; tail = t['total'] - ol[-1]['end']
at = ol[0]['at']; new = []
for l in ol:
    dur = sf.info(f"l-{l['k']}.wav").duration
    new.append({'k': l['k'], 'text': d[l['k']], 'at': round(at, 2), 'end': round(at + dur, 2)}); at = new[-1]['end'] + gap.get(l['k'], 1.0)
t['lines'] = new; t['total'] = round(new[-1]['end'] + tail, 2); json.dump(t, open(E + 'timeline.json', 'w'), indent=1)
vo = np.zeros(int(t['total'] * 24000) + 24000, dtype=np.float32)
for l in new:
    w, _ = sf.read(f"l-{l['k']}.wav", dtype='float32'); st = int(l['at'] * 24000); vo[st:st + len(w)] += w
sf.write('vo.wav', vo[:int(t['total'] * 24000)], 24000); print('total', t['total'])
