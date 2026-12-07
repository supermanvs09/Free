# adapID AI brochure: CIRM and NHI Security for AWS

`adapID-CIRM-NHI-brochure.pdf` is a 2-page A4 brochure, printed front and back. `preview/` holds a PNG of each side.

## Why it looks like this

- **Two pages.** Identity-security vendors publish one or two pages for a product: Okta's NHI datasheet, SentinelOne's Singularity Identity datasheet and the Silverfort briefs are 2 pages, and BeyondTrust's solution brief is 1. A buyer reads it in a minute or two, at an event or as an email attachment.
- **Their layout.** The structure follows those references:
  - A title band that says what the product is.
  - "The challenge", then "The answer".
  - A coloured sidebar with sourced numbers and the key benefits.
  - One simple "how it works" diagram.
  - Numbered capabilities and deployment facts.
  - A call to action, with contact details and an About block.
- **The company theme.** The look comes from deepalgorithms.io:
  - Near-black hero with a cobalt glow.
  - Large Inter Tight headlines at a light weight.
  - Cobalt pill buttons.
  - A real photo with floating product cards.
  - The ISO 27001, SOC 2 Type II, ISO 42001 and ISO 27701 line.
  - The body pages are white, so the brochure prints well.
- **What the reader learns, in order.** What adapID does, the problem, the two products and what each covers, why it matters (sourced figures), how it works, what it does, what deployment needs, and how to book a demo.

All claims come from the website's product pages and `src/data`. Product UI, names and risk points are illustrative.

## Editing

1. Edit `source/brochure-template.html`. Icons are written as `{{Name}}` (Phosphor icons, in `icons.json`).
2. Build `brochure.html` and the PDF:

```
cd source
python3 -c "import json,re; ic=json.load(open('icons.json')); t=open('brochure-template.html').read(); open('brochure.html','w').write(re.sub(r'\{\{(\w+)\}\}', lambda m: ic[m.group(1)].replace('width=\"24\" height=\"24\" ',''), t))"
node mkpdf.cjs
```

`mkpdf.cjs` needs Playwright with Chromium. It writes the PDF and the page PNGs into `source/`.

The photo is `analyst-laptop.webp` from the website (StockSnap, CC0).
