# Design inspiration for the 2-page brochure

## What was researched, and what wasn't

| Source | Status | Notes |
|---|---|---|
| **Pinterest** | ✅ Researched | Searched 10 queries and reviewed 8 boards: tech datasheet design, SaaS brochure design, cybersecurity brochure, minimal corporate brochure, B2B one-pager, tech product sheet, whitepaper layout, and Swiss grid brochure layout. |
| **Dribbble** | ❌ Not accessible | dribbble.com returns HTTP 202 with an empty bot-check page to automated browsers. We did not try to bypass it. To add Dribbble references, a person needs to browse it and save the shots. |
| **Behance** | ❌ Not accessible | It returns HTTP 400 to the automated browser. |
| **Competitor PDFs** | ✅ Researched | 15 documents; see `COMPETITOR-BROCHURES.md`. |

The Pinterest screenshots are not committed, because they are other designers' work. Only the patterns observed are recorded below.

## Patterns that recurred on Pinterest, by frequency

1. **White page, one accent colour.** Most enterprise and tech sheets use white or very light grey, with one saturated brand colour used for blocks, rules and numerals. Dark full-bleed pages showed up mainly in posters and event flyers, not in datasheets. This confirms the feedback on the first draft.
2. **Large numerals as the hero.** Stats are set at 3–5× body size with a thin rule above and a small source line below.
3. **Product UI instead of photography.** SaaS sheets show a cropped dashboard or card, often floating with a soft shadow. Photos of people were rare in the tech and security boards.
4. **Strict grids and hairlines** (Swiss style): 12-column grids, numbered sections ("01 — The challenge"), monospace labels and 0.5pt rules.
5. **One colour block per page**, such as a side panel, a header band or a CTA band, which anchors the page and carries the logo.
6. **A 3-step "how it works"** shown as numbered cards with small visuals. This was the most common way to explain a platform.
7. **A comparison table** with the vendor's column highlighted in the brand colour.

## How the patterns map to the three versions

- **A · Swiss Editorial:** patterns 1, 2, 4 and 5 (cobalt square and CTA, black outcomes band).
- **B · Enterprise Datasheet:** patterns 1, 2 and 5 (navy header and CTA), plus the sidebar-of-numbers convention from the Okta and SentinelOne competitor datasheets, with a signal-to-action flow diagram.
- **C · Cobalt Block:** patterns 3, 5, 6 and 7. It is the most product-led of the three.

## Round 2: taking A and C further

We ran 8 more Pinterest queries: premium tech brochure, enterprise software brochure, SaaS product one-pager, modern annual report, datasheet dashboard mockup, blue tech brochure, Swiss grid editorial, and B2B sales sheet. The patterns below were adopted.

| Pattern seen | Where it came from | Applied in |
|---|---|---|
| **Annotated product UI**: a real screen with numbered callouts and a legend | SaaS one-pagers and product sheets | C, page 1: the adapID Overview screen with callouts 1–3 |
| **UI floating across a colour block**, giving depth | Premium SaaS and tech brochures, and the website's own visual language ("frosted white cards on a vivid blue panel") | C, page 1: the screen breaks out of the cobalt panel |
| **Hero numeral on a colour plate** | Modern annual reports (e.g. a huge "18%" on a solid colour) | A, page 1: the cobalt "91/100" identity-risk plate |
| **Visible grid guides** | "Grid exploration" Swiss layouts | A, page 1: faint 12-column guides behind the hero |
| **Role-based value** ("Built for…") | Enterprise software brochures | A (section 06) and C, page 2 |
| **QR code to the next step** | Tech and IT brochures, event material | CTA in A and C |
| **Numbered sections (01–08) and a running header** | Annual reports, editorial grids | A |

Rejected: dark full-bleed pages (feedback on the first draft), stock photos of people (brief), and heavy gradients or glows. The comparison table against "Traditional ITDR" was dropped from C because its claims about competitors had no source.
