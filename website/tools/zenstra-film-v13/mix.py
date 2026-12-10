# python3 mix.py <out_dir> <vo.wav> <bed.mp3> <sfx_dir>  -> <out_dir>/zenstra-deep-govern-v13.mp4
# Sound design, mixed in numpy so every move is exact:
#   bed   Mixkit "Minimal Emotion" (128 BPM), started 8.71 s in so a bar's first beat lands on the Zenstra reveal; low end
#         thinned under the voice, low-passed for the opening and opened on "They're in every workflow now";
#         designed breaths (dead stops) before "isn't", across "It can." and before the close; ducked under the voice.
#   sfx   a small dry palette (keys, ticks, clicks, paper, cloth swishes, one impact) placed from sfx.json (written by
#         render.mjs from the film's own events), each file peak-normalised, then set per role.
#   out   -14 LUFS, true peak about -1.5 dB.
import json, re, subprocess, sys
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt

out, vo_p, bed_p, sfxd = (Path(a) for a in sys.argv[1:5])
here = Path(__file__).parent
tl = json.load(open(here / 'timeline.json')); total = tl['total']
L = {l['k']: l for l in tl['lines']}
cues = json.load(open(out / 'sfx.json'))
SR, OFFSET = 48000, 8.71
N = int(total * SR)

def load(p, ss=0.0, dur=None):
    a = ['ffmpeg', '-v', 'error', '-ss', str(ss), '-i', str(p)] + (['-t', str(dur)] if dur else []) + ['-f', 'f32le', '-ac', '2', '-ar', str(SR), '-']
    x = np.frombuffer(subprocess.run(a, capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).copy()
    return x
def fit(x):
    y = np.zeros((N, 2), np.float32); y[:min(N, len(x))] = x[:N]; return y
def ramp(points):   # piecewise-linear gain over time: [(t, g), ...]
    tt = np.arange(N) / SR; ts, gs = zip(*points); return np.interp(tt, ts, gs).astype(np.float32)[:, None]
db = lambda d: 10 ** (d / 20)
rms = lambda x: float(np.sqrt(np.mean(x ** 2)) + 1e-9)

# ---- voice ----
vo = fit(load(vo_p))
act = np.abs(vo).max(1) > .02
vref = rms(vo[act])                         # level of speech while it is speaking

# ---- bed ----
bed = fit(load(bed_p, OFFSET, total + 1))
bed = sosfilt(butter(2, 35, 'hp', fs=SR, output='sos'), bed, axis=0)
low = sosfilt(butter(2, 140, 'lp', fs=SR, output='sos'), bed, axis=0)
bed = bed - .45 * low                       # about -5 dB below 140 Hz: the old mix was mud under the voice
dark = sosfilt(butter(2, 900, 'lp', fs=SR, output='sos'), bed, axis=0)
ev = L['every']['at']; open_k = ramp([(0, 0), (ev - .1, 0), (ev + .5, 1), (total, 1)])
bed = dark * (1 - open_k) + bed * open_k    # the opening is muffled; it opens when the agents fill the screen
bed *= .7 * vref / rms(bed[int(8 * SR):int(30 * SR)])   # bed about -3 dB under speech before ducking

# breaths: drops in 2 frames, back on the hit
def gate(a, b, f=.03): return [(a - f, 1), (a, 0), (b, 0), (b + f, 1)]
w_isnt = L['isnt']['words'][3][1]
t_in = L['intro']['at'] - .45; t_cs = L['close']['at'] - .5; t_end = L['end']['at'] - .45
g = [(0, 1)] + gate(L['every']['end'] + .2, w_isnt) + gate(L['whatif']['end'] + .05, t_in) + gate(t_cs - .3, t_cs) + [(total, 1)]
lift = ramp([(0, .8), (L['open']['at'] - .3, .8), (L['open']['at'], 1), (t_in, 1), (t_in + .01, 1.25), (t_in + 3.5, 1.0), (t_end, 1.0), (t_end + .5, 1.35), (total - 4, 1.35), (total, 0)])
bed *= ramp(g) * lift

# duck under the voice: envelope with 25 ms attack, 400 ms release, down about 9 dB while speaking
e = np.abs(vo).max(1); env = np.zeros_like(e); a_, r_ = np.exp(-1 / (.025 * SR)), np.exp(-1 / (.4 * SR)); v = 0.0
for i in range(0, N, 48):                   # per millisecond is plenty
    x = e[i:i + 48].max(); v = a_ ** 48 * v + (1 - a_ ** 48) * x if x > v else r_ ** 48 * v; env[i:i + 48] = v
duck = 1 - (1 - db(-9)) * np.clip(env / (.35 * np.abs(vo).max()), 0, 1)
bed *= duck[:, None]

# ---- effects ----
PAL = {  # role: (file, level in dBFS at the peak, before the cue's own gain)
    'key': ('mixkit-1125.wav', -18), 'key2': ('mixkit-2542.wav', -19), 'tick': ('kenney-interface-tick_001.ogg', -13),
    'pop': ('mixkit-3124.wav', -14), 'click': ('mixkit-2997.wav', -13), 'paper': ('mixkit-2384.wav', -12),
    'swish': ('kenney-rpg-cloth1.ogg', -11), 'whoosh': ('1490.mp3', -7), 'hit': ('mixkit-2070.wav', -12),
    'thud': ('kenney-interface-bong_001.ogg', -14), 'bong': ('2358.mp3', -17), 'switch': ('kenney-interface-switch_001.ogg', -16),
    'shutter': ('mixkit-1133.wav', -14), 'scratch': ('kenney-rpg-bookflip3.ogg', -11), 'block': ('166.mp3', -16)}
cache = {}
fxb = np.zeros((N, 2), np.float32)
for c in cues:
    if c['g'] <= 0: continue
    f, lvl = PAL[c['id']]
    if f not in cache:
        x = load(sfxd / f)[: int(1.2 * SR)]                       # nothing rings past ~1 s
        x *= np.linspace(1, 0, len(x))[:, None] ** 2 if len(x) > SR * .6 else 1
        cache[f] = x / (np.abs(x).max() + 1e-9)
    x = cache[f] * db(lvl) * c['g'] * np.abs(vo).max() / db(-3)  # levels are relative to a voice peaking at -3 dBFS
    i = int(c['t'] * SR); n = min(len(x), N - i)
    if n > 0: fxb[i:i + n] += x[:n]

mixd = vo + bed + fxb
if __import__('os').environ.get('STEMS'): np.save(out / 'stems.npy', np.stack([vo.mean(1), bed.mean(1), fxb.mean(1)]))   # for level checks
pre = out / 'premix.wav'; sf.write(pre, mixd, SR, subtype='PCM_24')
m = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(pre), '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
I = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', m)[-1]); gain = -14 - I
dst = out / 'zenstra-deep-govern-v13.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(out / 'silent.mp4'), '-i', str(pre), '-af',
                f'volume={gain:.2f}dB,alimiter=limit=0.84:attack=2:release=60:level=false', '-map', '0:v', '-map', '1:a',
                '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-shortest', str(dst)], check=True)
print(dst, sum(c['g'] > 0 for c in cues), 'effects', f'gain {gain:.1f} dB')
