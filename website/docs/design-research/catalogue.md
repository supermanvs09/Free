# Pattern catalogue (round 2): details.so and 60fps, mapped to our pages

Source: 349 public preview clips across 28 details.so categories and 18 60fps
filters, plus 27 60fps snippet specs (plain description of each motion). Every
clip was cut into six frames and studied row by row (scratchpad `r2/sheet/*`).
The paid code on details.so was not opened; only the free previews were used.

Each entry: what the reference does → what we build → where it goes.

## A. Small controls (used on every page)

| # | Reference (clip) | What happens | What we build | Where |
|---|---|---|---|---|
| A1 | details/button: itsasidejob "Talk to us", deltacafes "History of Delta", cominvi "About us", pools "Book a demo" | On hover the label rolls up and an identical label rolls in from below; the arrow tile slides or swaps; the dot becomes a square | `Button`: rolling label (two stacked copies, 0.45 s, one easing), arrow nudges out and a copy slides in from the left | Every button, sitewide |
| A2 | 60fps "Tactile Button" | The button dips 1–2 px on press, like a physical key | `:active` translateY(1px) scale(.985), 120 ms | Every button |
| A3 | 60fps "Loader To Check Badge" | A short arc chases round a pale ring, then the ring fills and a tick draws | `SubmitRow` sending state = arc spinner; `Sent` = ring fills, tick draws (stroke-dashoffset) | Demo form, contact forms, PromptBreak sign-up |
| A4 | 60fps "Step Number To Check Strike" | The step number squeezes and becomes a green tick; the label gets struck through | `Steps` component: numbers turn into ticks one after the other as the list scrolls into view | "What happens next" on Request a demo |
| A5 | 60fps "Plan Comparison Checks Stagger" | Rows fade up; the free column fills first, then the pro column ticks row by row | `Compare`: rows rise in a 60 ms stagger, our column's ticks draw after the others | "Built to decide" tables on product and Why pages |
| A6 | 60fps "Comma Jump Number Input", details/stats (launch, trustly, abatable) | Digits rise from below one by one; figures roll like an odometer | `CountUp` becomes an odometer: each digit is a column of 0–9 that rolls to its value, staggered right to left | Every stat on every page |
| A7 | details/tabs (qoves, pools, titan, healthapp), 60fps "Icon Tabs Label Morph" | A dark pill slides under the active tab; the panel swaps with a short fade | `Tabs`: one measured pill that slides between tabs (no colour jump) | Product tabs, blog filters, PromptBreak |
| A8 | details/faq (itsasidejob, bymonolog, virugroup, trucknroll, aave) | The open row is filled light grey; the answer grows with its height (not a jump); plus turns into a cross | `Accordion`: height animates (grid rows 0fr→1fr), open row gets a soft fill, icon rotates 45° | Every FAQ |
| A9 | 60fps "Search Suggestion Scroll Into Field", details hero search | The placeholder cycles through real example searches, each rising into the field | Search button in the header: rotating example query | Header |

## B. Navigation

| # | Reference | What happens | What we build | Where |
|---|---|---|---|---|
| B1 | details/navigation: manychat, zenarate, pools, ttm, savvia | One white panel drops from the bar; moving between menus resizes the same panel (it never closes and reopens), contents cross-fade and slide a few px in the direction you moved | Mega menu: one panel whose height animates between Products and Solutions; contents slide ±12 px by direction; first open unfolds with a clip reveal | Header, desktop |
| B2 | 60fps "Dropdown Menu Expand Morph" | The chip grows into the menu; the page dims | Scrim fades to 30 % (kept), panel origin at the top | Header |

## C. Type

| # | Reference | What happens | What we build | Where |
|---|---|---|---|---|
| C1 | details/text reveal: vault ("Scroll systems, cursor effects…"), thedesignsociety, business (NRG) | A paragraph's words go from grey to full ink as you scroll through it | `ScrollWords`: words brighten with scroll (CSS scroll timeline, JS fallback); used once per page | Home intro statement, Why opening statement, product intro lines |
| C2 | details/text reveal: santalarch "WE SEE HEAR TOUCH FEEL", reactdrops | Words rise from behind a mask line by line | Section heads: words lift from 105 % inside a clipped line (replaces the old blur-words) | Every `SectionHead` |
| C3 | details/features: ttm "3D Artists / Content Creators / Marketers…" list, abatable stats list | A vertical list where only the current line is bright, the others are faded; it advances | `RollList`: who it is for, cycling with the active line bright | Home "who it's for", Why |

## D. Sections

| # | Reference | What happens | What we build | Where |
|---|---|---|---|---|
| D1 | details/steps: understory, forgeautomotive, decimals, theartofdocumentary | Numbered step cards stack as you scroll; the number is big, the body small | `Steps` (with A4): big numerals, cards stack with sticky offsets | Request a demo, PromptBreak "how it works" |
| D2 | details/footer: vs-goods (huge wordmark + live clock), voy, ttm, umohsg, sidejob | Huge wordmark across the bottom; one live object | Footer: full-width faint "Deep Algorithms" wordmark that lifts in once; live Hyderabad time (IST) | Every page |
| D3 | details/stats: biograph | Stat cards fill with colour on hover | Stat cards: brand-blue fill sweeps up on hover | Why, product stats |
| D4 | details/cta: pools, itsasidejob | One sentence, one button, on a dark calm block | `CtaBand` keeps one button, uses A1 | Every page |

## E. What we do not take

- Rotated sticker cards, wobbly text on a path, particle wordmarks: brand-wrong for a security company.
- Colour floods (yellow, red, green full-bleed): we stay navy and blue.
- Autoplaying 3D product spins: we do not have the assets, and pictures stay still (rule 4).

## F. Page map (signature moment per page, rule 6)

| Page | Signature moment | Shared parts it uses |
|---|---|---|
| Home | Scroll-brightened statement (C1) after the hero | A1 A6 A7 B1 C2 D2 |
| adapID / Zenstra / ICMS / NHI / Fraud / AD | Comparison table ticks in (A5) | A1 A6 A7 A8 C2 |
| Solutions | Stats roll (A6) | A1 A8 C2 |
| Why | Scroll statement (C1) and stat fill (D3) | A6 C2 |
| Blogs | Filter pill slides (A7) | A1 C2 |
| Request a demo | Steps turn to ticks (A4), submit → loader → tick (A3) | A1 A2 |
| PromptBreak | How it works steps (D1), success tick on sign-up (A3) | A1 A7 |
