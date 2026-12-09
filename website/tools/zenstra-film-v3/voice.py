# python3 voice.py [--all | key ...]   (run where kokoro-v1.0.onnx and voices-v1.0.bin are; VO=<folder> for the wavs)
# The film's narration: Kokoro af_heart at speed 1.0, melody widened 1.3x (../explainer/expand.py, Praat), a broadcast
# polish and equal loudness per line; then the timeline with the pauses below, and vo.wav.
import json, os, sys, subprocess, soundfile as sf, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'explainer'))
from expand import expand
from kokoro_onnx import Kokoro
VO = os.environ.get('VO', '.')
LEAD = 3.4                                           # the music alone, before the first word
GAP = {'open': 1.0, 'scale': 1.0, 'risk': 2.0, 'turn': 1.8, 'name': 1.2, 'pillars': 1.6, 'meet': 1.0, 'discover': 1.1, 'grant': 1.1, 'check': 1.2, 'inject': 1.4, 'human': 1.3, 'contain': 1.3, 'prove': 1.6, 'close': 1.4}   # pause after a line
TAIL = 6.0
POLISH = 'highpass=f=70,equalizer=f=300:t=q:w=1:g=-2,equalizer=f=4500:t=q:w=1.2:g=1.5,deesser=i=0.35,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=150:makeup=1.5'
sc = json.load(open(os.path.join(HERE, 'script.json'))); keys = [k for k, _ in sc]
todo = keys if '--all' in sys.argv else [a for a in sys.argv[1:] if a in keys]
k = Kokoro('kokoro-v1.0.onnx', 'voices-v1.0.bin')
for key, text in sc:
    if key not in todo: continue
    a, sr = k.create(text, voice='af_heart', speed=1.02, lang='en-us')
    raw, exp, pol = (os.path.join(VO, f'{p}-{key}.wav') for p in ('raw', 'exp', 'pol'))
    sf.write(raw, a, sr); expand(raw, exp, 1.3)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', exp, '-af', POLISH, '-ar', '24000', '-ac', '1', pol], check=True)
    y, _ = sf.read(pol, dtype='float32')
    fr = np.lib.stride_tricks.sliding_window_view(y, 480)[::240]; r = np.sqrt((fr ** 2).mean(1)); y = np.clip(y * (0.1 / np.median(r[r > np.percentile(r, 40)])), -0.98, 0.98)
    f = int(.012 * 24000); y[:f] *= np.linspace(0, 1, f); y[-3 * f:] *= np.linspace(1, 0, 3 * f)
    sf.write(os.path.join(VO, f'l-{key}.wav'), y, 24000); print(key, round(len(y) / 24000, 2))
at, lines = LEAD, []
for key, text in sc:
    d = sf.info(os.path.join(VO, f'l-{key}.wav')).duration
    lines.append({'k': key, 'text': text, 'at': round(at, 2), 'end': round(at + d, 2)}); at = lines[-1]['end'] + GAP.get(key, .9)
T = round(lines[-1]['end'] + TAIL, 2); json.dump({'total': T, 'lines': lines}, open(os.path.join(HERE, 'timeline.json'), 'w'), indent=1)
vo = np.zeros(int(T * 24000), np.float32)
for l in lines:
    w, _ = sf.read(os.path.join(VO, f"l-{l['k']}.wav"), dtype='float32'); s = int(l['at'] * 24000); vo[s:s + len(w)] += w[:len(vo) - s]
sf.write(os.path.join(VO, 'vo.wav'), vo, 24000); print('total', T)
