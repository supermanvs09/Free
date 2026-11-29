# Brand film

`public/video/deep-algorithms-film.mp4` (2:06, 1920×1080, 25 fps) is built from three files here:

| File | What |
|---|---|
| `edit.json` | The cut: which Mixkit clip plays from when to when, from which in-point, and the score. Gaps are the graphic scenes. |
| `film.html` | Every graphic in the film, as a pure function of time (`seek(t)`). Open it in a browser and add `#t=52` to see any moment. |
| `render.mjs` | Grades and cuts the footage, screenshots `film.html` frame by frame on a transparent page, lays it over the footage and mixes the score. |

## The story

The edit follows the grammar of enterprise security films (Cisco's Identity Intelligence film was the reference): graded live action with thin line graphics on top, kinetic words, and the platform drawn as one glowing frame.

1. 0:00 The new workforce: 82:1 machine identities per human, over a night city.
2. 0:08 How attackers get in, typed in brackets: stolen credentials, leaked API keys, rogue AI agents, mule accounts. "Attackers don't break in. They log in."
3. 0:31 People, machines and AI agents → access. Blind trust. Can it get in? Should it act?
4. 0:46 The two ends join in a glowing capsule that opens into the platform frame; the systems you already run fly in and become one identity graph.
5. 0:58 Continuous AI Security Posture Management: adapID AI, Zenstra AI, ICMS.
6. 1:06 Every identity, scored continuously (live action).
7. 1:16 A sign-in that passes, then a payment that is held (adapID).
8. 1:26 An agent's three calls: allowed, held for a person, blocked (Zenstra).
9. 1:35 Threat detection across people, machines and AI agents.
10. 1:43 Personal data, used only with purpose and consent (ICMS).
11. 1:48 Better visibility. Better decisions. Better proof. The name, then the logo on black.

## Render

```bash
# footage: the Mixkit clips in edit.json, saved as <id>.mp4 (720p or 1080p), e.g.
#   curl -o footage/42343.mp4 https://assets.mixkit.co/videos/42343/42343-1080.mp4
# music: the Mixkit track in edit.json, e.g.
#   curl -o music/614.mp3 https://assets.mixkit.co/music/614/614.mp3
FOOTAGE=tools/film/footage MUSIC=tools/film/music node tools/film/render.mjs base
node tools/film/render.mjs stills 3,40,52          # check single frames
node tools/film/render.mjs film                    # about 10 minutes
cp tools/film/out/deep-algorithms-film.mp4 public/video/
```

Set `CHROMIUM_PATH` if Playwright's own browser is not installed. `footage/`, `music/` and `out/` are not committed. Credits for every clip are in `public/video/CREDITS.md`; captions in `public/video/deep-algorithms-film.vtt` follow the same timings.
