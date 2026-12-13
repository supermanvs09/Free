# Slop audit of every page (checkpoint 2)

How: all 31 routes from `dist/sitemap.xml` were opened at 1440 x 900 and on an
iPhone 13, scrolled top to bottom, and every running animation and transition was
logged with its keyframes (script: `audit.cjs`, kept with the research data).
Each was checked against the rules in `notes.md` section 9. Static styles were
also checked for coloured glows, gradient text, large blurred layers and pill
eyebrows. Full-page screenshots were reviewed by eye.

## Counts (desktop; phone is within a few of these)

| Page group | Blur reveals | 3D tilt reveals | Decorative loops | Coloured glows | Blurred layers |
|---|---|---|---|---|---|
| Home | 7 | 0 | 4 | 13 | 6 |
| Product pages (adapID, NHI, Fraud, Zenstra, AD, ICMS/DPDPA) | 14–18 each | 0–4 | 0–4 | 0–11 | 11–12 |
| Solutions (BFSI, Healthcare, Government, Digital) | 6–10 | 0 | 0 | 0–1 | 6–8 |
| Why Deep Algorithms | 7 | 0 | 4 | 9 | 6 |
| Blogs (index + 12 posts) | 2 | 0 | 0 | 0–2 | 3 |
| PromptBreak, leaderboard | 0 | 0 | 0 | 0 | 0, but 6–7 pill eyebrows and blurred colour washes |
| Request demo, legal pages | 0 | 0 | 0–1 | 0 | 0 |

No gradient text anywhere (good).

## What is slop, where it comes from

**Motion (every page)**
1. Almost every heading, paragraph, stat and card arrives out of a blur: `.mo-pre.mo-up` (blur 4 px, `lib/motion.css`), `.reveal.blur-in` (8 px, `styles.css`), home titles in `scrollStory.js` (10 px blur + 60% rise per word), `sy-in`, `fh-in`, `mo-focus`.
2. 3D reveals: `.reveal-up` swings pictures in from `rotateX(16deg) scale(.96)`; `.stage3d` tilts pictures and pops layers out with a coloured glow.
3. Pictures animate in: `pic-in` (from 15% opacity, 70 px lower, scale .92), the home posture screen (scale .86), product visuals (scale .94). A full-page capture shows them half-faded.
4. Heroes fade and shrink as they leave (`hero-out`).
5. Cards lean towards the pointer (`bootTilt` in `pageMotion.js`).
6. Static 3D tilts on hero pictures (`.e-hero-vis.tilt`, `.e-scene-in`).
7. Decorative loops: bobbing chips (`pk-bob`, `ps-bob`, `fh-float`, `po-bob`), breathing halos (`ac-breathe`, `po-glow`, `po-halo`, `pt-ring`), a glowing pulse (`dc-blip`, `wb-hot`).

**Look**
1. The violet-to-orange "AI gradient" on the agent story cards (`.ags`, home and Zenstra).
2. The product card's isometric desk: purple slabs with stair-step extruded shadows, a pink glowing glass orb, glowing chips (`.pk-*` in `home/home.css`).
3. Blurred colour blobs: `cta-glow` under every closing call, `nm-glint`, radial glows inside `.island`.
4. Offset coloured shadows on product windows and chips (`.e-win`, `.e-chip`: a solid blue copy 7 px behind).
5. A glowing dot on the Why page timeline (`sy-dots`).
6. PromptBreak: a pill eyebrow over every section (`pb-chip`) and blurred violet/orange washes behind the panels.

**Not slop, keep**
- Masked word rise on page heroes (`mo-word`), short and once.
- Live product demos that loop (caret blink, scan line, risk rows sliding in, counters).
- The clip-path panel opening, the products panel growing to full width.
- One logo marquee and one team photo marquee.
- The PromptBreak doodles from the user's own concept.

## Plan
- Pass A, motion, sitewide: no blur, no 3D, no scaling on reveals; one easing; text rises 14–24 px once; pictures stay still; no hero fade; no card tilt; flat hero pictures; remove decorative loops.
- Pass B, look: replace the AI gradient with the brand navy, rebuild the product desk without glow or purple, remove blur blobs and offset shadows.
- Pass C, PromptBreak: plain text labels instead of pill eyebrows, calm surfaces, keep the doodles.
- Verify each pass with screenshots at both sizes and the end-to-end tests, and commit after each.

## Result after passes A, B and C (same script, all 31 routes, desktop)

| Measure | Before | After |
|---|---|---|
| Reveals out of a blur | 162 | 0 |
| 3D tilt reveals | 10 | 0 |
| Large blurred layers | 146 | 3 (frosted glass behind text on photos) |
| Pill eyebrows | 13 | 0 |
| Coloured glows | 59 | 27 (mostly soft dark drop shadows; the detector counts any shadow with a blue tint) |
| Looping animations | 17 | 11 (marquees, a typing caret, live product demos) |
| Doodle pop-ins on PromptBreak | 7 | 7 (kept: from the owner's own concept) |

End-to-end tests: 155 passed, 10 skipped.
