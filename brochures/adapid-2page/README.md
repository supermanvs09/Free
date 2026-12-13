# adapID AI: 2-page enterprise brochure

Two versions are in development: **A · Swiss Editorial** (`v1-editorial`) and **C · Cobalt Block** (`v3-cobalt`). Version B (`_archive/v2-datasheet`) was not chosen and is kept for reference only. Each version is two A4 pages and contains no photographs of people.

| Version | Look | Signature elements |
|---|---|---|
| **A · Swiss Editorial** | White page on a 12-column grid, very large numerals, hairline rules | Faint grid guides behind the hero, the cobalt shield-and-lock square, numbered sections 01–08, a black outcomes band, a cobalt CTA with a QR code |
| **C · Cobalt Block** | Full-height cobalt panel on the left, white content area | The real adapID *Identity posture · Overview* screen floating across the panel edge, with numbered callouts (1–3) and a legend; a 3-step "how it works"; "Built for" role cards; a cobalt CTA with a QR code |

Outputs:
- `adapID-brochure-v1-editorial.pdf` and `adapID-brochure-v3-cobalt.pdf`: print-ready A4.
- `preview/*.png`: page previews at 2×.

## Assets
- **Deep Algorithms lockup** and **adapID shield**: `shared/img/`, from branch `ccr-11d732f3-d23k1f`.
- **Product screen** (`shared/img/adapid-overview.webp`, 2640×1590): the `CirmOverview` dashboard component from the website (`website/src/components/showcase.jsx` on `ccr-11d732f3-d23k1f`). It was rendered on its own at 3× with the photograph removed, so it prints sharp (≈440 dpi at the printed width). Re-capture it if the website's dashboard changes.
- **QR code** (`shared/img/qr-demo.svg`): encodes `https://deepalgorithms.io/request-demo`, and was verified by decoding the rendered pages.
- **Integration logos**: from `simple-icons`, or drawn as simple marks.

## Copy rules
- NHI Security is described without tying it to one cloud: "cloud account", "real activity", "code repositories". AWS appears only in the "Works with" logo row.
- The document never calls itself a "product brochure".
- Stats and their sources:
  - ₹25.5 Cr: IBM Cost of a Data Breach Report 2026.
  - 71% of organizations suffered an identity-related breach in the past year: Sophos State of Identity Security 2026. This is the same figure used in the website film.
  - 82:1: CyberArk Identity Security Landscape 2025.
- Product screens and risk values are labelled as sample data.

## Build
```bash
node build.cjs                # every v* folder, or: node build.cjs v3-cobalt
```

## Logo rule
The Deep Algorithms logo is always printed in its original colours. On cobalt backgrounds it sits on a white plate (`.logo-plate`); it is never recoloured with a filter.

## Story and proof (round 4)
- **"The same stolen password. Two endings."** replaces "One score. One action." on page 2 of both versions. The timeline and the "47 days" / "2 minutes" outcomes come from the adapID page on the website (`IdentityTimelines` in `website/src/components/Changes.jsx`). As on the website, it is labelled as an illustration with sample times.
- **"Trusted by banks, government and enterprises across India"** uses the same wording and logos as the website homepage (`shared/img/logos/`, copied from `website/public/img/logos/`). The wording does not claim these organisations use adapID specifically.

## Page 2 (round 5): attack path · detection · response
Page 2 of both versions follows how Okta's ITDR and ISPM datasheets present the product (see `research/brochure/COMPETITOR-BROCHURES.md`, round 5): the identity attack path with the adapID fix under each link, "adapID detects threats like", and the response actions. The shared copy lives in one place, so both versions say the same thing.

### Round 6
- Page 2, section 05: the generic "detects threats like" grid is replaced by **latest token breaches**: SAP (Nov 2026, reported), Klue (Jun 2026), Vercel (Apr 2026) and Salesloft Drift (Aug 2025). Each card shows the gap, the adapID control, and the MITRE ATT&CK ID. Recheck the SAP facts before each print run.
- The sources and the no-prevention-claim disclaimer are in the page 2 footnote.
- Response is now a compact single row.

### Round 7: v4-final (the chosen combination)
- `v4-final/` uses page 1 from Editorial (v1) and page 2 from Cobalt (v3). Each page's CSS is nested under a wrapper (`.pA` and `.pB`) so the two design systems cannot clash.
- Page 1 now uses the same visual language as page 2:
  - rounded cobalt hero tile with rings
  - stats in a tint panel
  - CIRM as a cobalt card and NHI as a tint card
  - rounded "Trusted by" band
- Page 2: the Breaches and Response sections are replaced by one **Core capabilities** section. It has two columns, ISPM (find and fix) and ITDR (detect and stop), with six capabilities each. The structure follows Okta's Identity Threat Protection and ISPM product pages; the copy is our own.
- v1-editorial and v3-cobalt are kept as references.

### Round 8: v5-midnight (current)
- **Theme: Midnight + Cobalt.**
  - Midnight navy `#0a1428` for the cover and the call to action.
  - Cobalt `#2f6fec` is the only accent.
  - Sky `#74a3ff` is used for emphasis on dark backgrounds.
  - Red only for the attacker; green only for "Protected".
  - No purple or teal, and no serif fonts.
  - This replaces the indigo, teal and serif theme of the older DAS brochure, but keeps that brochure's simple structure.
- **Page 1:** a dark cover page.
  - Headline: "Every identity. Continuously verified."
  - Chips for the identity types and categories.
  - Stat cards in "The gap".
  - The two products as cards.
  - A single row of customer logos and the certifications.
  - The Deep Algorithms logo stays on a white plate, with its original colours.
- **Page 2:** the Deployment section is removed. The call to action is now midnight to match the cover.

### Round 9: v6-simple (current)
- **Logos are used as the brand uses them.** On dark backgrounds we use the official inverse Deep Algorithms lockup, as the website header does, instead of a white plate. The real adapID mark is paired with "adapID AI", as the website's ProductMark does. The hand-drawn shield is gone.
- **Copy follows Okta's pattern:**
  - a 6–8 word headline led by a verb ("See every identity. Stop every takeover.")
  - a single subhead of about 15 words
  - 3 items per section, with lines of about 10–12 words
- **"Two products" is removed.** Page 1 now shows 3 stats and 3 "What adapID does" cards.
- **Page 2:**
  - The attack path is cut to 2–3 words per card.
  - The ISPM and ITDR capabilities are cut to 3 each, with verb-first headings.
  - The "About" line no longer mentions AI agents.
- **Round 10:**
  - New headline: "Secure every identity, in every session." "Every identity" stands for posture (ISPM); "every session" stands for threat response (ITDR).
  - Added a security illustration at the top right of the cover. It shows a shield with a check mark and four identity nodes (person, key, cloud, session). One session node is marked red with the label "Session hijack blocked".
  - The illustration uses a check-mark shield, not a lock, so it cannot be mistaken for the adapID logo.

### Round 11: v7-final (current)
- **Page 1 theme is cobalt only,** following v3. The full cobalt gradient page has a white header band, so the full-colour Deep Algorithms logo sits on its own white background. The adapID mark sits beside the "adapID AI" name.
- **Page 1 content:**
  - The illustration is replaced by the real adapID overview screen (sample data), faded into the page.
  - "The gap" uses the core idea of the old DAS brochure: "Verified once at login. Trusted after that. That trust is what attackers use."
  - 3 sourced stats and the customer logos.
- **Page 2:**
  - The earlier attack path is restored as it was, with the header paragraph and full card wording.
  - Capabilities now carry Human / NHI coverage tags. This replaces the old DAS brochure's coverage table.
  - The CTA is cobalt, and the logo sits on a white band at the bottom.

### Round 12
- **Page 2, both versions:**
  - The sources line is removed from the footer. Each stat on page 1 already names its source.
  - The footer keeps the copyright line and the note that third-party names and logos indicate integrations.
  - Even vertical rhythm, with about 10 mm between sections. The integrations row is centred between the capabilities and the CTA, and the CTA content is centred in its panel.
  - Each capability description fits on one line, so the ISPM and ITDR panels balance.
  - The Human / NHI tags are removed.
- **New `v7-shield`:** the same as v7-final but with no dashboard.
  - A white glass shield-and-lock emblem sits at the top right.
  - Three cards based on the old DAS brochure's "broken by design" points: Static credentials, Login equals trust, Drift goes unseen.

### Round 13
- **Core capabilities are now one panel instead of two ISPM/ITDR boxes.** This follows the old DAS brochure's positioning: "unifies ISPM and ITDR into a single behavioural layer".
  - **Behavioural Genome** leads as "the engine".
  - Six capabilities around it, each with a verb-first heading: Discover every identity, Close posture gaps, Detect from day one, Catch session takeover, See the blast radius, Respond automatically.
  - Day-one detection and blast radius / risk propagation come from the old brochure.
  - Applied to v7-final and v7-shield.
- **New `v8-brand`:** v7-final with a theme taken from the logos.
  - Deep Algorithms blue `#0068ac` and adapID navy `#083b7e` for surfaces.
  - The adapID mark's cyan `#73d7fe` for emphasis on dark.
  - Tints `#e6f4fc`.

## Round 14 — three equal capability pillars, gap restated
- Core capabilities are now three peers: **ISPM**, **ITDR**, **Behavioural Genome**. Each has 3 short points. The genome is no longer the "engine".
- The gap: "Identity is checked once, then trusted for the whole session." This states the problem (one-time verification, standing trust) rather than listing threats.
- Applied to v7-final, v7-shield and v8-brand.

## Round 15 — v9-obsidian (products-shield image)
- The cover uses `shared/img/products-shield.webp` from the website in place of the dashboard.
- The image has a pure black background (#010101), so the cover is black. Any other colour would show a hard rectangle edge around the art.
- Palette: electric blue #1f7ae0 / #5fb0ff (matches the image glow), silver #c9ced6 for body text, inverse DA lockup, and a black→navy CTA on page 2.


## Round 16 — pink haze on phone PDF viewers
- The cover's semi-transparent white glow and masked rings were blended wrongly by some mobile PDF viewers, which showed them as a pink/purple haze.
- The glow and rings are now baked into one opaque JPEG per version (`shared/img/cover-bg-<version>.jpg`), so the PDF has no transparent layer to blend. It looks the same in Chrome.

## Round 18 — cover order: problem first, image last
- Reverted the Round 17 layouts (v10-editorial, v11-showcase).
- Cover order in v7-final, v8-brand and v9-obsidian is now: headline → the gap → stats → product image → trusted-by logos. The problem is stated before the product is shown.

## Round 19 — v12-nocturne (new dark brochure)
- New template, not a re-skin: a near-black page (#070a12), deep-navy panels with a blue light from the top-right, light-weight headlines and blue check bullets. Modelled on the website's "Continuous risk detection" section.
- Cover: the headline, lead and bullets come from the website section; the right column holds the risk-detection orbit (sign-ins, endpoint, cloud, directory → continuous risk scoring). After that: the gap, three stat panels, then the trusted-by logos.
- The orbit is redrawn from the website's RiskEngine component (`v12-nocturne/panel.html`) and baked to an opaque `shared/img/risk-engine.png`, so no PDF viewer can tint it.
- Page 2: same attack-path content, restyled dark with amber for the attacker row (not red/pink); three capability panels; a gradient CTA panel.

## Round 20 — v13-datasheet (built to real datasheet conventions)
Feedback: Nocturne "looks like AI slop". Diagnosis: it used the known generic-AI tells (dark gradient panels, glows, rounded cards everywhere, light hero type with a coloured second line, mono uppercase eyebrows, check-bullets), and none of the 15 real identity-security datasheets we measured (research/brochure/COMPETITOR-BROCHURES.md) use full dark pages.
v13 follows what Okta, CyberArk, SentinelOne and CrowdStrike actually do:
- White paper and one navy header band, with the product name as the title and "Datasheet" as the label.
- Page 1: a main column ("The challenge", "The adapID solution" with bold lead-in bullets, Figure 1) plus a tinted "At a glance" sidebar with footnoted stats and key benefits.
- Page 2: running header; the attack path; "Key capabilities" in 3 columns under rules; logos and certifications as proof; integrations; a navy CTA; "About Deep Algorithms".
- Square corners, no gradients, glows or shadows; sources as numbered footnotes.
- Round 20b: v13 Figure 1 is now the continuous-risk-detection orbit (`v13-datasheet/figure.html` → `shared/img/risk-engine-datasheet.png`), landscape, flat navy to match the header band, with a signal → source table. It replaces the dashboard screenshot.
- Round 20c: page 1 trimmed to about a third of the words (one-sentence challenge, one-line solution, three short bullets). "Key benefits" dropped because it repeated the bullets. Figure 1 is full width at the bottom.

## Round 21 — v14-blueprint (direction B: diagram-led technical poster)
- The cover is the risk-detection orbit, drawn as fine vector linework (a tick-marked outer dial, rings, cobalt signal arrows into "Continuous risk scoring"). Four annotations with leader lines name each signal source.
- Warm paper (#f6f5f1), ink and one cobalt. No boxes, fills, gradients, glows or shadows; hierarchy comes from hairlines, mono figure labels (Fig. 1–3) and type.
- Page 2 continues the same drawing style: the attack path as a line with 5 nodes (attacker steps above, adapID responses below, same text as before), three capabilities with small line glyphs, then proof, certifications, integrations and the CTA.

## Round 22 — v15-navy (v7-final layout, two changes)
- Colour: the cover goes from Deep Algorithms logo blue #0a62a8 to navy #052448 (was bright cobalt #2f6fec). Page 2 accents use logo blue #0068ac, and the CTA uses the same navy gradient. The cover background is baked to `shared/img/cover-bg-v15-navy.jpg`.
- The dashboard is replaced by the continuous risk detection orbit, drawn as vector with opaque fills: four signal sources (Okta, Palo Alto Networks, AWS, Entra ID) with labelled callouts, feeding "Continuous risk scoring".
