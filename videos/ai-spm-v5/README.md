# AI-SPM film, v5 (full film)

| File | Length | Ends on |
|---|---|---|
| `ai-spm-v5-full.mp4` / `-captioned.mp4` / `.vtt` | 3:25.3 | "Secure every identity. Verify every intent." The Deep Algorithms logo appears as the music's own ending decays. |

This is the whole film, from the problems through the answer to the end card. The separate problems cut is no longer made.

## What changed from v4

- **Behavioural biometrics, redrawn as vendors show it.** The ripple monitors are gone. This version follows the conventions that BioCatch, Callsign, TypingDNA, SEON and IBM use to explain the idea. The narration is unchanged.
  - **"how they type, swipe and hold the phone."** k.rao's phone is shown, with three signal cards read from it:
    - **Typing rhythm:** each key is a bar. Its width is how long the key was held, and the space between bars is the gap between keys.
    - **Swipe:** the path of her finger, with dots that grow with pressure.
    - **Grip:** a gauge showing the angle she holds the phone at, against her usual range.
  - **"what it calls, and when."** svc-payments plays out one day. Calls per hour rise inside office hours (09:00–18:00). The three endpoints it calls each appear with their daily rate.
  - **"No one watches that rhythm, so a hijacked session looks exactly like the real one."** Someone else takes both sessions. Their live pattern is drawn in red under her blue baseline:
    - a pasted payee, then keys at an even, machine-like pace;
    - a ruler-straight swipe;
    - a phone lying flat and not moving;
    - a burst of 4,812 calls at 02:14 to `s3://kyc-docs`, an endpoint it has never called.

    Both sessions still read "trusted". The camera then dives into the pill for the match cut into RASP.
- **No DPDP Act.** The ICMS line is now "ICMS maintains audit-ready evidence for RBI and SOC 2, available on demand." The voice is regenerated, and the tabs and evidence packs show only RBI and SOC 2. Everything after that line moves 1.4 s earlier, and the music is re-edited, so its ending still falls under the tagline.

## Source

`source/` holds:

- the frames: `explainer.html`, with `rd.js` and `mark.js`;
- the script and timeline;
- the music edit (`score.py`);
- the voice and caption helpers.

To rebuild, use the pipeline in `website/tools/explainer`, with `TLF` set to `timeline-full.json` (see `render.mjs`).
