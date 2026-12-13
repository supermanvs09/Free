# Problems-only cut: the v2 score until after the track's return, then a beat-matched jump into the track's last bars,
# so its own resolve (the drums stop, track 200.03 s) lands on the logo. Equal-power 40 ms join on the beat.
import sys, numpy as np, librosa, soundfile as sf
score, src, out, target, total = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]), float(sys.argv[5])
y, sr = librosa.load(src, sr=48000, mono=False); s, sr2 = sf.read(score, dtype='float32'); s = s.T
_, tb = librosa.beat.beat_track(y=librosa.to_mono(y), sr=sr, units='time')
_, fb = librosa.beat.beat_track(y=librosa.to_mono(s), sr=sr, units='time')
ie = int(np.argmin(abs(tb - 200.03))); END = tb[ie]
best = None
for F in fb[(fb >= float(sys.argv[6])) & (fb < float(sys.argv[7]))]:
    tr = F - 1.85; ir = int(np.argmin(abs(tb - tr)))           # the track beat playing at film F
    for j in range(ie - 16, ie - 3):
        if (j - ir) % 4: continue
        logo = F + END - tb[j]
        if best is None or abs(logo - target) < abs(best[0] - target): best = (logo, F, tb[j])
logo, F, S = best
xf = int(.04 * sr); i1, i2 = int(F * sr), int(S * sr)
a = s[:, :i1 + xf].copy(); b = y[:, i2:]
r = np.sqrt(np.linspace(0, 1, xf)); a[:, -xf:] = a[:, -xf:] * r[::-1] + b[:, :xf] * r
e = np.concatenate([a, b[:, xf:]], 1)[:, :int(total * sr)]
sf.write(out, e.T, sr); print(f'jump at film {F:.2f}s to track {S:.2f}s; the resolve lands at film {logo:.2f}s')
