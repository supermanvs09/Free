# Okta.com design & copy research

> **Screenshots of okta.com for internal design research only. Do not copy Okta's text, images or icons onto our site; use them as reference for our own work.**

**Start here:** [USE-FOR-OUR-SITE.md](USE-FOR-OUR-SITE.md) (what to take and why, including Okta's videos), [_people/](_people/README.md) (130 photos of real people, sorted), [_videos/](_videos/) (frame sheets of 22 videos).

Captured 2026-11-29 with headless Chromium (Playwright, default settings), 1440x900, JPEG q70. Robots.txt checked first (nothing visited is disallowed). Cookie banner dismissed with its 'Reject All' button. Each folder: `01.jpg...` viewport shots while scrolling (800px steps, max 14), `el-*.jpg` element crops, `notes.md` (job, best sentences, ideas mapped to our pages, icon notes, then full verbatim section-by-section structure), `extract.json` (raw text, image URLs, links). `_assets/` holds a few directly linked icons/illustrations.

Skipped: `/okta-ai/` and `/why-okta/` (404, no such pages; Okta AI is covered inside 04-ITP), `/products/customer-identity/` (redirects off-domain to auth0.com, so not kept). No bot checks or logins hit. Forms (contact sales, AI assessment) were viewed only, never submitted.

## Index
- [01-home](01-home/notes.md) - https://www.okta.com/ - Brand homepage: lead with the hottest narrative (AI agents), then route visitors by audience (agentic / workforce / customer), then proof (logos, stories, Gartner), thought leadership, final 3-way CTA. (12 images)
- [02-nav-megamenus](02-nav-megamenus/notes.md) - https://www.okta.com/ - Top navigation: 6 items (Products, Solutions, Learning & Support, Developers, Partners, Company) in a dark floating pill, plus a separate pill with 'Free trial' + blue 'Contact us'. Utility bar above: announcement, phone, search, region, login. (6 images)
- [03-footer](03-footer/notes.md) - https://www.okta.com/ - Dark charcoal footer: logo + 'To connect with a product expert today, email us or call ...' + outlined 'Contact us' button on the left; link columns on the right; social icons; legal row with region switcher; disclosure line about AI-generated images. (2 images)
- [04-identity-threat-protection](04-identity-threat-protection/notes.md) - https://www.okta.com/products/identity-threat-protection/ - Product page for continuous, in-session risk assessment + automated response (ITDR). Closest analogue to adapID Continuous Identity Risk Management. (16 images)
- [05-ispm](05-ispm/notes.md) - https://www.okta.com/products/identity-security-posture-management/ - Posture product: find risky identity config (MFA gaps, shadow admins, offboarded users, NHIs) across Azure/AWS/Salesforce and prioritise. Analogue for AD Security + NHI Security. (15 images)
- [06-govern-ai-agent-identity](06-govern-ai-agent-identity/notes.md) - https://www.okta.com/products/govern-ai-agent-identity/ - Flagship AI-agent security product page (Okta for AI Agents). Direct analogue for Zenstra AI. (18 images)
- [07-secure-ai](07-secure-ai/notes.md) - https://www.okta.com/solutions/secure-ai/ - Solution hub page for AI security tying Okta (workforce agents) + Auth0 (agents you ship) and pushing the Blueprint + readiness assessment. (18 images)
- [08-non-human-identities](08-non-human-identities/notes.md) - https://www.okta.com/solutions/protect-non-human-identities/ - Solution page for NHIs (service accounts, tokens, API keys, AI agents). Analogue for adapID NHI Security for AWS. (12 images)
- [09-cross-app-access](09-cross-app-access/notes.md) - https://www.okta.com/solutions/cross-app-access/ - Protocol/ecosystem page (XAA, OAuth extension, MCP) selling to ISVs. Useful for Zenstra MCP security and standards story. (11 images)
- [10-workforce-identity](10-workforce-identity/notes.md) - https://www.okta.com/products/workforce-identity/ - Platform/category page for workforce IAM; stats, 3 pillars, product demo tabs, stories. (19 images)
- [12-okta-customer-identity](12-okta-customer-identity/notes.md) - https://www.okta.com/products/okta-customer-identity/ - CIAM product page: login UX, risk-based auth, passwordless, fraud detection. Analogue for adapID Identity Fraud Prevention (banking). (18 images)
- [13-identity-governance](13-identity-governance/notes.md) - https://www.okta.com/products/identity-governance/ - IGA product page with alternating eyebrow+headline+visual rows. (18 images)
- [14-privileged-access](14-privileged-access/notes.md) - https://www.okta.com/products/privileged-access/ - PAM product page: servers, SaaS service accounts, vaulting, JIT approvals, session recording. (15 images)
- [15-device-access](15-device-access/notes.md) - https://www.okta.com/products/device-access/ - Device login (Windows/macOS) MFA and hardware-bound SSO. (14 images)
- [16-adaptive-mfa](16-adaptive-mfa/notes.md) - https://www.okta.com/products/adaptive-multi-factor-authentication/ - MFA product page; phishing resistance, device posture, contextual policies. (17 images)
- [17-lifecycle-management](17-lifecycle-management/notes.md) - https://www.okta.com/products/lifecycle-management/ - Joiner/mover/leaver automation; strong pain quotes. (18 images)
- [18-single-sign-on](18-single-sign-on/notes.md) - https://www.okta.com/products/single-sign-on-workforce-identity/ - SSO page re-pitched for AI agents ('Agent SSO now included'). (16 images)
- [20-financial-services](20-financial-services/notes.md) - https://www.okta.com/industries/financial-services/ - Industry page for BFSI: sub-verticals (Banking, Insurance, Wealth), customer logos, tabbed solution blocks. (15 images)
- [21-public-sector](21-public-sector/notes.md) - https://www.okta.com/industries/public-sector/ - Government industry page: mission language, compliance (FedRAMP), numbers by agency type. (15 images)
- [22-healthcare](22-healthcare/notes.md) - https://www.okta.com/industries/healthcare/ - Newer-template industry page: CHALLENGES -> KEY OUTCOMES -> SOLUTIONS by audience (patients/workforce). (18 images)
- [24-end-to-end-identity-protection](24-end-to-end-identity-protection/notes.md) - https://www.okta.com/solutions/end-to-end-identity-protection/ - Solution page for unified ITDR story: onboarding -> governance -> automated response. Great structure template. (16 images)
- [25-customers-index](25-customers-index/notes.md) - https://www.okta.com/customers/ - Customer stories hub: big logo-led stat cards + news. (7 images)
- [26-customer-fedex](26-customer-fedex/notes.md) - https://www.okta.com/customers/fedex/ - Long-form case study: headline with scale number, sidebar (Industries/Products/Share), benefits list, narrative chapters with pull quotes. (16 images)
- [27-customer-box](27-customer-box/notes.md) - https://www.okta.com/customers/box/ - Case study with video at top, product links inline. (11 images)
- [28-pricing](28-pricing/notes.md) - https://www.okta.com/pricing/ - Pricing: segmented by 'What are you securing?', 4 tiers with 'Everything in X, plus:' lists, add-ons ('Customize your base suite'). (14 images)
- [29-blog-index](29-blog-index/notes.md) - https://www.okta.com/blog/ - Blog hub with category chips and featured posts. (7 images)
- [30-resources](30-resources/notes.md) - https://www.okta.com/resources/discovery/ - Resource hub: webinars carousel + filterable library (topics, industries, types). (5 images)
- [31-identity-101](31-identity-101/notes.md) - https://www.okta.com/identity-101/ - SEO glossary hub of 364 definition articles. (3 images)
- [32-solutions-index](32-solutions-index/notes.md) - https://www.okta.com/solutions/ - Solutions hub split into 'Identity type' and 'Industry' grids. (9 images)
- [33-contact-sales](33-contact-sales/notes.md) - https://www.okta.com/contact-sales/ - Contact form page with regional phone numbers and HQ address. (3 images)
- [34-company](34-company/notes.md) - https://www.okta.com/company/ - About page: vision, origin story, values as tabs/video. (18 images)
- [35-secure-identity-commitment](35-secure-identity-commitment/notes.md) - https://www.okta.com/secure-identity-commitment/ - Trust/security pledge page listing commitments + 'what we recently delivered'. (12 images)
- [36-agentic-enterprise-blueprint](36-agentic-enterprise-blueprint/notes.md) - https://www.okta.com/solutions/secure-ai/agentic-enterprise-blueprint/ - Long-form whitepaper-as-web-page with sticky TOC: principles, reference architecture, board questions. (16 images)
- [37-regulatory-compliance](37-regulatory-compliance/notes.md) - https://www.okta.com/solutions/streamline-regulatory-compliance/ - Compliance solution page: proof logos, CHALLENGES, unified approach, capabilities. Template for /dpdpa-compliance. (14 images)
- [38-zero-trust](38-zero-trust/notes.md) - https://www.okta.com/solutions/zero-trust/ - Older strategy page: Zero Trust through identity, maturity model, analyst proof. (10 images)
- [39-bot-management-101](39-bot-management-101/notes.md) - https://www.okta.com/identity-101/bot-management/ - Identity 101 article on bot management (fraud adjacency). Shows glossary-article template. (8 images)
- [40-ai-readiness-assessment](40-ai-readiness-assessment/notes.md) - https://www.okta.com/assessments/ai-readiness - Interactive lead-gen assessment for AI agent security (only landing captured; did not take the quiz). (3 images)
- [41-secure-identity-platform](41-secure-identity-platform/notes.md) - https://www.okta.com/solutions/secure-identity/ - Campaign page: 'Shadow AI is the new shadow IT' with tabbed visuals and quotes. (11 images)
- [_assets](_assets/) - nav icons (svg), NHI card icon (svg), NHI ecosystem diagram, AI-agent dashboard UIs, Cross App Access tab graphic (webp).

## Top 25 ideas for deepalgorithms.io

1. **Four-question framework for Zenstra** - "Where are my agents? / What can they do? / What are they doing? / How do I respond?" as ALL-CAPS eyebrows over action headlines; map to discovery, identity+scoped access, runtime enforcement, detection+decision record. -> /agentic-ai/agentic-identity (ref 06, 07, 36)
2. **Live risk score widget** - gauge card with score, label, weekly trend chip and top risk drivers (ref 10 el--posture-scorei, 13 risk card stack). -> /adapid-ai hero
3. **IF / AND / THEN policy card fanning to action tiles** (step-up, kill session, ticket) - animate the branches lighting up in sequence. -> /adapid-ai "from risk to response" (ref 24, 41)
4. **Attack-path graph mockup** - one identity node branching through groups/servers to Domain Admins with red badges ("No MFA", "Kerberoastable") (ref 05 identity graph). -> /ad-security hero
5. **NHI inventory table** - rows of IAM roles/keys with login-method chips (Key, Token), privilege pill (Admin), last-used dot colour, key age (ref 08). -> /adapid-ai/nhi-security hero
6. **Agent discovery stack** - floating widgets "532 AI agents", "Agents by platform", "Agents by MCP server", "% managed" (ref 06). -> /agentic-ai/agentic-identity discovery section
7. **Tilted agent registry table with scope chips** (read:crm, write:tickets) and "4 Active Issues" badge + floating "Review access / Revoke / Remediate" buttons (ref 06, 07). -> /agentic-ai/agentic-identity runtime section
8. **Banking phone mockup + signal toggles panel** (typing cadence, device binding, SIM swap, mule-account score) (ref 12). -> /adapid-ai/fraud-prevention hero
9. **Readiness self-assessment lead magnet** - gradient landing, 3 shocking stats, "8 questions, score in minutes", ends in demo booking (ref 40, 07). -> /dpdpa-compliance (DPDPA readiness) and /agentic-ai/agentic-identity (agent exposure check), feeding /request-demo
10. **CHALLENGES -> OUR UNIFIED APPROACH -> staged capabilities page skeleton** with beige challenge cards and small-caps eyebrows (ref 22, 24, 37). -> /dpdpa-compliance and /adapid-ai
11. **Mega-menu** with intro sentence + utility links on the left, grouped columns with "New" pills, gradient product cards on the right (ref 02). -> global header
12. **Two-capsule floating dark nav** with one filled blue "Request demo" button (ref 01). -> global header
13. **Proof bar of 3 huge numbers each tied to a named customer** ("1200+ apps... Mars") (ref 24). -> home and /why-deep-algorithms
14. **Problem stat strip with footnoted sources** (*, dagger) next to the problem headline (ref 04, 08). -> /adapid-ai, /adapid-ai/fraud-prevention (RBI/NPCI fraud stats), /dpdpa-compliance (penalty up to Rs 250 crore)
15. **Plain-question FAQ accordion** on every product page ("Can adapID detect mule accounts?") for SEO (ref 04, 05, 08). -> all product pages
16. **Audience/product picker of three tall gradient glass cards** (ref 01). -> home (adapID AI / Zenstra AI / ICMS)
17. **Hero carousel with text tabs + pause/progress ring** (ref 01). -> home hero rotating three product stories
18. **Reference-architecture blueprint diagram** (navy grid, cyan outlines, 4 columns + rails) (ref 36). -> /agentic-ai/agentic-identity and a Zenstra whitepaper post in /blogs
19. **"X, not Y" principle statements** ("Access is scoped to each task, not standing") (ref 36). -> /agentic-ai/agentic-identity principles, /why-deep-algorithms
20. **Two-axis solutions index** (by identity type / by industry) (ref 32). -> /solutions/* index
21. **Industry page with sub-vertical cards** (Banks, NBFCs, Insurers, Payments) each pointing to the relevant module (ref 20, 22). -> /solutions/banking, /solutions/insurance, /solutions/government
22. **Cross-sell blocks**: "Complementary products" trio + "NOW INCLUDED"/upsell band (ref 16, 18). -> every product page (adapID -> Zenstra -> ICMS)
23. **Glossary hub (Identity 101 style)** with key-takeaways box, TOC and references (ref 31, 39). -> /blogs (or /learn): DPDPA, mule accounts, NHIs, MCP security, Kerberoasting
24. **Case-study template** - "<Customer>: <verb> <big number>" headline, sidebar of industry/product chips, metaphor chapter titles, pull quotes, inline product links (ref 26, 27). -> /why-deep-algorithms and /blogs
25. **Final CTA band of 3 small cards** (Book a demo / Watch a 3-min walkthrough / Talk to an expert) + footer contact sentence with outlined button (ref 01, 03). -> /request-demo and every page bottom

## Motion ideas observed
- Hero auto-rotates with a circular progress ring around a pause button; tabs underneath highlight the active story.
- Accordions on product pages swap the right-hand visual per item (cross-fade).
- Floating UI cards layered with slight offsets and shadows; layer them in on scroll (stagger 100-150ms).
- Dashed connectors between UI cards (risk row -> access review) suggest a flow; animate the dash offset.
- Response fan-out (threat -> MFA / Kill session / Workflow) is a natural sequential highlight animation.

## Visual style notes
- Palette: near-white/warm beige page, charcoal footer, saturated cobalt-blue gradients for product art, violet-to-orange gradients for campaigns; one strong blue for primary buttons.
- Type: large light-weight grotesk headlines, generous whitespace, small letter-spaced ALL-CAPS eyebrows above every section.
- Illustrations: product UI fragments (not full screenshots) on gradients, often over people photography; glossy 3D objects and 4-point sparkle stars for AI; thin 1.5px line icons; real third-party logos inside mockups.

## Copy patterns
**Headline formulas**
- Imperative + object: "Give every AI agent an identity", "Take control of your identity sprawl", "Secure non-human identities at scale".
- Metaphor reveal: "Bring agents out of the shadows", "Shadow AI is the new shadow IT but with higher stakes", "Playing identity Whack-A-Mole".
- From X to Y: "From compliance risk to confidence", "Turn compounding chaos into clear control".
- Stakes line for the problem section: "Every login is a test of patient trust", "More machines mean more unseen threats", "Identity is the leading attack vector...".
- Three-beat tagline: "One Fabric. Total Governance. Every Identity." / "Always secure. Always on."
- Contrast pair: "Manage the agents you run. Accelerate the agents you ship." / "Adoption is accelerating. Governance isn't."
- Question headline for assessments: "How exposed is your AI?"
- Benefit-subhead pattern: verb + what + "without" trade-off ("...without slowing innovation", "...without making code changes").

**Our own drafts in these formulas (original, not copied)**
- adapID: "Know which identity will be breached next." / "Every identity has a risk score. Now you can see it live."
- Zenstra: "Every AI agent gets an owner, a scope and a record." / "Authorise every tool call, not just the login."
- ICMS: "From DPDPA deadline to audit-ready." / "Find every piece of personal data before the regulator does."

**CTA wording seen**
Primary: "Contact sales", "Talk to us", "Start free trial", "Start your assessment". Secondary/text: "Dive deeper", "See how ->", "See full story", "Read their story", "Get the guide", "Watch now", "Download the report", "Explore the Okta Platform". Closing band headline: "Ready to secure your next big move?" / "Ready to get started?" + "Start a free trial or talk with us — the next step is all yours."
For us: primary "Request a demo", secondary "See how it works", "Take the 8-question check", "Read the case study", "Talk to an expert".
