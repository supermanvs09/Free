# Reference research: what each site does, measured

Method: each site was opened in Chromium at desktop (1440 x 900) and phone
(iPhone 13) size, scrolled top to bottom while every running animation,
transition and script-driven style change was logged (duration, delay,
easing, keyframes, the element it moves), and recorded as video. Type, colour,
radius, shadow and border values were read from the computed styles.

## 1. horizonx.so (UI and code library)

**Look**
- Inter (100–900). Hero h1 56 px / 700, line-height 1.05, tracking -0.05em, centred, two lines, ink #171717 on #ffffff.
- Section heads are small and left-aligned ("Library", "Tools", "Textures"): one grey sub-line, then a 4-column grid.
- Body copy is ink at 62% opacity, 13.5 px, tracking -0.04em.
- Cards: 12 px radius, the picture on top, title 15 px / 600 under it, a small avatar and meta row. Shadow is a hairline ring plus a soft drop: `0 0 0 1px rgb(0 0 0 / .06), 0 10px 30px -18px rgb(0 0 0 / .35)`.
- Pills and buttons are fully round (999 px). The main button is solid black with white text, and the second action is a plain text link.
- Glass only on floating things (nav pill, popups): backdrop blur 4–28 px.
- The footer is dark, with a planet-horizon glow.

**Motion** (one easing everywhere: `cubic-bezier(.16, 1, .3, 1)`)
- Hero headline: each character rises from `translateY(110%) rotate(4deg)`, 850 ms, staggered. The sub-line rises 700 ms after a 450 ms delay, and the buttons fade-scale from 0.85 over 800 ms after 950 ms.
- Scroll reveals are short: opacity plus a 14 px rise in 260 ms for headings and blocks, 36 px for cards. Nothing blurs or tilts.
- Card previews are videos that fade in (450 ms) when the card is on screen.
- "How it works" is a live demo: a progress rail fills over 6.5 s, a caret blinks, and result rows slide in 380 ms, 70 ms apart.
- Reviews run on a slow 55 s marquee. The closing call has columns of pictures drifting up and down (46–68 s loops).
- Hover is fast: 150–200 ms colour and background changes, with a small press scale on buttons.
- 46 reduced-motion rules.

**How it helps us:** the base system. One easing, short reveals, hairline-ring cards, black pill button plus text link, a live demo in place of a static diagram.

## 2. 60fps.design (app micro-interaction gallery)

**Look**
- Framer site. Page bg #f5f5f5, white cards with a 20 px radius, each holding a phone screen recording that autoplays muted.
- Tiny grey 20 px headline. A huge, faded "60FPS" wordmark sits behind it. Quiet chrome, and the content (the recordings) carries the page.

**Motion**
- Headline words come in from a 10 px blur with a spring, 1.25 s after a 1 s delay. This is the only blur, and it runs once.
- Card hover is a 150 ms back-out spring, `cubic-bezier(.175, .885, .32, 1.275)`, a 2–3% lift.

**How it helps us:** a catalogue of small, purposeful app motions: number counters that roll, card flips, swipe-to-confirm, splash, a ring that fills, a ticket that pops. Use these as the "proof" moments inside product mock-ups (a risk score that rolls, a verdict chip that pops) instead of decorative motion on the whole page.

## 3. reactdrops.dev (React component drops)

**Look**
- Plus Jakarta Sans 600 headings at -0.033em, Inter 350 body, white page, near-black ink.
- Dark footer with a huge faint wordmark.

**Motion** (easing `cubic-bezier(.22, 1, .36, 1)`)
- Preloader: a gradient seed square splits into a 2x2 grid, then the wordmark. It is short and runs once.
- Headings use a masked line lift: each line rises from 120% inside an overflow-hidden mask, 1 s spring. Nothing fades from blur.
- Hero: a slow marquee of component preview cards, each one a live UI loop (toggle flips, cursor clicks, a progress ring fills, a carousel steps).
- A section literally titled "Every page looks like AI slop nowadays", then a product screenshot that grows in with scroll.
- Feature cards hold micro demos: a flip counter going +03 to +06, a code card typing, an "Aa" type-stack.
- Pinned phrase swap "Pick a drop -> Make it yours -> Ship it" with wireframe cards floating around it.
- A rocket draws a black curve that floods into a dark CTA band.

**How it helps us:** every animated thing shows the product doing something. Masked line lifts for headings. One pinned "three-step" story.

## 4. spline.design (3D design tool)

**Look**
- Pure black page, Geist 450. h1 72 px at -0.06em, two-tone: some words white, some grey.
- An editor selection box (handles in the corners) frames one word of the headline, so the headline itself looks like a product.
- A monochrome logo strip. Colour only appears inside product screenshots and scenes.

**Motion**
- The real editor UI rises 96 px into view on scroll.
- Numbered steps, each with a small live vignette.
- Tabs (Web / Apple / Android) auto-advance with a progress underline, and a 3D scene swaps per tab.
- Testimonial cards with no tilt and no glow.

**How it helps us:** the two-tone headline, the selection-box detail, auto-advancing tabs with a progress underline, colour kept inside the product.

## 5. mobbin.com/discover (design reference library)

**Look**
- "saans" 80 / 652, white. Black footer with a giant faint "Mobbin" wordmark.
- A bento of categories, a big quote, and a fintech section with app icons scattered round it.

**Motion**
- In-headline slots: a small rounded slot opens inside the sentence (width 15 -> 100 px over 260 ms) and cycles app icons with a short blur swap.
- Scroll reveals: an 8 px blur plus a 40 px rise over 800 ms, once per block.
- A live search demo types "Joyful onboarding|" while result cards slide in beneath it.
- A pill indicator moves by `clip-path: inset(... round 999px)` over 1000 ms, `cubic-bezier(.19, 1, .22, 1)`.

**How it helps us:** the in-headline slot that cycles icons (for us: our product icons or the fraud types), a typing search demo, and a clip-path tab pill.

## 6. details.so/inspo (motion and section inspiration library)

**Look**
- "Season Collection" 54 / 560, tracking -0.02em, warm off-white page, black pills.
- A search pill whose placeholder rotates: "Try 'morphing navigation'", "luxury brand hero", "pinned scroll animation", "playful services section".
- A category list that doubles as a vocabulary for good motion: Hero, Footer, SaaS, Button, About, Services, Navigation, Scroll Animations, Page Transitions, Section Transitions, Pinned Scroll, Horizontal Scroll, Cursor Interaction, Drawer Navigation, Stacked Scroll, Preloader, Parallax, Testimonial, Logo.

**Motion**
- Header and h1 enter from a 7 px blur plus a 20 px rise, 900 ms, staggered 100 ms. Grid cards rise 32 px over 900 ms. Shimmer text on badges. Avatars cycle with a blur swap.

## 7. design.so

The domain is parked and listed for sale (Spaceship landing page). It has no design content. A web search found no other design.so site, so nothing here was used.

## 8. Instagram @detailsdotso (the reels)

Instagram shows a login wall to logged-out browsers, so the reels cannot be opened directly, and logging in or calling Instagram's private API was not done. The same account posts the same clips in two public places, which were used instead:
- The public Threads profile @detailsdotso (6 posts): a cute button by itsasidejob, logo showcase ideas, an image list on a 3D wheel scroll, a 3D hero by vault.hyperiux.com, "Details MCP", a logo category.
- The 24 recordings on details.so/inspo, which are the reel clips. Each was downloaded and cut into 12 frames. What each one does:

| Site | Pattern | Why it is not slop |
|---|---|---|
| hyperiux.com | Pinned left list ("180+ effects / Code you own / Tune everything"): the active line goes dark, the others stay grey, and the right panel swaps to a live demo (CLI, sliders that tune the timing). | The motion is the product. |
| itsasidejob.com | Wordmark letters drop in from above, and three photos fan out from behind it with a soft shadow. | One loud moment, then still. |
| mvplogistics.eu | Preloader counts 0 -> 100% while a small framed picture grows until it fills the screen and becomes the hero. | The loading state becomes the content. |
| waltonfamilyfoundation.org | Small photos orbit a question ("What does opportunity mean today?"), then scatter out and the next text fades in. | Pictures frame the words; there is lots of empty space. |
| camillemormal.com | Horizontal strip of photos; clicking one expands it to full screen with a title. A thumbnail strip at the bottom. | Direct manipulation, no auto-play noise. |
| ttm-supply | A vertical list of roles scrolls past ("3D Artists, Marketers, ... You!"); the centred line is white, the rest fade out. | Type-only, a wheel of words. |
| qoves.com | Full-bleed portrait video with a calm two-line headline; only the face moves. | Motion lives in the media, not the UI. |
| joinautopilot.com | Carousel of video cards; the centre card opens a dark data panel (AUM, followers, date). | A card that reveals real numbers. |
| thunder-buns.com | The menu drops down as a rounded neon sheet with huge text links; the current item is highlighted. | A bold, simple drawer. |
| pools-capital | Pixel-grid background in red that breathes; the button has corner brackets that snap in on hover. | One small hover detail. |
| allsite.pro | Quiet off-white hero, small dark-green button, a logo row that drifts slowly. | Restraint. |
| carterogunsola.com | Project names scramble (letters shuffle) while the media panel swaps, and tilted thumbnails float in the corners. | The text scramble is quick and tied to the swap. |
| garcy.studio | Case study in a bento of photo and text tiles; images unpixelate (mosaic to sharp) as they load. | The loading effect has a reason. |
| augen.pro | A silhouette fades up from white; a small nav pill and a short line of text appear after it. | Slow, single, calm. |
| kissbranding.co.uk | Three image tabs ("LIFE / TRENDS / INSIGHT") in a row; the hovered one grows, the others shrink. | An accordion with pictures. |
| meech213.com | A wall of tilted magazine covers drifting under the cursor. | Content as texture. |
| oreca.com | The nav opens a row of four numbered image cards over the hero video. | A mega-menu with pictures. |
| vs-goods.store | Huge wordmark footer with a live analogue clock. | One playful object in the footer. |
| savvia.studio | A white wave rises over the hero photo on scroll and the text appears line by line on it. | A shaped section transition. |
| pragenhatlen.com | Technical line drawing of a watch turns into the real 3D render as you scroll, with spec text left and right. | Wireframe to real = a story. |
| preymaker.com | Full-width video reels stacked; each title pins while its video plays. | Cinema, not cards. |
| deltacafes.com | Coffee beans form a heart around a heading; then value cards (Proximity, Humanism, Authenticity, Trust) drop in as a tilted stack. | The cards stack like real paper. |
| ayoniyi.dev | Polaroids drop onto a pile one by one, each slightly rotated, with handwritten captions. | Physical stacking. |
| umohsg.com | The footer wordmark is made of particles the cursor scatters, then they settle back. | Reacts to the user. |

## 9. The rules we take from all of this

**Look**
1. One sans for everything. Headlines big, tight (-0.03 to -0.05em), weight 500–700, often two-tone (ink plus grey). No gradient text.
2. Calm canvas: white or warm off-white (light), near-black (dark). Colour lives inside product pictures and one accent, not in backgrounds.
3. Cards: 12–20 px radius, a hairline ring and one soft shadow. No glow, no neon border, no glassmorphism on content cards.
4. Buttons: one solid black (or white on dark) pill, plus a plain text link. No gradient buttons.
5. Section heads small and left-aligned, or one big centred statement. Not a pill eyebrow + gradient h2 + grey paragraph on every section.
6. Footers: dark, with a huge faint wordmark.

**Motion**
1. One easing for everything: `cubic-bezier(.16, 1, .3, 1)`. Hover 150–200 ms.
2. Reveals are short and small: 14–40 px rise, 260–600 ms, once. No blur on every block, no 3D tilt reveals, no scale-from-0.8, no rotating in.
3. Headings: masked line lift (lines rise from 110% inside a clipped line), once.
4. Pictures do not animate in. They sit still; video plays inside them.
5. Every looping animation must show the product doing something (a score rolls, a row slides in, a caret types). Remove loops that only decorate (pulsing glows, orbiting dots, floating blobs, shimmering borders).
6. One signature moment per page at most (a pinned three-step story, a tab set that auto-advances with a progress line, a wordmark that settles). Everything else is quiet.
7. Respect `prefers-reduced-motion`: everything shows at once.

**Slop to remove (checklist for the audit)**
- Blur-in on every block, rotateX/rotateY reveals, scale pops.
- Glows, gradient borders, gradient text, animated gradient backgrounds, noise blobs.
- Floating or bobbing decoration, orbiting dots, pulsing rings with no meaning.
- Marquees of everything (keep at most one logo strip and one review strip).
- Emoji or generic icons in feature cards; a pill eyebrow over every section.
- Cards inside cards inside cards.
