import json, soundfile as sf, numpy as np
from kokoro_onnx import Kokoro
k = Kokoro("kokoro-v1.0.onnx", "voices-v1.0.bin")
lines = json.load(open("script.json")); out = []
for key, text in lines:
    a, sr = k.create(text, voice="af_heart", speed=0.98, lang="en-us")
    sf.write(f"l-{key}.wav", a, sr); out.append([key, text, len(a) / sr])
    print(key, round(len(a) / sr, 2))
json.dump(out, open("durations.json", "w"), indent=1)
