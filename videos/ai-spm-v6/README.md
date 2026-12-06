# AI-SPM film, v6 (full film)

| File | Length | Ends on |
|---|---|---|
| `ai-spm-v6-full.mp4` / `-captioned.mp4` / `.vtt` | 3:11.5 | "Secure every identity. Verify every intent." The Deep Algorithms logo appears as the music's own ending decays. |

## What changed from v5

- **The behavioural biometrics part is removed.** v5 ran it from 1:15 to 1:28. The scene is gone, and so is its line of narration: "Every person has a rhythm: how they type, swipe and hold the phone. Every service account has one too: what it calls, and when. No one watches that rhythm, so a hijacked session looks exactly like the real one."
  - The scene's pictures are gone: k.rao's phone with the typing, swipe and grip cards, and svc-payments' day of calls.
  - Its data and its sound effects are gone too.
- **A new cut into the RASP scene.** In v5, the camera dived from the biometrics scene into a green "Token trusted" pill. Now the scene before it does the diving:
  - The session scene ("Passwords and MFA prove who signed in. Not who is still there.") dives into its own green "Session trusted · valid 8 h" pill.
  - The page whites out behind the pill, with the same whoosh as before.
  - The pill's words clear just before the crossfade, so the two badges never show their text at the same time.
  - The film lands on the banking app's green "No threats detected" badge, and the RASP scene pulls back from it as before.
- **Shorter.** Everything after the cut moves 13.85 s earlier. There is a 1 s pause between "Not who is still there" and "And on the customer's phone".
- **Same voice and music.** The voice lines are the same recordings as v5. The music is re-cut by `score.py` to the new length, so its ending still falls under the tagline, and the button press still lands on the music's return.
- **Captions:** 54 cues, rebuilt from the new timeline. The captioned copy uses the same layout as v5: the picture at 90% on navy, with the caption under it in Inter.
- Nothing else changes: the problems, the answer, the RBI and SOC 2 line, and the ending.

## Source

`source/` holds the frames (`explainer.html`, with `rd.js` and `mark.js`), the script, the timeline (`timeline-full.json`), the music edit (`score.py`), and the voice and caption helpers. Rebuild them with the pipeline in `website/tools/explainer`, with `TLF` set to `timeline-full.json` (see `render.mjs`).
