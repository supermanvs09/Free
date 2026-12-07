# Simple enterprise brochure template: research and recommendation

## What this is based on (read first)

- This session's network blocks the reference sites: okta.com, crowdstrike.com, dribbble.com, pinterest, designshack, envato, tutsplus and storydoc all return "blocked" or "not found". **I could not open any template or vendor PDF.** What follows comes from:
  - web search results (titles and summaries only), listed below;
  - the Okta page captures already in `research/okta/`;
  - the earlier note in `brochures/adapid-cirm-nhi/README.md`: Okta's NHI datasheet, SentinelOne's identity datasheet and the Silverfort briefs are 2 pages, and BeyondTrust's solution brief is 1 page;
  - how identity-security vendor datasheets are usually built (marked [Likely] where it is my inference, not something I saw).
- To make this research concrete, allow these hosts in the environment's network settings and I will capture real pages: `www.okta.com`, `www.crowdstrike.com`, `dribbble.com`, `designshack.net`, `elements.envato.com`. The faster alternative: send 2–3 screenshots or Pinterest links of brochures you like.

## Reference templates found

| Reference | Type | Why it is relevant |
|---|---|---|
| [Minimal Company Brochure Template, Design Shack](https://designshack.net/resource/minimal-company-brochure-template) | InDesign, A4 and US Letter, 24 page layouts | Clean, minimal, layered; the closest to a "simple enterprise" look |
| [Minimal Corporate Brochure Template, Design Shack](https://designshack.net/resource/minimal-corporate-brochure-template) | A4, minimal colour, free fonts | Restrained colour, typography-led |
| [Modern corporate brochure templates, Envato Tuts+](https://design.tutsplus.com/articles/modern-corporate-brochure-templates-clean-designs--cms-34265) | Roundup: AI/INDD/PSD, A4 | Clean A4 corporate layouts with image placeholders |
| [IT services company profile, Envato Elements](https://elements.envato.com/it-services-company-profile-W8Y6A9N) | Company profile | Tech/IT tone |
| [Geometric corporate brochure for tech startups, Envato Elements](https://elements.envato.com/geometric-corporate-brochure-for-tech-startups-B9BVRQG) | Brochure | Tech-startup grid |
| [B2B company brochure, Storydoc](https://storydoc.com/templates/b2b-company-brochure) | Web/interactive, not print | Section order: solution overview → features → proof |
| [Corporate brochure examples, Storydoc](https://www.storydoc.com/blog/corporate-brochure-examples) | Article | Examples of value-led structure |
| [CrowdStrike Falcon Next-Gen Identity Security data sheet](https://www.crowdstrike.com/content/dam/crowdstrike/marketing/en-us/documents/pdfs/data-sheets/falcon-next-gen-identity-security-data-sheet.pdf) | Vendor datasheet, PDF | Direct competitor format for identity security |
| [CrowdStrike Falcon Identity Threat Protection data sheet](https://www.crowdstrike.com/en-us/resources/data-sheets/falcon-identity-threat-protection/) | Vendor datasheet | ITDR datasheet format |
| [Okta Identity Threat Protection datasheet (Oct 2025)](https://www.okta.com/sites/default/files/2025-11/Identity-Threat-Protection-Datasheet-OCT-2025.pdf) | Vendor datasheet, PDF | ITDR; the closest analogue to adapID CIRM |
| [Palo Alto Networks datasheets library](https://www.paloaltonetworks.com/resources/techbriefs) | Library | Their split: datasheet, solution brief, whitepaper |

## What enterprise security brochures have in common

1. **[Certain] Short.** Product datasheets from identity vendors are 2 pages (front and back); a solution brief is 1–2. Longer pieces are whitepapers, not brochures.
2. **[Likely] White pages, one brand colour.** Text sits on white for print and readability. Colour is used only for the title band, headings, icons and one stat block. No full dark pages except possibly the cover band.
3. **[Likely] Text-led, with one visual.** One product screenshot or one simple diagram. No floating UI cards, no stacks of mock widgets.
4. **[Certain, from the Okta captures] A fixed order:** title → problem → solution → capabilities → benefits → proof → CTA.
5. **[Likely] A 2-column grid on the inside,** usually a wide main column with a narrow sidebar for stats, "key benefits" or "at a glance".
6. **[Likely] Plain, specific headings** ("Key capabilities", "Key benefits", "How it works", "Why <vendor>"), not clever ones.
7. **[Certain] Every third-party number carries a footnote and source.**
8. **[Likely] The footer is identical on every page:** logo, URL, copyright.

## Why the earlier drafts missed (my read)

- **Too much "website" in print:** dark full-bleed pages, glow gradients, floating cards and mock dashboards on every page. That reads as a landing page, not an enterprise brochure.
- **Too dense:** 6 pages with 3–5 blocks each. Enterprise readers skim headings and stats.
- **Too many visual ideas competing.** A simple brochure uses one visual system, repeated.

## Recommended template: "simple enterprise", 4 pages A4

Four pages: a cover, two inside pages that read as a spread, and a back cover. That is the classic bi-fold. Use 2 pages if you want a pure datasheet.

```
PAGE 1 · COVER                 PAGE 2 · PROBLEM + SOLUTION
┌──────────────────────────┐   ┌──────────────────────────┐
│ DA logo        Brochure  │   │ THE CHALLENGE            │
│                          │   │ Headline (1 line)        │
│ [adapID shield] adapID AI│   │ 2 short paragraphs       │
│                          │   │ ┌──────┬──────┬──────┐   │
│ Big headline, 2–3 lines  │   │ │ stat │ stat │ stat │   │  ← 3 sourced stats in a row
│ One-sentence subhead     │   │ └──────┴──────┴──────┘   │
│                          │   │ THE ADAPID SOLUTION      │
│ ┌──────────────────────┐ │   │ Paragraph                │
│ │ one image or one     │ │   │ ┌───────────┬──────────┐ │
│ │ product screenshot   │ │   │ │ CIRM      │ NHI      │ │  ← two product boxes
│ └──────────────────────┘ │   │ │ 3 bullets │ 3 bullets│ │
│ certs · deepalgorithms.io│   │ └───────────┴──────────┘ │
└──────────────────────────┘   └──────────────────────────┘
PAGE 3 · CAPABILITIES          PAGE 4 · BENEFITS + CTA
┌──────────────────────────┐   ┌──────────────────────────┐
│ HOW IT WORKS             │   │ KEY BENEFITS             │
│ one simple diagram       │   │ 4 items, icon + 1 line   │
│ (signals → score → act)  │   │ WHY ADAPID (comparison)  │
│ KEY CAPABILITIES         │   │ small table, 4 rows      │
│ 6 items in 2 columns     │   │ INTEGRATIONS logo strip  │
│ bold heading + 1–2 lines │   │ ┌──────────────────────┐ │
│ DEPLOYMENT               │   │ │ CTA band (brand blue)│ │
│ 4 facts in a row         │   │ │ contact · about      │ │
└──────────────────────────┘   └──────────────────────────┘
```

### Style rules
- **Colour:** white paper; near-black ink `#0d1117`; one accent, company cobalt `#2f6fec`; navy `#0b1426` only for the cover band and the CTA band. No gradients or glows.
- **Type:** Inter Tight (our site font). Cover headline 32–36 pt light; section headline 18–20 pt; body 9–9.5 pt; small caps labels 7.5 pt in cobalt.
- **Grid:** 16 mm margins, 12 columns, 6 mm gutters. Inside pages use one full-width column or 2 equal columns.
- **Visuals:** the cover photo and one diagram on page 3. Line icons (Phosphor, 1.5 px) in cobalt. Nothing else.
- **Words:** at most ~350 words per inside page. Every heading should make sense read alone.
- **Copy:** from `OKTA-COPY-BANK.md`, the "adapID (ready to use)" column.

## Next step

Confirm the 4-page layout above (or send a reference you like), and I will build it in HTML and render it to PDF in that style.
