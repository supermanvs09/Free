import json, sys, numpy as np, soundfile as sf
t = json.load(open(sys.argv[1])); vo = np.zeros(int(t['total'] * 24000) + 24000, np.float32)
for l in t['lines']:
    if l['at'] >= t['total'] or not l['text']: continue
    w, _ = sf.read(f"models/l-{l['k']}.wav", dtype='float32'); st = int(l['at'] * 24000); seg = vo[st:st + len(w)]; seg += w[:len(seg)]
import os; os.makedirs(sys.argv[2], exist_ok=True); sf.write(sys.argv[2] + '/vo.wav', vo[:int(t['total'] * 24000)], 24000)
