# AI-SPM film, v4

| File | Length | Ends on |
|---|---|---|
| `ai-spm-v4-problems.mp4` / `-captioned.mp4` / `.vtt` | 1:49.6 | the Deep Algorithms logo alone, as the music resolves |
| `ai-spm-v4-answer.mp4` / `-captioned.mp4` / `.vtt` | 1:57.6 | "…keeps your security posture strong." (short fade) |

## What changed from v3

- **No "six gaps" recap.** The closing line and the counter are gone. The problems film now ends on the logo by itself. A liquid-glass version of the mark settles, slides left, and the wordmark wipes in beside it. The music's own resolve lands on the logo and rings out.
- **Behaviour problem, said more clearly.** It now takes two scenes:
  - *behave*: "Passwords and MFA prove who signed in. Not who is still there." A session track shows the green sign-in check. As the day goes on, the avatar riding the track turns into a dashed "?" while the session still says "trusted · valid 8 h".
  - *rhythm*: "Every person has a rhythm… Every service account has one too… No one watches that rhythm, so a hijacked session looks exactly like the real one." Two monitors (k.rao typing, svc-payments calling APIs) show live ripples for each key and call. The ripples turn from cyan to rose when a stranger takes over, but both pills keep saying "OK". The camera then dives into the pill for a match cut into RASP.
- **RASP problem, said more clearly.** "The banking app can't protect itself while it runs." The scene then shows three threats in turn: screen sharing (a scammer watches), a fake overlay stealing the PIN, and malware hooking the app. Finally the camera pushes into the badge, which still says "No threats detected".
- **Effects from ReactDrops.** The film uses two components: *Fluid Ripples* for the rhythm monitors and *Liquid Glass Logo* for the ending. Both are driven frame by frame, so renders are deterministic. They are bundled as `source/rd.js`. Their licence is in `source/REACTDROPS-LICENSE`, which allows use inside an end product like this film.

## Source

`source/` holds:

- the frames (`explainer.html`, plus `rd.js` and `mark.js`, the logo as a data URL);
- the script and the timelines for the two cuts;
- `score_p.py`, which beat-matches the music into the track's real ending;
- the voice and caption helpers.

To rebuild, use the pipeline in `website/tools/explainer`. Set `TLF` to the timeline and `END` to stop early. The renderer needs Chromium with SwiftShader WebGL (see `render.mjs`).
