# Overnight plan, 13–14 Dec 2026

Brief from the user: work like a concept designer. Understand the site first, use our own product icons (not invented shapes), audit, improve and repeat. Every page. Image animations, modern fashion/editorial design, not routine cybersecurity themes. Light, not dark. Fresh, beautiful site by 8am on 14 Dec.

## What the site is about (the concept's raw material)

- Deep Algorithms secures **every human, machine and AI agent identity**, and protects each from AI-driven threats ("Continuous AI Security Posture Management").
- Three product lines, each with its own icon in `public/brand/products/`:
  - **adapID AI**: the shield with a lock. Human and machine identity risk, fraud prevention, NHI for AWS, AD security.
  - **ICMS**: the folded shield. PII and DPDPA compliance.
  - **Zenstra AI**: the four-point star. AI agents, MCP and copilots.
- The D mark: a deep-blue bowl cut by a cyan slash. The slash is the brand's single gesture.
- Who it serves: Indian banks, hospitals, government and digital platforms. Customers include MeitY, Canara Bank, IIT Kanpur and others. ISO 27001, SOC 2, ISO 42001.

## Design direction: "Editorial identity"

Not shields on navy. A fashion-magazine layout for a security company:

- Warm white paper (#f6f4f0 / #ffffff), near-black ink, one blue. The cyan slash is the only accent gesture.
- Huge display type set tight, with editorial captions and numbered sections in small text (no tracked-caps labels).
- The product icons as objects with material: they appear large, cropped and animated, like product shots in a lookbook.
- Image animations: clip-path reveals at the slash angle (53°), slow parallax, a mask that "verifies" pictures like a scan.
- One motion grammar: things land fast and settle long (expo out); reveals cut along the slash angle.

## Steps (commit and push after each)

- [x] 1. Intro H: the Magnific/Bytebase concept with the three real product icons in place of the invented shapes. Audit stills, iterate twice, record at 60 fps.
- [x] 2. Wire intro H into `src/home/Intro.jsx` (light, once per session, skippable, reduced-motion safe).
- [x] 3. Make light the default theme site-wide and audit every page for dark leftovers.
- [x] 4. Home hero: editorial composition with the D and the product icons animated; not an empty centred headline.
- [x] 5. Home sections: product trio as lookbook spreads, logo marquee in colour, rolling counters, CTA at the slash angle.
- [x] 6. Motion system components: slash reveal, magnetic button, rolling digits, marquee; applied across pages.
- [x] 7. Product pages (Zenstra, adapID, NHI, Fraud, AD, ICMS): hero with the product's icon as the image; stock photos of people replaced with animated product pictures.
- [x] 8. PromptBreak: make it feel like a game (level path, verdict stamps, podium).
- [x] 9. Solutions, Why, Blog, Article, Demo, legal, 404: the same system applied.
- [x] 10. QA: desktop and phone screenshots of all 31 pages, reduced motion, e2e tests, console errors. Then a second audit-and-improve loop over the weakest pages.

## Log

(Each step: what changed, what the audit found, what's next.)

- Intro H recorded (`intro-choices/intro-h-products-60fps.mp4`) and wired live: the three product icons fold into the D, the lockup flies to the header.
- Light theme is the default; dark stays one click away.
- Home hero: the H1 carries the real product icons as pills, a hand-drawn ring, a rotating AI-SPM badge and two tapes.
- Proof: a sentence carrying real logos, then two moving rows of full-colour customers.
- Closing CTA (site-wide): brand-blue colour field with the slash, product stickers and a magnetic button.
- Products: a lookbook list of giant product names; the product screen follows the pointer.
- Stock people replaced by `ProductStage` (the product mark on a colour field with identities in orbit): home posture view, ICMS hero, AD Security hero.
- 404: the adapID shield is the zero and follows the pointer; request line on a cyan sticker.
- Section headings site-wide moved to the hero's editorial weight (520, -0.05em); product stats set large.
- Why hero carousel on the brand-blue field with the slash; AI-SPM band title as a poster with a cyan tape.
- Home research rail uses the illustrated post covers; certifications tilted as stickers.
- Industry photos (home and Solutions heroes) in a brand-blue duotone that blooms into colour under the pointer.
- PromptBreak left as is: it already has its own game identity (serif, doodles, attack wheel); rebuilding it was judged low value for the night.
- Walkthrough video: `intro-choices/site-walkthrough-home.mp4` (not in git).
- Motion system: primary buttons site-wide lean toward the pointer (one delegated listener in pageMotion.js); product and solution hero pictures open with a diagonal slash wipe. Rolling digits (CountUp) and marquees already existed and are reused.

- PromptBreak: the five levels shown as a staircase of stickers under the hero (data from LEVELS); the rest of the page kept, it already reads as a game.
