# Zenstra AI · film v3

A 2:31 product film. Every frame is a pure function of time (`window.seek(t)` in `film.html`).

- **Look:** a CSS-3D camera over brand-blue sets, built from real HTML panels and real app logos. The agent is the white robot from the first film, now rigged to walk, run, wave, give a thumbs-up and shake its head. There are no people in the film.
- **Brand:** the narration and titles say only "Zenstra AI". The Deep Algorithms lockup sits top-right throughout; at the end it leaves the corner and reappears in the centre.
- **Timing:** the narration (`timeline.json`) drives the timeline. Music is Mixkit track 570 started 45.6 s in, so its re-entry lands on "Introducing Zenstra AI". `beats.json` holds its beat grid in film time, and the cuts snap to it.

## Build

```sh
# voice (Kokoro, af_heart) -> vo/ ; writes timeline.json
VO=<dir> python3 voice.py --all
# frames + silent.mp4 + sfx.json + captions.vtt
OUT=<out> node render.mjs film          # or: stills 12 40.5 ... | range a b | vtt
# mix: voice, ducked score, effects; -14 LUFS
python3 mix.py <out> <vo.wav> <music 570.mp3> <mixkit sfx dir>
# web encode (< 50 MB)
ffmpeg -i <out>/zenstra-ai-v3.mp4 -c:v libx264 -b:v 2300k -maxrate 4M -bufsize 8M -pass 1 -an -f null /dev/null
ffmpeg -i <out>/zenstra-ai-v3.mp4 -c:v libx264 -b:v 2300k -maxrate 4M -bufsize 8M -pass 2 -c:a copy out/zenstra-ai-v3.mp4
```

## Rendering notes

- Each shot uses three stacked layers: floors (`bg`), beams and wires (`mid`), and objects (`el`). Floor planes share no depth sort with the panels, which stops them slicing through them.
- Floor and line pieces far from the camera are culled (`it.cull`). In Chromium, a plane that crosses behind the lens can blank whole panels.
