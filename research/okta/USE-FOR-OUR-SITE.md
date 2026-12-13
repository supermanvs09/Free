# What to take from okta.com for deepalgorithms.io, and why

**Reference only.** Okta owns or licenses every image, video and line here. We copy the *idea* (the layout, the kind of photo, the shape of a story) and make our own with our products, our data and our people. Nothing in this folder goes on our site as is.

Where things are: page captures in `NN-page/`, people photos in `_people/` (index: `_people/README.md`), video frame sheets in `_videos/` (16 frames per video, `videos.json` has ids and lengths).

---

## 1. Images and context worth borrowing

| What Okta does (file) | Why it works | Our page | What we'd make |
|---|---|---|---|
| **A person, with a product card floating over the photo** (`_people/photo-with-ui/`, e.g. `080`: a woman on a laptop with "Recent usage risk · Device posture · Recommendation: revoke") | The photo says *who* is protected. The card says *what the product decided*. One image carries both, so no paragraph is needed. Okta uses it on almost every product page. | `/adapid-ai`, `/adapid-ai/fraud-prevention`, `/dpdpa-compliance` | Our own photo (a bank employee, a customer paying by UPI, a hospital records clerk) with one adapID or ICMS card: risk 94 · session held, or "Access outside purpose: blocked". Our industry heroes already do a simpler version (photo + stat card). Extend it to the product pages. |
| **Stacked discovery widgets: "532 AI agents", agents by platform, agents by MCP server, % managed** (`06-govern-ai-agent-identity/`, interface sheet) | Answers "how many do I have?" before explaining anything. The number is the hook. | `/agentic-ai/agentic-identity` hero | Zenstra's discovery count with agents by platform (Copilot Studio, Claude, n8n, Cursor) and by MCP server. |
| **AI-agent table with owner, status and floating scope chips** ("Only include read:jira-work…", "4 active issues") | Shows that every agent has an owner and a bounded scope, which is the core promise. | Zenstra, "Agent identity and access" tab | Our agent passport: owner, task, scopes, expiry. |
| **Non-human identity inventory: login-method chips (key / token / password), privilege, last used** (`08-non-human-identities/`) | Dense, but readable at a glance. Coloured dots carry the risk. | `/adapid-ai/nhi-security` | Roles and keys from AWS with "last used 214 days ago" and the unused permissions. |
| **Risk engine ring: one centre ("Continuous Risk Assessment"), signals around it** (`04-identity-threat-protection/el-diagram…`) | A single diagram for "we watch continuously". | `/adapid-ai` "how it decides" | adapID's engine with Okta, Entra, device, UPI and call signals around it. |
| **IF / AND / THEN policy card branching into response tiles** (step-up MFA, kill session, workflow) | Makes automation feel controllable. You can read the rule. | `/adapid-ai`, `/ad-security` | "IF risk ≥ 80 AND new payee THEN hold payment, call customer". |
| **Posture score card (80, High, weekly trend +17)** | One number a CISO can repeat in a board meeting. | Home posture section, `/ad-security` | Identity posture score with this week's change. |
| **The blueprint built on four questions: Where are my agents? What can they do? What are they doing? How do I respond?** (`36-agentic-enterprise-blueprint/`) | A buyer's own questions, used as the page structure. | Zenstra page sections | Our six tabs grouped under those four questions. |
| **Lifestyle photography** (`_people/lifestyle/`, 95 photos) | Natural light, real workplaces, people *mid-task* (on a phone, at a laptop, talking), never posing at the camera. Varied ages and backgrounds. Warm, not "cyber dark". | Every hero and industry page | A brief for our own shoot or stock: Indian bank branch and back office, a SOC analyst, a customer paying by UPI on a street, a hospital records desk, a government counter. Same rules: mid-task, natural light. |
| **Speaker cards: a cut-out portrait on the brand gradient, names stacked bottom-left** (`_people/speakers-and-portraits/`) | Consistent series look for webinars, podcasts and events. | `/blogs`, news, `/why-deep-algorithms` | Cards for JP Mishra and team at CISO Conclave, GoWest MAXX and other events. |

**Copy patterns worth adapting:**
- A buyer's questions used as section titles.
- "Identity is the new perimeter" as the one-line frame for a whole page.
- A small-caps label over every section, then a short benefit headline.
- Length on every video link: "Watch the demo (1:57)".

---

## 2. Okta's videos: where they sit, how they give context, what we take

| Video (length) | Page it sits on | Style | How it gives context | What we take |
|---|---|---|---|---|
| **Customer story loops**: McLaren (0:08), PGA (0:13), Mars (0:10), FedEx (0:07) · `_videos/sheet-home-bg-*` | https://www.okta.com/ | Silent, looping clips behind the customer cards: pit stop, golf swing, delivery van | Shows the customer's *world* in seconds, with no sound and no play button. The card's text does the talking. | Silent 6–10 s loops on our customer and industry cards: a bank branch, NCRTC trains, a hospital ward. Needs our own or licensed footage. |
| **Identity Threat Protection with Okta AI (1:56)** · `sheet-wf-2` | https://www.okta.com/products/workforce-identity/ (one video per feature tab) | **Hand-illustrated explainer** on a cream background: one named user (Sam) signs in, an attacker steals his session cookie, the risk engine collects signals (XDR, MDM, CASB, network), the session is revoked on every device, then the real admin console | One person and one attack make the abstract concrete. The product console only appears *after* the story has made you care. | **The adapID film.** A named Indian employee signs in from Mumbai, the session is replayed from Lagos, adapID's risk rises, the session is held everywhere, then our console. Illustrated, so no footage is needed. |
| **ISPM (2:09), Secure Access (2:03), Threat Protection (1:17), IAM & IGA (1:07), Lifecycle (1:58), Accelerate tech adoption (1:17)** · `sheet-wf-*` | Same page, one per tab. Lifecycle also at https://www.okta.com/products/lifecycle-management/ as "Watch the demo (1:57)" | Two kinds: illustrated story first (ISPM), or a "Feature overview" title card on brand blue followed by a screen recording | The video sits **next to the feature it explains**. The poster frame is the product UI. The length is printed on the button. | One 60–90 s video per product tab: Zenstra's six capabilities, adapID's four products. Title card in our colours, then a recording of the real console. |
| **Protecting Non-Human Identities (4:10)** + release overview (0:25) · `sheet-nhi-*` | https://www.okta.com/solutions/protect-non-human-identities/ (opens in a pop-up) | Title card, then a full product walkthrough: dashboard → NHI inventory → unvaulted service accounts → policy → access review | A long demo for the buyer who is already convinced, placed low on the page. | NHI demo: connect one AWS account → inventory → granted vs used → fix → baseline. |
| **AI agent security survey (2:08)** + "See how XAA works" (7:30) · `sheet-xaa-*` | https://www.okta.com/solutions/cross-app-access/ | **Research as motion graphics**: "150 decision-makers", an 86 % bar, a 98 % donut, ranked concern icons, an "IdP blindspot" diagram, an end card with next steps | Third-party numbers make the problem real before the product appears. | A 90 s "Are you ready for AI agents?" film from our own research (I4C mule data, the 82:1 machine-identity ratio, the DPDPA penalties), for Zenstra and the blogs. |
| **Boost customer loyalty with financial-grade identity (1:56)** + Bot Detection (0:47) · `sheet-fs-*` | https://www.okta.com/industries/financial-services/ | Live-action stock of real people on phones and laptops, with the bank app's screens (login, "Verifying ID", Approve / Deny, "Thank you") **composited onto the devices** | The customer's experience, not the admin's. Security shown as something that makes life easier. | For `/adapid-ai/fraud-prevention` and BFSI: Indian customers paying by UPI, our phone UI comped on screen: silent check passes, then "Payment held · your bank will call". |
| **Box customer story (2:14)** · `sheet-box` | https://www.okta.com/customers/box/ | Documentary: interviews with name and title lower thirds, office b-roll | A peer saying it beats any claim. | A testimonial film with a bank or government CISO, once one agrees to speak on record. |
| **Company icon loops**: heart, shield, cog, cursor (4 × 0:08, 800×300 webm) · `sheet-company-icon-*` | https://www.okta.com/company/ | Small 3D icons turning slowly beside each value | Gives a text-heavy section movement without distraction. | Small loops for our six beliefs on `/why-deep-algorithms`. |

**More video pages (not captured frame by frame):**
- Demos hub: https://www.okta.com/resources/demos/
- https://www.okta.com/demo/securing-the-autonomous-enterprise/
- https://www.okta.com/video/ciso-ai-threats-zero-trust-identity-security/
- Webinars: https://www.okta.com/webinars/hub/
- YouTube: https://www.youtube.com/OktaInc

**How Okta places video, in short:**
1. Next to the thing it explains, never in a separate video gallery.
2. The length is on the button.
3. The poster frame is the product UI, not a face.
4. Long demos open in a pop-up. Short loops play silently in cards.
5. Every explainer tells one person's story before showing the console.
