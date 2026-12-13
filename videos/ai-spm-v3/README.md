# AI-SPM film, v3

| File | Length | Ends on |
|---|---|---|
| `ai-spm-v3-problems.mp4` / `-captioned.mp4` / `.vtt` | 1:39.6 | its own end card: logo, "Close every gap. Continuously.", deepalgorithms.io |
| `ai-spm-v3-answer.mp4` / `-captioned.mp4` / `.vtt` | 1:42.3 | "…keeps your security posture strong." (short fade) |

## What changed from v2

- **A real ending for the problems film.** New closing line: "Every one of these gaps is open right now. And an attacker only needs one." The six gaps from the film land one after another while a counter climbs. Each gap flags itself "Open". On "an attacker" the others step back. A red pointer hits "Sign-ins that look valid" on the word "one", and the camera dives in. The end card arrives on the music's own resolve and holds while the music rings out.
- **Music ending.** The music is no longer cut off. It is beat-matched into the track's last bars, so its final drum hit falls on "one" and its resolve (the drums stop) lands on the logo. The track's own decay then carries the end card. See `source/score_p.py`.
- **Behaviour scene.** The cards arrive on the first words, removing the empty 1.75 s frame. The camera now looks at one card at a time: k.rao while her rhythm turns into a stranger's, then svc-payments for the 02:14 spike. The line is now "Once a session starts…", which drops one of three "And…" openings in a row.
- **Into RASP: a match cut.** The camera dives into "Token still trusted", which dissolves into the phone's "No threats detected" in the same place. Then it pulls back to reveal the phone. This replaces a plain crossfade.

`source/`: this version's frames (`explainer.html`), script, timelines for the two cuts (`timeline-p.json`, `timeline-a.json`), and the music, voice and caption helpers. Rebuild with the pipeline in `website/tools/explainer`. Set `TLF` to the timeline and `END` to stop early (see `render.mjs`).
