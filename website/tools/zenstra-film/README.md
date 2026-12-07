# Zenstra AI · Deep Govern (2:54)

`public/video/zenstra-deep-govern.mp4`: the Zenstra product film, shown on the Zenstra page as a card (a silent cut loops; a click opens the film). Captions: `public/video/zenstra-deep-govern.vtt`. The idea, story and look: `STORY.md`.

Made the way the enterprise identity films we studied are made (Auth0's "Secure Production-Ready AI Agents" film and the animation in its AI identity page hero; Okta's ISPM film): a problem told in pictures, one line that turns it, the product named, then the product working through one named agent's day, chapter pills at the foot of the frame, and a close that names what changed. Every word, drawing and model is our own.

| File | What |
|---|---|
| `script.json` | The narration, one line per scene. Spelt for the voice where needed ("lahk" for lakh, "D P D P"); `captions.py` writes them properly. |
| `voice.py` | Voices the lines: Kokoro TTS (`kokoro-onnx`, Apache-2.0, voice `af_heart`), melody widened 1.3x with Praat (`../explainer/expand.py`), broadcast polish, equal loudness. Writes `timeline.json` and `vo.wav`. |
| `3d/world.py` | Blender (Cycles): the agent world. Glass systems on a dark floor, agents as points of light that multiply; one turns red and its red spreads. `GOVERNED=1` renders the calm closing shot. Writes `track.json` so the 2D labels follow the agents. |
| `3d/star.py` | Blender (Cycles): the Zenstra star in glass, four shards locking together, the core lighting on the name. |
| `film.html` | Every frame as a pure function of time, `seek(t)`: the 3D sequences as plates, the product scenes as motion graphics, `SFX()` the sound effects. |
| `render.mjs` | Screenshots each frame (Playwright), then mixes voice, score and effects. |
| `captions.py` | Writes the captions from the timeline. |

## Rebuild

```bash
VO=<dir> python3 voice.py --all                     # in the folder with the Kokoro model files
blender -b --python 3d/world.py -- <wA> 4 35.5 0.5 14                       # STEP=2: every other frame, blended in film.html
GOVERNED=1 STEP=2 blender -b --python 3d/world.py -- <wC> 154.56 166 0.5 14
blender -b --python 3d/star.py -- <star> .5 24
WORLD=<wA> STAR=<star> CLOSE=<wC> VO=<dir> MUSIC=<594.mp3> SFX_DIR=<mixkit sfx> node render.mjs film
python3 captions.py                                  # from the website folder
```

Credits: music "River Flow" by Eugenio Mininni (Mixkit Stock Music Free License); sound effects from Mixkit (Mixkit Sound Effects Free License); voice Kokoro (Apache-2.0); 3D Blender. Figure: Gartner press release, 25 June 2025 (over 40% of agentic AI projects canceled by the end of 2027).
