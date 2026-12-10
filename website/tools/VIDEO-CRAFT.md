# Video craft notes for the Zenstra films

What I learned from studying reference product films frame by frame, and what it means for our `film.html` pipeline.
I studied the films with 4–10 fps contact sheets and ffmpeg scene-cut detection (`select='gt(scene,0.2)'`).

## References studied (downloaded from each company's own site CDN)

| Film | Length | Hard cuts | What it teaches |
|---|---|---|---|
| Framer AI site film (framer.com) | 21.0 s | 3 (1.2, 5.8, 17.2 s) | One glowing hero object on black. Shapes morph instead of cutting. Punch-in close-up on the action. |
| Notion Agent (notion.com/product/ai) | 10.7 s | 0 | One continuous take. A branded colour mat frames the UI. Content streams in top to bottom. |
| Claude enterprise b-roll (claude.com) | 15.0 s | 3, about every 4 s | Every shot has a slow push-in. Screen content stays readable. |
| AirPods Pro touch loop (apple.com) | 4.5 s | 0 | One gesture, one idea, loopable. A translucent circle is the only graphic. |
| Wiz customer story (wiz.io) | 28–31 s, vertical | Angle jump-cuts | Captions of 2–5 words, phrased exactly as spoken. Cut wide/close to hide edits. |

Okta's Vidyard file was refused (403). I did not work around it.

## The rules, ranked by how much they would change our film

1. **One hero at a time.**
   - Framer never shows two things competing. The prompt box sits centred in a black void, and everything else is darkness or glow.
   - Our scenes often run three or four elements at once: cards, chips, a beam, a label.
   - The fix: each beat gets one subject; the rest dims to around 30% or leaves the frame.
2. **Morph, don't cut.**
   - In Framer the prompt box *becomes* code, the code becomes a card wheel, the wheel becomes particles, and the particles become a table.
   - The box outline and glow persist across each change, so the eye never has to re-find the subject.
   - Only 3 hard cuts in 21 s.
   - Our analogue: the action card should *become* the grant chip, which *becomes* the decision record. Don't fade one out and the next in.
3. **Punch-in on the action, then cut back.**
   - At 1.2 s Framer cuts to roughly a 3x close-up of the text being typed, holds 0.8 s, then cuts back wide.
   - The camera drifts sideways with the caret, so the cut lands *mid-action*: cutting on action.
   - This gives scale contrast for free.
   - Our analogue: the "$18,400 held" moment and the hash-chain link deserve a 0.6–0.9 s punch-in.
4. **Glow is the brand signature, used once per frame.**
   - Framer's only light source is the hero's border glow.
   - Our film adds glow to stars, beams, chips and words at once, so none of it reads as special.
5. **Every shot moves, slowly.**
   - The Claude b-roll has a 2–5% push-in on every shot, even static ones.
   - A dead-still frame reads as a slide. We already do `heroAt` drift; make it universal: about 3% over the shot, ease in-out.
6. **Status micro-line.**
   - Framer puts a small grey "Thinking…" under the box.
   - That is cheaper than a new card for showing system state ("Evaluating intent…", "Held for approval").
7. **Typing as proof of reality.**
   - Notion and Framer both open on a prompt being typed: about 12–15 characters per second, caret visible, no sound except key ticks.
   - It tells the viewer "this is the real product" without a dashboard.
   - That makes it a good substitute for the dashboard frames removed in v11.
8. **One idea per clip.**
   - Apple's loop is 4.5 s for one gesture.
   - If a beat needs two sentences of voice-over to explain, it is two beats.
9. **Captions phrased as spoken, in 2–5 word chunks** (Wiz).
   - Our VTT is sentence-length. For social cuts, re-chunk it.

## Motion and timing numbers (from the earlier research plus these films)

- **UI element transitions:** 180–260 ms. Ease-out to enter, ease-in to exit.
- **Overshoot:** small, at most 4–6% scale.
- **Stagger between siblings:** 40–80 ms. The primary element moves first.
- **Shot or state holds:** 1.5–3 s for product beats; about 4 s for live-action b-roll.
- **Kinetic type:** about 1 s per 2–3 words. Per-word reveals beat per-letter. On-screen words summarise; they don't duplicate the voice-over.
- **Motion blur:** 180° shutter (we do this with `SUB=2` plus `tmix`). Since v10.
- **Sound:**
  - The transient of a hit lands on the frame where motion *ends or reverses*, not where it starts.
  - A riser leads into it.
  - Layer a whoosh and an impact.
  - Silence before the key line is a tool.
- **Cuts:**
  - **J/L cuts:** the voice-over starts before or after the picture changes. Our v11 handovers now overlap by 1 s, which is the visual version of this.
  - **Match cut:** shape or position continuity.
  - **Cut on action:** the movement continues across the cut.
  - **Whip:** a fast blur that hides the join.

## Open-source tools worth knowing

| Tool | What it is | Fit for us |
|---|---|---|
| [Remotion](https://www.remotion.dev/) | React to video, frame-exact, source-available (company licence needed above a size threshold) | Same model as our `seek(t)` HTML; worth it only if the film grows into many variants |
| [Motion Canvas](https://motioncanvas.io/) | TypeScript, MIT, generator-based timelines, built-in editor | Good for explainer diagrams; would mean rewriting our scenes |
| [Revideo](https://github.com/redotvideo/revideo) | Motion Canvas fork, MIT, headless rendering API | Programmatic variants (per-customer films) |
| [Manim](https://www.manim.community/) | Python, MIT, maths animation | Not our look |
| ffmpeg `scene`, `tile`, `tmix`, `loudnorm` | Analysis, sheets, blur, loudness | Already in our pipeline |

**Recommendation: keep the current HTML-plus-Playwright pipeline.**
- It already gives frame-exact seeking, motion blur and a scripted voice-over.
- What is missing is direction (rules 1–4), not tooling.

## Next version, applying this (not yet built)

1. Open on a prompt being typed into a glowing input ("Refund this customer $18,400"). This is the Framer/Notion opening, and it replaces dashboards as the proof of a real product.
2. Make the action card → grant chip → held badge → record block one morphing object across the middle act.
3. Add punch-ins at "held for approval" and the hash link (0.8 s each, cut on action).
4. One glow per frame. Dim the supporting elements to 30%.
5. Add a 3% slow push on every scene that lacks one.
