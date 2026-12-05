# Audit, round 3: every page against our competitors

Method: every page of ours and 22 competitor pages were captured screen by screen
at 1440×900 (Okta home, financial services and company pages; CrowdStrike home and
Next-Gen Identity; Silverfort home and platform; Zenity home and platform; Oasis;
Wiz; BioCatch; Feedzai; Securiti; OneTrust; Netwrix; the SailPoint agentic page).
Semperis returned 403 and Astrix now redirects to Cisco, so those two were not
used. The same script measured, per page, the number of font sizes, corner radii,
heading sizes and text below 12 px.

## 1. Numbers: the system is loose

| | font sizes on a page | corner radii on a page | h2 sizes / weights | h1 weight | text < 12 px |
|---|---|---|---|---|---|
| Okta home | 13 | 4 (8, 16, 24, 32) | 48/40 · 400 | 400 | 0 |
| CrowdStrike Identity | 9 | 3 (12, 16, 32) | 48 · 700, 36/24 · 600 | 700 | 0 |
| Silverfort | 10 | — | 46 · 300 | 300 | 0 |
| Oasis | 12 | 2 (8, 12) | 96/72/56 | 700 | 0 |
| **Our home** | **25** | **13** | 72/53/43 · 400 | 400 | 4 |
| **Zenstra** | 23 | 8 | 72/53 · 400 and 48/37 · **300** | **300** | 3 |
| **NHI** | 21 | 11 | as above | 300 | **56** |
| **AD Security** | 21 | 9 | as above | 300 | 10 |
| Solutions (×4) | 18–19 | 5 | as above | 300 | 0 |

What it means: our pages carry twice the type sizes and three times the radii
of any competitor, mix 300 and 400 weight headings on the same page, and the
product mock-ups on NHI and AD use 9–11 px text nobody can read.

## 2. Weaknesses that repeat on every page

| # | Weakness | Where | What competitors do |
|---|---|---|---|
| W1 | Every page ends with the same three glossy app icons floating above a centred "Book a demo". It reads as a template, and on adapID the icons drift a screen away from their heading. | All 18 pages | Okta, Wiz: one closing band, headline left, two buttons, no ornaments. CrowdStrike: a plain red-button band. |
| W2 | Product and solution heroes are a rounded box filled with blue and purple radial glows. This "gradient card hero" is the most common AI-template look. | adapID, NHI, Fraud, AD, ICMS, 4 solutions, Why | CrowdStrike, Okta, Silverfort: the hero is full bleed. Colour comes from a photo or a product screen, not from glows in a box. |
| W3 | Hero headings in weight 300 on near-black look thin and faint. | All product, solution and Why heroes | Weight 400 (Okta), 600–700 (CrowdStrike, Wiz, Oasis). Silverfort uses 300 but on white. |
| W4 | One near-black canvas for every section, top to bottom. Sections only change by a heading; long pages feel like one dark scroll with no rhythm. | All pages but home | Okta: warm off-white with dark bands. Wiz: white with tinted panels. CrowdStrike: dark with photo and red breaks. |
| W5 | Too many sizes: section h2 at 37, 48, 53 and 72 px on one page; eyebrow, kicker and label styles all differ. | All | One h2 size for sections, one display size for a single statement. |
| W6 | Corner radii from 8 to 46 px on one page; nested cards with different radii. | All | 3–4 radii, used by size. |
| W7 | Tiny text in product mock-ups (9–11 px). | NHI (56), AD (10), home, Zenstra | Product screenshots are shown large enough to read, or have a readable caption. |
| W8 | Feature rows: a small floating mock (~300 px wide) on a big empty dark field, beside a three-line heading at 18ch. Lots of empty black. | Home, Zenstra, adapID, NHI, ICMS | CrowdStrike: product screens fill half the width. Okta: photo plus one card. |

## 3. Page by page

### Home
| Section | Weakness | Fix |
|---|---|---|
| Hero | Centred heading in an empty black field with a soft blue halo. No product, no proof. Sub-line "Securing your Identities and Digital Ecosystem from AI-driven threats" has odd capitals and says nothing new. Buttons are small. | Remove the halo; clearer sub-line; larger buttons; proof line (certifications) under the buttons. |
| Logos | Fine; low contrast on some logos. | Keep. |
| AI-SPM band | Blue gradient card with a cartoon illustration. | Keep the film, calm the band (flat navy, hairline). |
| Feature rows | W8: small mocks in big voids. | Wider product frames. |
| Products card | Big blue gradient panel with isometric floating, tilted UI cards; adapID gets a big card while Zenstra and ICMS get empty boxes with only an arrow. | Three equal product cards on the page canvas, each with its name, one line, three points and a link. No tilted cards. |
| Who we protect | White text over photos (faces under the heading), two stacked messages per card, low contrast. | Okta pattern: picture on top, text below on the card. |
| Certifications | Fine (light sheet, four seals). | Keep. |
| Research | Fine. | Keep. |
| Closing CTA | W1. | New closing band. |

### Zenstra (AI agents)
| Section | Weakness | Fix |
|---|---|---|
| Hero | Unboxed (good) but weight 300. | Weight 400. |
| Agent console card | A glowing glass orb in the middle of a product card: decoration posing as product. | Remove the orb glow; plain product card. |
| Platform at a glance, comparison, deployment | Many different card styles on one page. | One radius and one surface per level. |
| Closing | W1. | New band. |

### adapID, NHI, Fraud, AD Security, ICMS
| Section | Weakness | Fix |
|---|---|---|
| Hero | W2 gradient box, W3 thin heading. adapID reuses the home posture photo. | Full-bleed hero, flat canvas, weight 400. |
| Stats | Fine (odometer). | Keep. |
| Feature rows | W7 tiny text in NHI and AD mocks; W8. | Raise the floor to 12 px. |
| FAQ, related | Fine. | Keep. |
| Closing | W1. | New band. |

### Solutions (BFSI, healthcare, government, digital)
| Section | Weakness | Fix |
|---|---|---|
| Hero | W2 box with a photo inset and a floating stat card. | Full bleed. |
| Products banks run | Four text cards, fine. | Keep. |
| In the room | Photo strip, good: real events. | Keep. |
| Closing | W1. | New band. |

### Why Deep Algorithms
| Section | Weakness | Fix |
|---|---|---|
| Hero | W2 box; inside it a rolling product showcase with a glossy 3D shield and blurred side items: decoration. | Full bleed; showcase without blur. |
| Story years | 2022 shows an empty dark box with a logo. | Keep the logo tile but calm, no empty box glow. |
| Comparison, beliefs, leadership, news | Good content; W5/W6 loose sizes. | System fixes. |
| Closing | W1. | New band. |

### Blogs and article
| Section | Weakness | Fix |
|---|---|---|
| Blog index | Good structure (featured, filters, grid). | Keep. |
| Article | The body sits on a navy band (#0f1c3d) that differs from the rest of the site. | Same canvas as the site. |
| Closing | W1. | New band. |

### Request a demo
Good: form, agenda, what the session covers. Keep.

### PromptBreak and leaderboard
| Section | Weakness | Fix |
|---|---|---|
| Sticky "Challenge / Leaderboard" switch | Floats over headings and cards as you scroll ("Create player profile", "What is prompt injection?" sit under it). A bug. | Keep it in the page header area only, not over content. |
| Serif headings | A deliberate sub-brand. | Keep. |

## 4. What a strong page looks like (taken from the reference sites)

From horizonx, 60fps, reactdrops, spline, mobbin, design.so and details.so (site and
reels: the reels show the same clips as details.so/inspo, studied frame by frame
in round 2):

**Hero.** One idea in a big, tight headline (weight 400–600, −0.03 to −0.04 em),
one sentence under it, one solid button and one quiet button. The product or a real
photo carries the colour; the background stays calm. No glow boxes, no floating
ornaments. (spline, mobbin, horizonx, Okta, CrowdStrike.)

**Type.** One family. A short scale: display 72, h1 64, h2 48, h3 24, lead 20,
body 16, small 14, label 12. Never below 12. Headings 400; numbers can be 300 at
display size. (All references; competitors' 9–14 sizes.)

**Colour and theme.** Calm canvas (near-black or warm off-white), colour only in
product pictures, one accent (our blue) for actions and data. Alternate a light
band in long dark pages for rhythm. (Okta, Wiz, mobbin.)

**Surfaces.** Three radii by size: 12 (small controls and chips), 20 (cards),
28 (big panels and media). Hairline edge plus one soft shadow. (details.so,
60fps, Okta 8/16/24/32.)

**UX.** One message per section, one action per screen, real proof near every
claim (numbers with sources, customer logos, certificates), the next step always
visible, motion only to explain (60fps rule). (All.)

## 5. What changed in this round

| # | Fix | Measured after |
|---|---|---|
| W1 | One calm closing band on all pages: statement left; reason, one button, a text link and the four certifications right; hairline above; no icons, no glow | — |
| W2 | Product and solution heroes are full bleed on the page canvas; no box, no radial glows | — |
| W3 | Hero and section headings at 400, not 300 | h1 400 on every page |
| W5 | One section h2 size (`--h2-size`), plus a deliberate smaller tier on compact sections | home: 53 only (was 43/53/60/72) |
| W6 | Radii snap to 12 / 20 / 28 (6 for small marks) | home 13 → 7 values; solutions 2–3 |
| W7 | 12px floor everywhere, product pictures included (`--vz-min: 12px`) | text < 12px: NHI 56 → 0, AD 10 → 0 |
| Bug | The site-wide scroll rise moved table cells inside product pictures, so cells sat below their row | fixed |
| Home | No hero glow; certifications under the actions; three equal product cards with flat product panels (no tilted scene, no moving light); who-we-protect photo on top, words below; flat navy AI-SPM band | — |
| Zenstra | The glowing orb became an agent identity record | — |
| Why | Showcase without blur, sheen, bob, spinning ring or glow; 2022 is a calm year tile | — |
| Article | Reading surface on the site canvas (the `.calm` layer was navy) | — |
| PromptBreak | The Challenge / Leaderboard switch no longer floats over content | — |

Still open: a light band for rhythm on long dark pages (W4), wider product
frames in feature rows (W8), a new adapID hero photo (it reuses the home one),
and the home sub-line copy (kept as supplied; a suggested rewrite is "Find
every identity your enterprise runs on, see which ones put you at risk, and
stop AI-driven attacks before they reach your data.").
