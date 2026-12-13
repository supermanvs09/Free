# widen a narration line's melody around its own median pitch (Praat PSOLA), timing and timbre unchanged
import parselmouth, numpy as np
from parselmouth.praat import call
def expand(wav_in, wav_out, factor=1.3):
    snd = parselmouth.Sound(wav_in)
    man = call(snd, 'To Manipulation', 0.01, 75, 500)
    pt = call(man, 'Extract pitch tier')
    n = call(pt, 'Get number of points')
    if n:
        ts = [call(pt, 'Get time from index', i) for i in range(1, n + 1)]
        fs = np.array([call(pt, 'Get value at index', i) for i in range(1, n + 1)])
        med = np.median(fs); st = 12 * np.log2(fs / med); new = med * 2 ** (st * factor / 12)
        call(pt, 'Remove points between', 0, snd.duration)
        for t, f in zip(ts, new): call(pt, 'Add point', t, float(f))
        call([pt, man], 'Replace pitch tier')
    out = call(man, 'Get resynthesis (overlap-add)')
    out.save(wav_out, 'WAV')
