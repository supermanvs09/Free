# python3 mix.py <out_dir> <vo.wav> <bed.mp3> <sfx_dir>  -> <out_dir>/zenstra-deep-govern-v17.mp4
# Sound design, mixed in numpy so every move is exact:
#   bed   Mixkit "A New Life" (128 BPM), looped one phrase to fit; low end
#         thinned, low-passed under the question, re-opened on the brand; never gated; ducked under the voice.
#   sfx   soft keys, ticks, pops, clicks and one hit, at most one per role per 0.25 s, from sfx.json (written by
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
SR = 48000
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
# "A New Life" runs ~87 s of music; the film is ~108 s. Its beat enters at 24.68 s (bar = 1.875 s at 128 BPM).
# Film 0..J plays the track straight (the beat lands on the chaos list), then jumps back 16 bars (one phrase-aligned
# loop) so the full section carries through the end card; the track's own decay then plays out under the tail.
BAR, B0 = 1.875, 24.6828
J = B0 + 26 * BAR; BACK = 16 * BAR
src = load(bed_p)
i_j, i_b = int(J * SR), int((J - BACK) * SR)
X = int(.02 * SR); w = np.linspace(0, 1, X, dtype=np.float32)[:, None]
seam = src[i_j:i_j + X] * (1 - w) + src[i_b:i_b + X] * w           # 20 ms crossfade, no click at the loop
bed = fit(np.concatenate([src[:i_j], seam, src[i_b + X:]]))
# the track's intro is a slow fade-in (about -67 dB at 2 s, -45 dB at 22 s against -31 dB once the beat is in): lift it
# so the film never opens on bare voice, about 10 dB under the full section, reaching unity on the first beat
bed *= ramp([(0, 0), (.4, db(24)), (2.5, db(24)), (7.5, db(15)), (12.5, db(13)), (17.5, db(9)), (22.5, db(4)), (B0, 1), (total, 1)])
bed = sosfilt(butter(2, 35, 'hp', fs=SR, output='sos'), bed, axis=0)
low = sosfilt(butter(2, 140, 'lp', fs=SR, output='sos'), bed, axis=0)
bed = bed - .4 * low                        # thin the lows under the voice
dark = sosfilt(butter(2, 700, 'lp', fs=SR, output='sos'), bed, axis=0)
t_q = L['whatif']['at']; t_in = L['intro']['at'] - .45; t_end = L['end']['at'] - .45
# no dead stops any more: the question is carried by a low-pass dip that re-opens on the brand reveal
dk = ramp([(0, 0), (t_q - .3, 0), (t_q + .6, .85), (t_in - .05, .85), (t_in, 0), (total, 0)])
bed = dark * dk + bed * (1 - dk)
bed *= .7 * vref / rms(bed[int(25 * SR):int(70 * SR)])  # full section about -3 dB under speech before ducking
lift = ramp([(0, 1), (t_in, 1), (t_in + .01, 1.2), (t_in + 3, 1.0), (t_end, 1.0), (t_end + .5, 1.25), (total - 2.2, 1.25), (total, 0)])
bed *= lift

# duck under the voice: envelope with 25 ms attack, 400 ms release, down about 9 dB while speaking
e = np.abs(vo).max(1); env = np.zeros_like(e); a_, r_ = np.exp(-1 / (.025 * SR)), np.exp(-1 / (.4 * SR)); v = 0.0
for i in range(0, N, 48):                   # per millisecond is plenty
    x = e[i:i + 48].max(); v = a_ ** 48 * v + (1 - a_ ** 48) * x if x > v else r_ ** 48 * v; env[i:i + 48] = v
duck = 1 - (1 - db(-8)) * np.clip(env / (.35 * np.abs(vo).max()), 0, 1)
bed *= duck[:, None]

# ---- effects ----
PAL = {  # role: (file, level in dBFS at the peak). Only soft UI sounds survive; whooshes, cloth, paper and thuds are gone.
    'key': ('mixkit-1125.wav', -30), 'key2': ('mixkit-2542.wav', -31), 'tick': ('kenney-interface-tick_001.ogg', -25),
    'pop': ('mixkit-3124.wav', -26), 'click': ('mixkit-2997.wav', -24), 'hit': ('mixkit-2070.wav', -20)}
last = {}
def keep(c):   # one cue per role per 0.25 s at most; drop everything not in the palette
    if c['g'] <= 0 or c['id'] not in PAL or c['t'] - last.get(c['id'], -9) < .25: return False
    last[c['id']] = c['t']; return True
cues = [c for c in sorted(cues, key=lambda c: c['t']) if keep(c)]
cache = {}
fxb = np.zeros((N, 2), np.float32)
for c in cues:
    f, lvl = PAL[c['id']]
    if f not in cache:
        x = load(sfxd / f)[: int(1.2 * SR)]                       # nothing rings past ~1 s
        x *= np.linspace(1, 0, len(x))[:, None] ** 2 if len(x) > SR * .6 else 1
        x = x / (np.abs(x).max() + 1e-9); on = int(np.argmax(np.abs(x).max(1) > .3))   # where the transient is heard
        cache[f] = (x, on)
    x, on = cache[f]; x = x * db(lvl) * c['g'] * np.abs(vo).max() / db(-3)  # levels are relative to a voice peaking at -3 dBFS
    i = max(0, int(c['t'] * SR) - on); n = min(len(x), N - i)   # the transient, not the file start, lands on the event
    if n > 0: fxb[i:i + n] += x[:n]

mixd = vo + bed + fxb
if __import__('os').environ.get('STEMS'): np.save(out / 'stems.npy', np.stack([vo.mean(1), bed.mean(1), fxb.mean(1)]))   # for level checks
pre = out / 'premix.wav'; sf.write(pre, mixd, SR, subtype='PCM_24')
m = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(pre), '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
I = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', m)[-1]); gain = -14 - I
dst = out / 'zenstra-deep-govern-v17.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(out / 'silent.mp4'), '-i', str(pre), '-af',
                f'volume={gain:.2f}dB,alimiter=limit=0.84:attack=2:release=60:level=false', '-map', '0:v', '-map', '1:a',
                '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-shortest', str(dst)], check=True)
print(dst, sum(c['g'] > 0 for c in cues), 'effects', f'gain {gain:.1f} dB')
