# Overnight run: what changed (13 → 14 Dec)

Branch `ccr-efccda25-a7xrfz`, 22 website commits after the intro choice. Every commit was built with `npm run build` and passed the Playwright suite (155 tests) before it was pushed, except one run noted under "Known issues".

## Look at these first
- `intro-choices/intro-h-products-60fps.mp4`: the live intro. Search beams fuse into the slash, adapID, ICMS and Zenstra fold into the D, and the lockup flies into the header.
- `intro-choices/site-walkthrough-home-v2.mp4`: the home page end to end (69 s; the scroll runs at 2x) plus the 404. Neither video is in git.

## Intro
- Built from your real product icons, not generic security imagery (concept in `tools/intro-proto/CONCEPT-g.md`).
- The D and the product row are centred as one group.
- The header logo is hidden until the flying lockup arrives, so two logos never show.
- The hero words rise 300 ms after the lockup clears.

## Home
- Editorial hero: the product icons sit inside the sentence, with a hand-drawn ring, an AI-SPM badge and certification tapes. Light theme is the default.
- Customer proof is set as a sentence carrying real logos, with two moving rows of customers below it.
- Products: a lookbook list of giant product names. The product screen follows the pointer, and the row fills with ink on hover.
- Posture view: the stock photo is replaced by the adapID mark with identities in orbit.
- Industry photos use a brand-blue duotone and bloom into colour under the pointer.
- The research rail uses the illustrated post covers.
- The AI-SPM band sets the category name as a poster, with the promise on a cyan tape.
- Certifications are tilted stickers.
- The closing call to action is a brand-blue field with the slash.

## Across the site
- Headings use the hero's editorial weight and tracking.
- Primary buttons are magnetic.
- Hero pictures open with a diagonal slash wipe.
- The header logo winks on hover.
- Product heroes carry their own mark as a sticker. ICMS and AD Security show an animated product stage instead of stock photos.
- Related-product cards show each product's mark.
- The 404 page: the adapID shield is the zero and follows the pointer.
- Why page: the carousel stands on the brand field.
- The Demo page has solid step numerals.
- PromptBreak gets a five-level sticker staircase. The rest of the page was left as it was, because it already plays like a game.

## Quality
- **Contrast:** checked with axe (WCAG 2 A/AA) on 12 pages. Contrast failures fell from 281 to 74. The rest are mostly steps dimmed on purpose until you scroll to them.
- **ARIA:** three issues fixed:
  - a hidden illustration you could tab into;
  - labelled illustrations missing a role;
  - list items inside the PromptBreak radio group.
- **Sweep:** all 31 pages at 1440 px and 390 px show no console errors, no sideways scroll and no broken images. With reduced motion on, nothing is hidden.
- **Home video:** the film teaser downloads only when it scrolls into view, saving 1.9 MB on page load.

## Needs your decision
- **Page length on a phone:** Zenstra is 26 screens, Why is 21 and Home is 20. That is long for a Gen Z reader, but cutting sections is a content call, so nothing was cut.
- **Slow first paint:** on a slow 4G phone the home tagline paints late, because the hero waits for JavaScript before it animates in. Fixing it means server-rendering the hero in its final position.
- **design.so:** it is a parked domain. Design Spells (designspells.com) was studied instead, along with the other references you named.

## Known issues
- **Flaky test:** one test that checks something is in view fails about 1 run in 50. Which test it is was not identified, and one commit (`422387d3`) was pushed on a run with that single failure. Four full reruns afterwards all passed.
- **Unchecked:** real phones, Safari and production performance (the local server does not compress files). The CSS bundle is 113 KB gzipped.
- **Security:** revoke the ElevenLabs API key that was used for the film voice-over. It was never written to the repo.
