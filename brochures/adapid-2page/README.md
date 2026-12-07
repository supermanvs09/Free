# adapID AI: 2-page enterprise brochure, three versions

Every version is two A4 pages, which is the competitor norm (see `research/brochure/COMPETITOR-BROCHURES.md`). All three use the same copy and facts and differ only in layout. They contain no photographs of people: every visual is the product UI, a diagram or an icon, drawn in code.

| Version | Look | Closest reference | Best for |
|---|---|---|---|
| **A · Swiss Editorial** (`v1-editorial`) | White page on a 12-column grid, very large numerals, hairline rules, one cobalt block and one black band | Swiss / International-style editorial layouts (Pinterest "brochure layout grid swiss") | CISO and board audiences; reads like an analyst report |
| **B · Enterprise Datasheet** (`v2-datasheet`) | Navy header band, a tinted stats sidebar, a flow diagram, a navy CTA | Okta, SentinelOne and CrowdStrike datasheets | Sales hand-outs and RFP attachments; the safest "looks like the category" choice |
| **C · Cobalt Block** (`v3-cobalt`) | Full-height cobalt panel, a drawn product console, 3-step "how it works", a comparison table, a cobalt CTA | SaaS product sheets (Pinterest "saas brochure design", "product sheet design tech") | Events and the website download; the most product-forward |

Outputs:
- `adapID-brochure-v*.pdf`: print-ready A4, with backgrounds and embedded fonts.
- `preview/v*-p1.png` and `preview/v*-p2.png`: page previews at 2×.

## Logos
- **Deep Algorithms lockup** (`shared/img/logo-lockup.webp`; `logo-lockup-inverse.webp` for dark backgrounds): taken from the company website assets on branch `ccr-11d732f3-d23k1f`. On cobalt backgrounds it is rendered white with a CSS filter.
- **adapID shield mark** (`shared/img/adapid-mark.webp`): taken from the same branch.
- **Integration logos** (Okta, GitHub, Google and others): from `simple-icons` or drawn as simple marks. They indicate integrations only, as the footer states.

## Build
```bash
npm i playwright            # Chromium must be available
node build.cjs              # all versions, or: node build.cjs v3-cobalt
```
`build.cjs` substitutes `{{Icon}}` (Phosphor regular) and `{{L:logo}}` placeholders from `shared/icons.json`, writes `brochure.html`, prints the PDF and page PNGs, and reports any element that overflows a page.

## Copy rules applied
- Every number has a printed source: IBM 2026, CyberArk 2025 or Deep Algorithms research 2026.
- The product UI is marked as illustrative, and the names in it are fictional and shown as initials only.
- Category language (ITDR, ISPM-style posture, "continuous", "step-up", "least privilege") follows `research/brochure/OKTA-COPY-BANK.md`. No Okta sentence is reproduced verbatim.
- Edit copy in `v*/template.html`, never in `brochure.html`, which is generated.
