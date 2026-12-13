# Deep Algorithms website upgrade: audit and concept

Status: proposal, awaiting sign-off before the build. Audited 13 Dec 2026 on a local production build (`npm run build`, `npm run serve`), 31 pages, desktop 1440x900 and phone 390x844.

## 1. Audit: what an end user sees today

Technical health is good. The design is the problem.

| Check | Result |
|---|---|
| Console errors | 0 on all 62 page loads |
| Broken requests | 1: `/video/ai-spm-teaser.mp4` returns 404 on the phone home page |
| Horizontal overflow | none |
| Missing alt text | none |
| Load (local) | 60-175 ms per page |
| Text still hidden after a full scroll | 7-14 elements on the product pages and Why page (reveals that never fire, or hidden tab states; to check one by one) |

Design findings, most important first:

1. **The first screen is empty.** After the intro, the hero is a centred headline and two buttons on flat black. There is no picture, no motion and no product. The README says a wave image sits behind it, but none shows.
2. **The intro is small and long.** The logo plays at about 25% of the screen width, then "Securing identity for ..." cycles five words. That is 7.4 s before anyone can scroll, and it dissolves into the empty hero instead of handing off to it.
3. **Every page has the same rhythm.** Text left, picture right, then swap, repeated 4-6 times per page. Looks like a deck, not a site.
4. **Stock photos of people stand in for the product** on product pages: a man with a mug (adapID), a developer at monitors, hands on a phone (Fraud), a field engineer (AD Security), doctors with tablets (ICMS/DPDPA), a meeting room (Why). They are generic and say nothing about identity security.
5. **Long dark gaps.** Pinned sections leave whole screens of empty black while scrolling (Zenstra page worst), and one white certification band breaks the dark rhythm abruptly.
6. **The customer logo row is grey and small**, several marks unreadable.
7. **PromptBreak looks like an enterprise page.** It is a game (prizes, levels, leaderboard, job offers) dressed in calm enterprise cards. The chat demo and the sign-up form are two large panels in a row.
8. **Motion exists but is quiet.** GSAP, Lenis, anime.js and ported Null Motion templates are already in the code, but they are used for small fades and pops. Nothing on the site is something a visitor plays with.

## 2. A note on the research

Instagram reels cannot be opened from this environment (login wall, video only), so I could not watch them. Instead I studied what those reels usually point to: open-source award-site rebuilds and the design tooling for Claude:

- the Null Motion repo itself (27 motion templates plus 3 reference ads, cloned and read),
- open-source GSAP/Three.js award-site rebuilds and the stack analysis of current Awwwards winners (GSAP + ScrollTrigger + Lenis + Three.js is the common stack),
- Claude design toolkits (21st.dev and Magic UI component MCPs, frontend-design / animation-principles skills, Playwright for visual checks).

If you send me reel links or screenshots, I will study those specifically.

## 3. The concept: "Every identity, seen"

One idea runs through the whole site: **identities are points of light, and Deep Algorithms is the thing that sees them, names them and stops the bad one.** The intro, the hero and the product pictures all use the same particle-identity system, so the site feels like one world instead of a stack of sections.

### 3.1 Intro (3.2 s, once per session, skippable)

1. **Dark, alive (0-0.8 s).** About 4,000 faint points drift on black: every human, machine and AI-agent identity. Three glyph shapes, unlabelled.
2. **The scan (0.8-1.6 s).** A blue scan line sweeps the screen. Each point it passes is resolved: it snaps into place and turns blue. One point turns red and is pulled out of the field (the attacker).
3. **The mark (1.6-2.6 s).** The resolved points fly into the shape of the D mark (sampled from `mark-bowl.webp`), the light stroke slashes through it, a sheen crosses, and the wordmark rises word by word (Null Motion 12-blur-reveal).
4. **The dive (2.6-3.2 s).** The camera pushes through the D's counter. The points spread out and become the hero's live background, so there is no dissolve and no cut.

Built with Three.js points (one draw call, GPU) driven by one GSAP timeline. Canvas 2D fallback for weak devices; skipped for reduced motion and for automated browsers, as today.

Two alternatives I considered and rejected: a 3D glass D rotating in light (pretty, generic, says nothing about identity), and a terminal typing "scanning identities..." (overused, and slow).

### 3.2 Home hero

- The intro's points stay as a **living identity field** behind the headline. The cursor works like a scanner: points near it resolve and show a small tag (`svc-payments · machine · risk 91`, `priya@bank · human · MFA ok`, `support-agent · AI agent · scoped`).
- Headline with the existing kinetic word pill: "Discover every **human / machine / AI agent** identity."
- Scrolling down pulls the field into a ring around the four products (the orbit already in the code), and each product card lights its own part of the field.

### 3.3 Site-wide motion system

One system, used everywhere, so nothing reads as a one-off effect:

| Move | Where |
|---|---|
| Scroll-scrubbed story scenes (GSAP ScrollTrigger, pinned, with no empty frames) | Every product page: the product picture builds step by step as you scroll, replacing the text-left/picture-right rows |
| Page transitions (View Transitions API): the clicked card's picture grows into the next page's hero | Everywhere (the code has a start on this) |
| Spotlight cards: a light follows the cursor across card borders, and the card tilts slightly | Product, solution and blog cards |
| Magnetic primary buttons, with a press that squashes and springs back | Every "Book a demo" |
| Number counters that roll and settle, scramble-to-value on data | Stats and proof bands |
| Infinite logo marquee in full colour, pausing on hover | Customer logos |
| Section headings: word mask reveal (already ported) | Everywhere |
| Smooth scroll (Lenis, already installed) with a scroll-progress hairline in the header | Everywhere |

All of it respects reduced motion, pauses off screen, and keeps the server-rendered HTML complete and readable.

### 3.4 Replacing stock photos of people with animated pictures

Rule: industry photos stay (solution pages and the industry cards), as you asked. Our own team and event photos also stay (see question 2). Every stock photo of a person elsewhere becomes a looping animated picture of what the product actually does:

| Page | Today | Becomes |
|---|---|---|
| Home, adapID | man with a mug | a risk-score dial with one person's five accounts orbiting it; the risky account turns red, step-up MFA fires |
| adapID | developer at monitors | live identity-signal feed: login, device and location events stream in and score |
| Fraud prevention | hands on a phone | phone with a UPI payment; a mule-account check runs and the payment is held |
| AD Security | field engineer, SOC person | attack-path graph to Tier 0; one fix collapses 41 paths |
| ICMS / DPDPA | doctors with tablets, records | consent ledger: records are read, the purpose is checked, one export is blocked |
| Why Deep Algorithms | stock meeting room | the company timeline as a moving map (Hyderabad, events, customers) |

### 3.5 PromptBreak: make it feel like a game

- **Hero:** a live "attack feed" of real move types scrolling past the guard (anonymised), with the guard's verdict landing on each one.
- **Level map:** the five levels as a path of unlockable nodes, each showing its guard policy; locked levels are visibly locked.
- **Chat:** typing shows the guard's checks lighting up live under the message (screening, intent, redaction), and a cracked level fires a short confetti and score animation.
- **Leaderboard:** rows animate rank changes; the top three get podium cards.
- **One panel at a time:** merge the sign-up into the chat (first message asks for a player name) instead of two big panels.

## 4. Tools

- Already in the code: GSAP 3.14, Lenis, anime.js, React 19, Tailwind 4, the Null Motion template ports.
- To add: Three.js (intro and hero particles, about 150 KB gzip, loaded after first paint) and GSAP ScrollTrigger (part of GSAP).
- Null Motion repo: cloned and studied for the intro grammar (blur reveal, kinetic headline, icon stack); its templates are already ported.
- Checks: Playwright screenshots on desktop and phone after every page, a reduced-motion pass, 60 fps checks with the performance trace, and the existing e2e suite.
- Not adding: 21st.dev MCP (needs an API key), heavy 3D model files, or any library for something GSAP already does.

## 5. Build order

1. Intro + home hero (the particle system everything else reuses).
2. Home page sections, motion system components (spotlight cards, magnetic buttons, marquee, counters, page transitions).
3. Product pages: scroll-scrubbed stories and the animated pictures replacing stock photos.
4. PromptBreak redesign.
5. Solutions, Why, Blog, legal: motion system applied, layouts de-decked.
6. Full QA: every page on desktop and phone, reduced motion, performance, e2e suite.

Each step is committed separately with screenshots, so any one can be reviewed or reverted on its own.
