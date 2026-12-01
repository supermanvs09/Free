# Edits the score to the film (the cut length follows the film's length): python3 score.py <634.mp3> <out.wav>
# "Your Breath" by Eugenio Mininni (Mixkit track 634, Mixkit Stock Music Free License).
# The track's breakdown (80-88 s) is placed so the music thins under the last of the problems and "the answer?",
# and returns in full on the button press; bars are cut from the middle, on the beat, so the track's own ending
# begins under the tagline and decays with the logo.
import sys, json, numpy as np, librosa, soundfile as sf
src, out = sys.argv[1], sys.argv[2]
TL = json.load(open(__file__.rsplit('/', 1)[0] + '/timeline.json'))
y, sr = librosa.load(src, sr=48000, mono=False)
_, beats = librosa.beat.beat_track(y=librosa.to_mono(y), sr=sr, units='time')
press = [l for l in TL['lines'] if l['k'] == 'solution'][0]['at'] + .4         # the button press, in film time
off = 88.0 - press                                                              # track time 88 s (the return) lands on the press
# cut whole 4-bar phrases (16 beats) from the middle so the track's own ending (it starts at 204 s) begins about 9 s before the film ends
b1 = int(np.argmin(np.abs(beats - 130.6)))
want = 204.0 - off - (TL['total'] - 9.0); phrase = 16 * float(np.median(np.diff(beats)))
b2 = b1 + 16 * max(1, round(want / phrase))
c1, c2 = beats[b1], beats[b2]
xf = int(.04 * sr); i1, i2 = int(c1 * sr), int(c2 * sr)
a, b = y[:, :i1 + xf], y[:, i2:]
ramp = np.sqrt(np.linspace(0, 1, xf))
a[:, -xf:] = a[:, -xf:] * ramp[::-1] + b[:, :xf] * ramp                         # equal-power join on the beat
edit = np.concatenate([a, b[:, xf:]], axis=1)
start = int(off * sr); T = TL['total']
film = edit[:, start:start + int(T * sr)]
if film.shape[1] < int(T * sr): film = np.pad(film, ((0, 0), (0, int(T * sr) - film.shape[1])))
sf.write(out, film.T, sr)
print(f'starts {off:.2f}s into the track; cut {c1:.2f}-{c2:.2f}s ({c2 - c1:.2f}s); the ending (track 204 s) lands at film {204 - off - (c2 - c1):.1f}s of {T:.1f}s')
