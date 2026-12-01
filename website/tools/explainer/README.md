# AI-SPM overview (2:05)

`public/video/ai-spm-overview.mp4`: an illustrated explainer of Continuous AI Security Posture Management, shown in the home page's AI-SPM band as a card: a silent cut (`public/video/ai-spm-teaser.mp4`, made by `render.mjs teaser`) loops in the box, and a click opens the full film. Captions: `public/video/ai-spm-overview.vtt`.

The structure follows the enterprise product explainer: the problem first (a flood of AI-driven attacks, every one after an identity, AI agents included), "the answer?", the product walk in one window with a cursor, the posture going from weak to strong, results, the line. Three colleagues open the film; one CISO, always in a cobalt jacket, carries the rest. The people are unDraw illustrations, recoloured and cropped by `art/build.cjs` (see `art/CREDITS.md`); the words, drawings and screens are our own.

| File | What |
|---|---|
| `script.json` | The narration, one line per scene. Acronyms are spelled out (`A I`, `adap I D`, `I C M S`) so the voice says them right. |
| `tts.py` | Speaks each line with Kokoro TTS (`kokoro-onnx`, Apache-2.0; voice `af_heart`) and writes `l-<scene>.wav` and `durations.json`. |
| `timeline.json` | When each line plays (from the durations plus the pauses between acts). The scenes are timed from it. |
| `art/` | The people: unDraw SVGs cut down, cropped and recoloured by `build.cjs` (needs the `undraw-svg` package unpacked; the path is at its top). |
| `explainer.html` | Every frame as a pure function of time, `seek(t)`. Open it with `#t=50` after setting `window.TL`. |
| `captions.py` | Writes the captions (`public/video/ai-spm-overview.vtt`) from the timeline, one cue per sentence. |
| `render.mjs` | Screenshots each frame, then mixes the narration, the score (ducked under the voice) and a click on "the answer". `teaser` cuts the silent loop for the home card. |

## Rebuild

```bash
pip install kokoro-onnx soundfile
# model files: kokoro-v1.0.onnx and voices-v1.0.bin from github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0)
python3 tts.py                       # in a folder holding script.json and the model files
# build timeline.json and vo.wav from durations.json (pauses between acts as in timeline.json)
OUT=out VO=<folder with vo.wav> MUSIC=<480.mp3 crossfaded into itself, so it outlasts the film: ffmpeg -i 480.mp3 -i 480.mp3 -filter_complex acrossfade=d=8 480x2.wav> node tools/explainer/render.mjs film
```

Score: "Curiosity", Mixkit (https://mixkit.co/free-stock-music/, track 480), Mixkit Stock Music Free License. Checked by speech recognition: with the product names given as context, every line transcribes exactly.
