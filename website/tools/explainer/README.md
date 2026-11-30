# AI-SPM overview (1:48)

`public/video/ai-spm-overview.mp4`: an illustrated explainer of Continuous AI Security Posture Management, played from "Watch the overview" in the home page's AI-SPM band. Captions: `public/video/ai-spm-overview.vtt`.

The structure follows the enterprise product explainer (problem, "the answer?", the product walk, results, the line). The words, drawings and screens are our own.

| File | What |
|---|---|
| `script.json` | The narration, one line per scene. Acronyms are spelled out (`A I`, `adap I D`, `I C M S`) so the voice says them right. |
| `tts.py` | Speaks each line with Kokoro TTS (`kokoro-onnx`, Apache-2.0; voice `af_heart`) and writes `l-<scene>.wav` and `durations.json`. |
| `timeline.json` | When each line plays (from the durations plus the pauses between acts). The scenes are timed from it. |
| `explainer.html` | Every frame as a pure function of time, `seek(t)`. Open it with `#t=50` after setting `window.TL`. |
| `render.mjs` | Screenshots each frame, then mixes the narration, the score (ducked under the voice) and a click on "the answer". |

## Rebuild

```bash
pip install kokoro-onnx soundfile
# model files: kokoro-v1.0.onnx and voices-v1.0.bin from github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0)
python3 tts.py                       # in a folder holding script.json and the model files
# build timeline.json and vo.wav from durations.json (pauses between acts as in timeline.json)
OUT=out VO=<folder with vo.wav> MUSIC=<mixkit 480.mp3> node tools/explainer/render.mjs film
```

Score: "Curiosity", Mixkit (https://mixkit.co/free-stock-music/, track 480), Mixkit Stock Music Free License. Checked by speech recognition: with the product names given as context, every line transcribes exactly.
