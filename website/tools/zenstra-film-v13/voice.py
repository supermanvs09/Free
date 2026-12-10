# python3 voice.py [--all | key ...]   KOKORO=<folder with kokoro-v1.0.onnx, voices-v1.0.bin>  VO=<folder for the wavs>
# Narration: Kokoro af_heart, melody widened 1.15x, pronunciation fixed in the phonemes (PHFIX) (expand.py, Praat), broadcast polish, equal loudness per line.
# Writes timeline.json: each line's start/end and the pauses inside it (used to break the captions), and vo.wav.
import json, os, sys, subprocess, soundfile as sf, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from expand import expand
VO = os.environ.get('VO', '.'); KD = os.environ.get('KOKORO', '.')
LEAD = 2.8                                            # brand ident and music before the first word
GAP = {'open': 2.2, 'every': .9, 'isnt': 1.0, 'skip': .9, 'way': 1.3, 'loose': 1.1, 'whatif': .5, 'itcan': 1.6, 'intro': 2.6, 'discover': 1.4, 'identity': 1.3, 'hold': 1.4, 'intent': 1.3, 'record': 1.2, 'cloud': 1.3, 'close': 1.6}   # pause after a line
# espeak slips, fixed in the phonemes: "uh-JEN-tik" not "AY-jen-tik", no linking r in "tamper-evident", "mul-tee", I-S-O without dot pauses
PHFIX = [('eɪdʒˈɛntɪk', 'ɐdʒˈɛntɪk'), ('tˈæmpɚɹˈɛvɪdənt', 'tˈæmpɚ ˈɛvɪdənt'), ('mˈʌltaɪfˈæktɚ', 'mˈʌltifˈæktɚ'), ('ˈaɪ.ˈɛs.ˈoʊ.', 'ˌaɪˌɛsˈoʊ'), ('sᵻkjˈʊɹɹᵻɾi', 'sᵻkjˈʊɹᵻɾi')]
TAIL = 6.0                                            # end card
POLISH = 'highpass=f=70,equalizer=f=300:t=q:w=1:g=-2,equalizer=f=4500:t=q:w=1.2:g=1.5,deesser=i=0.35,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=150:makeup=1.5'
SR = 24000
sc = json.load(open(os.path.join(HERE, 'script.json'))); keys = [k for k, _ in sc]
todo = keys if '--all' in sys.argv else [a for a in sys.argv[1:] if a in keys]
if todo:
    from kokoro_onnx import Kokoro
    from kokoro_onnx.tokenizer import Tokenizer
    k = Kokoro(os.path.join(KD, 'kokoro-v1.0.onnx'), os.path.join(KD, 'voices-v1.0.bin')); tok = Tokenizer()
for key, text in sc:
    if key not in todo: continue
    say = text.replace('lakh', 'lahk').replace('SOC 2', 'sock two').replace('ISO 42001', 'I.S.O. forty-two thousand one')
    ph = tok.phonemize(say, 'en-us')
    for a_, b_ in PHFIX: ph = ph.replace(a_, b_)
    a, sr = k.create(ph, voice='af_heart', speed=1.0, lang='en-us', is_phonemes=True)
    raw, exp, pol = (os.path.join(VO, f'{p}-{key}.wav') for p in ('raw', 'exp', 'pol'))
    sf.write(raw, a, sr); expand(raw, exp, 1.15)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', exp, '-af', POLISH, '-ar', str(SR), '-ac', '1', pol], check=True)
    y, _ = sf.read(pol, dtype='float32')
    fr = np.lib.stride_tricks.sliding_window_view(y, 480)[::240]; r = np.sqrt((fr ** 2).mean(1)); y = np.clip(y * (0.1 / np.median(r[r > np.percentile(r, 40)])), -0.98, 0.98)
    f = int(.012 * SR); y[:f] *= np.linspace(0, 1, f); y[-3 * f:] *= np.linspace(1, 0, 3 * f)
    sf.write(os.path.join(VO, f'l-{key}.wav'), y, SR); print(key, round(len(y) / SR, 2))

def pauses(y):
    # midpoints of quiet stretches >= 120 ms inside the line (10 ms frames, 30 dB under the line's loud level)
    fr = np.lib.stride_tricks.sliding_window_view(y, 240)[::240]; db = 20 * np.log10(np.sqrt((fr ** 2).mean(1)) + 1e-9)
    q = db < np.percentile(db, 90) - 30; out, i = [], 0
    while i < len(q):
        if q[i]:
            j = i
            while j < len(q) and q[j]: j += 1
            if j - i >= 12 and i > 0 and j < len(q): out.append(round((i + j) / 2 * .01, 3))
            i = j
        else: i += 1
    return out

at, lines = LEAD, []
for key, text in sc:
    y, _ = sf.read(os.path.join(VO, f'l-{key}.wav'), dtype='float32'); d = len(y) / SR
    lines.append({'k': key, 'text': text, 'at': round(at, 2), 'end': round(at + d, 2), 'pauses': pauses(y)}); at = lines[-1]['end'] + GAP.get(key, .9)
T = round(lines[-1]['end'] + TAIL, 2); json.dump({'total': T, 'lines': lines}, open(os.path.join(HERE, 'timeline.json'), 'w'), indent=1)
vo = np.zeros(int(T * SR), np.float32)
for l in lines:
    w, _ = sf.read(os.path.join(VO, f"l-{l['k']}.wav"), dtype='float32'); s = int(l['at'] * SR); vo[s:s + len(w)] += w[:len(vo) - s]
sf.write(os.path.join(VO, 'vo.wav'), vo, SR); print('total', T)
