# AI-SPM film, v7 (full film)

| File | Length | Ends on |
|---|---|---|
| `ai-spm-v7-full.mp4` / `-captioned.mp4` / `.vtt` | 3:16.4 | "Secure every identity. Verify every intent." The Deep Algorithms logo appears as the music's own ending decays. |

## What changed from v6

- **ICMS is out. Identity fraud prevention (adapID) takes its place.**
  - v6 said: "ICMS maintains audit-ready evidence for RBI and SOC 2, available on demand."
  - v7 says: "adapID stops identity fraud too. Account takeover, scams and mule accounts are caught at every login and every payment, in under eighty milliseconds, before the money moves."
  - The claims are the ones the website already makes for adapID AI · Identity Fraud Prevention: account takeover, scams and mule accounts stopped before money moves, and a risk decision at every login and payment in under 80 ms.
- **The fifth product view is redrawn.** It used to be "ICMS · evidence": RBI and SOC 2 tabs, a controls table and an "Export for the auditor" button. Now it is "adapID · fraud prevention":
  - "Login" and "Payment" tabs light up on "every login" and "every payment".
  - A table of live decisions. Each case lands on its own word:
    - Account takeover: Step up.
    - Payment scam: Hold.
    - Mule account: Block.
    - App attack, caught by RASP (a fake overlay on the PIN screen): Block. This is the device security part of adapID that the RASP scene at 1:15 sets up.
    - A genuine login and payment: Allow.
  - A "Payment blocked" card for the ₹45,000 UPI payment to a mule account, with its four reasons and a mule risk of 91.
  - "Decided in 38 ms" pops on "under eighty milliseconds".
  - "₹45,000 never left the account" lands on "before the money moves".
  - The customers and amounts are the same illustrative cases the website's fraud pages use. They are not real customers or results.
  - The headline over the window now reads "Identity fraud, stopped before money moves." It used to read "Audit-ready evidence, available on demand." The sidebar icon for this view is now a card.
- **The 600 million scene is decluttered.**
  - The small attack orbs no longer sit on the "600 million+" headline. The key orb that overlapped it has moved, and the small orbs are spread over the open space.
  - The two attacks on the right now mirror the two on the left. Each orb sits flush with the outer edge of its label, the way the phishing orb and the agent tile do on the left, so both right-hand orbs line up in one column.
  - After the "agents hijacked" hit, the frame no longer shows two robots, and the label no longer sits on the phone. The agent orb flies into the invoice-agent tile and is absorbed. "Agents, hijacked by a prompt" then appears under the tile, fully on screen.
- **Length.** The new line is 4.95 s longer than the ICMS line, so everything after it moves 4.95 s later. The music is re-cut by `score.py`, so its ending still falls under the tagline.
- **Captions** are rebuilt from the new timeline. The new line's cues are timed by hand to the pauses in the voice.
- **Captioned copy, new layout.** The picture now runs the full width of the frame, with no navy padding at the sides or top. The caption sits in a navy band under it. The file is 1920×1200: the 1920×1080 picture plus a 120 px caption band.
- **Nothing else changes.** The other voice lines are the same recordings.

## Source

`source/` holds the frames (`explainer.html`, with `rd.js` and `mark.js`), the script, the timeline (`timeline-full.json`), the music edit (`score.py`), and the voice and caption helpers. Rebuild them with the pipeline in `website/tools/explainer`, with `TLF` set to `timeline-full.json` (see `render.mjs`).
