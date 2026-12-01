# AI-SPM overview (2:42)

`public/video/ai-spm-overview.mp4`: an illustrated explainer of Continuous AI Security Posture Management, shown in the home page's AI-SPM band as a card: a silent cut (`public/video/ai-spm-teaser.mp4`, made by `render.mjs teaser`) loops in the box, and a click opens the full film. Captions: `public/video/ai-spm-overview.vtt`.

The structure follows the enterprise product explainer: the problem first (a flood of AI-driven attacks, every one after an identity, AI agents included), "the answer?", the product walk in one window with a cursor, the posture going from weak to strong, results, the line. Three colleagues open the film; one CISO, always in a cobalt jacket, carries the rest. The people are unDraw illustrations, recoloured and cropped by `art/build.cjs` (see `art/CREDITS.md`); the words, drawings and screens are our own.

| File | What |
|---|---|
| `script.json` | The narration, one line per scene. Acronyms are written the way the voice says them right: `AI` (spelled `A I` it says "uh-eye"), `adap I D`, `I C M S`. Check a new one with `Kokoro(...).tokenizer.phonemize(text, "en-us")`: AI must come out as eɪ aɪ. |
| `tts.py` | Voices the lines (`python3 tts.py --all`, or `key=text` for one): Kokoro TTS (`kokoro-onnx`, Apache-2.0; voice `af_heart`, speed 0.96), the melody widened 1.3x with Praat (`expand.py`, `praat-parselmouth`) so it moves like a human narrator's (3.7 semitones of pitch variation against 3.5 to 4.5 for Okta's narrators; 2.9 before), then a broadcast polish (low-cut, mud dip, presence, de-ess, gentle compression) and equal loudness per line. Keeps the pauses between lines; writes `timeline.json` and `vo.wav`. |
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
OUT=out VO=<folder with vo.wav> MUSIC=<464-film.wav: 464.mp3 crossfaded into itself and started 2.8 s in> MUSIC2=<175.mp3> SFX_DIR=<folder of Mixkit sound effects named <id>.mp3, the ids SFX() lists> node tools/explainer/render.mjs film
node tools/explainer/render.mjs mix   # the sound only, onto the last out/silent.mp4, for tuning the mix
```

Sound, measured against Okta's ISPM and Identity Threat Protection films (their soundtracks recorded from the public player and analysed: voice level, the music bed between words, effect peaks):

- Music: "Sci-Fi Score" by Arulo (Mixkit track 464) for the problem, crossfading on the button press to the brighter "Digital Clouds" by Alejandro Magaña (Mixkit track 175). Mixkit Stock Music Free License. Okta's music sits a steady 6.3 dB under the voice; ours sits 6.1 dB (problem) and 5.3 dB (solution) under it, with gentle ducking (ratio 2.5, 0.9 s release) instead of a pump.
- Sound effects: Mixkit free sound effects (Mixkit Sound Effects Free License), placed by `SFX()` in explainer.html from the timeline: a sweep on each scene, a light pop on chips and bubbles, an impact on each attack, an alarm tone when her display turns red, a switch tap and sparkle on the button, a whoosh impact on the name, clicks on the cursor, a confirmation on each check, typing under the opening, tones on the logo. Their peaks reach about the voice's level, as Okta's do.
- Figures: IBM Cost of a Data Breach Report 2026 (₹25.5 crore, India), Microsoft Digital Defense Report 2024 (600 million identity attacks a day), Sophos State of Identity Security 2026 (71%).
