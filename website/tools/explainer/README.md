# AI-SPM overview (2:06)

`public/video/ai-spm-overview.mp4`: an illustrated explainer of Continuous AI Security Posture Management, shown in the home page's AI-SPM band as a card: a silent cut (`public/video/ai-spm-teaser.mp4`, made by `render.mjs teaser`) loops in the box, and a click opens the full film. Captions: `public/video/ai-spm-overview.vtt`.

The structure follows the enterprise product explainer: the problem first (a flood of AI-driven attacks, every one after an identity, AI agents included), "the answer?", the product walk in one window with a cursor, the posture going from weak to strong, results, the line. Three colleagues open the film; one CISO, always in a cobalt jacket, carries the rest. The people are unDraw illustrations, recoloured and cropped by `art/build.cjs` (see `art/CREDITS.md`); the words, drawings and screens are our own.

| File | What |
|---|---|
| `script.json` | The narration, one line per scene. Acronyms are written the way the voice says them right: `AI` (spelled `A I` it says "uh-eye"), `adap I D`, `I C M S`. Check a new one with `Kokoro(...).tokenizer.phonemize(text, "en-us")`: AI must come out as eɪ aɪ. |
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
OUT=out VO=<folder with vo.wav> MUSIC=<464.mp3 crossfaded into itself so it outlasts the film, starting 2.8 s in: ffmpeg -i 464.mp3 -i 464.mp3 -filter_complex acrossfade=d=8 464x2.wav; ffmpeg -ss 2.8 -i 464x2.wav 464-film.wav> node tools/explainer/render.mjs film
```

Score: "Sci-Fi Score" by Arulo, Mixkit (https://mixkit.co/free-stock-music/, track 464), Mixkit Stock Music Free License. Chosen from twelve Mixkit tracks by mixing each under the narration with the film's ducking and measuring the voice against the music in the 1 to 4 kHz speech band: it keeps the voice at least 8 dB clear at the worst moment, where the others managed 5 dB or less. Started 2.8 s in so its first build lands on "an identity". Checked by speech recognition: with the product names given as context, every line transcribes exactly.
