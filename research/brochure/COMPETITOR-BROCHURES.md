# How competitors design their identity-security brochures

Researched 7 Dec 2026. I downloaded 16 official PDFs from 7 vendors, counted their pages and words, and looked at every page. The `competitors/` folder has a low-resolution thumbnail strip of each one, for internal reference only. The PDFs themselves are not committed; they are the vendors' copyrighted material.

## Answer: how many pages

| Pages | How many docs | Typical use |
|---|---|---|
| **2** (front and back) | **7 of 15** | One product: a datasheet or solution brief. **The most common format.** |
| 3–4 | 4 | One product with depth: capabilities table, architecture, maturity model |
| 5–6 | 4 | Platform overview, or a datasheet plus a long technical section |

- **[Certain] The norm is 2 pages per product.** Okta NHI, Silverfort ITDR, SentinelOne Identity, Oasis NHI and CyberArk Privilege Cloud are all 2 pages.
- **[Certain] Most docs carry 200–390 words per page.** Only CyberArk goes denser, at about 490.
- **[Certain] All but one are US Letter.** Oasis uses A4. For India and Europe, A4 is right.

**For adapID [Likely]:** we sell two products (CIRM and NHI Security), so there are two sensible formats:
1. **Two separate 2-page datasheets**, one per product. This matches how every competitor sells a single product.
2. **One 4-page brochure** covering both. This matches CrowdStrike's Next-Gen Identity Security, which also covers several capabilities.

I would not go above 4 pages. Every vendor that goes to 5–6 pages adds architecture, workflows or package tables, and that belongs in a technical whitepaper, not a brochure.

## The documents

| Vendor · document | Pages | Size | Words | Words / page | Thumbnails |
|---|---|---|---|---|---|
| Okta · Securing Non-Human Identities (Apr 2025) | 2 | Letter | 508 | 254 | `okta-nhi.jpg` |
| Silverfort · ITDR datasheet (Nov 2025) | 2 | Letter | 554 | 277 | `silverfort-itdr.jpg` |
| SentinelOne · Singularity Identity (2024) | 2 | Letter | 775 | 387 | `s1-identity-shi.jpg` |
| Oasis · Manage and Secure All NHIs (solution brief) | 2 | **A4** | 567 | 283 | `oasis-brief.jpg` |
| CyberArk · Privilege Cloud datasheet | 2 | Letter | 982 | 491 | `cyberark-privcloud.jpg` |
| Silverfort · Microsoft integration brief | 1 (long page) | custom | 341 | 341 | — |
| CrowdStrike · Falcon Identity Threat Protection | 3 | Letter | 1,069 | 356 | `cs-itp-cdw.jpg` |
| CyberArk · Platform Shared Services | 3 | Letter | 740 | 246 | — |
| CrowdStrike · Falcon Next-Gen Identity Security | 4 | Letter | 937 | 234 | `cs-ngis.jpg` |
| CyberArk · Identity Security Platform (solution brief) | 4 (+1 reseller cover) | Letter | 1,675 | 335 | `cyberark-platform.jpg` |
| Okta · Identity Threat Protection (Oct 2025) | 5 | Letter | 1,434 | 286 | `okta-itp.jpg` |
| Okta · ISPM datasheet (Mar 2025) | 5 | custom | 1,044 | 208 | `okta-ispm.jpg` |
| Oasis · NHIM and CSPM | 5 | custom | 1,385 | 277 | — |
| SentinelOne · Singularity packages | 6 | Letter | 1,579 | 263 | — |

## How each one is designed

**Okta** (ITDR, ISPM, NHI)
- White pages. A small "Datasheet · Month Year" label top left, the Okta logo top right.
- A very large, light-weight headline, then a one-line subhead.
- Page 1: an intro paragraph, then **one real photo**. On ISPM it's a product screenshot on a soft beige panel.
- Inside: two columns. A **tinted sidebar box** (beige) holds "Key business outcomes" or "Key benefits" with small line icons.
- One "How it works" diagram, in light blue.
- Capabilities sit in light-blue rounded boxes, 3 per row.
- Last page: a customer quote in a grey box, "Getting started", and an "About Okta" box.
- No dark pages at all.

**CrowdStrike** (Next-Gen Identity, ITDR)
- Page 1 only has a **bold brand band at the top**: red and black diagonal graphics with the product name in big, heavy type.
- A **red sidebar** on the right lists "Key benefits".
- Inside pages are plain white, with a single column of bulleted "Key capabilities" under bold red group headings.
- Page 3 of Next-Gen Identity is a full **comparison table** with tick marks.
- The last page is "About CrowdStrike", social icons and a CTA button. Very text-heavy, very little imagery.

**SentinelOne** (Singularity Identity)
- A purple gradient strip at the top of page 1, with the logo and product name.
- A two-column body. A **lavender sidebar** holds "Key features and benefits" as bullets.
- One small architecture diagram.
- The back page has numbered features (01–04), a purple CTA box, and a **row of analyst and award badges** (Gartner, MITRE).

**Silverfort** (ITDR)
- Orange accent on white.
- Page 1: "The Challenge" with a short list of pain points in **orange-bordered rows**, then a 3-column benefits row with icons.
- Page 2: "How it works" as **Step 1, 2, 3**, a highlighted result box, one product screenshot, and an "About" bar in orange.

**Oasis** (NHI)
- A **dark navy header band** with the logo and title.
- "The Challenge" with a two-column table: **Human vs Non-human**.
- "The Solution" with one screenshot.
- Page 2: "Key capabilities" as a list of icon rows, then "Top use cases and benefits" as a 3-column grid of small cards.

**CyberArk** (Privilege Cloud)
- A dark navy header band with an abstract graphic and the product name.
- A two-column body. The sidebar holds **two giant stats** (82%, $4.35M) with footnotes, and a "Protect privileged access" box.
- Page 2 is all text: "The Solution", with bulleted capabilities in bold lead-ins.

## What they all share (the template)

1. **White paper, one brand colour.** Colour shows up as a header band on page 1, a sidebar box, icons and links. [Certain] None of the 15 uses full dark pages.
2. **Page 1 follows one structure:** logo, a "Datasheet / Solution brief" label, the product name as headline, a one-line promise, the challenge or intro, and a **sidebar with key benefits or stats**.
3. **Fixed section names:** The Challenge · The Solution · Key capabilities · Key benefits · How it works · Why <vendor> / About <vendor>.
4. **One visual per page at most:** a photo, a product screenshot or a simple diagram. Never several floating UI cards.
5. **Capabilities as a list:** a bold lead-in plus one or two sentences, as bullets or a 3-column grid.
6. **Proof on the last page:** a customer quote, analyst badges or a comparison table.
7. **The back page always ends the same way:** a CTA, then an "About <company>" paragraph and the URL.
8. **Sources are footnoted** under the stats.

## What this means for our brochure

- **Our earlier drafts broke rule 1 and rule 4.** They used dark pages, glow effects and many floating cards. No competitor does that in print.
- The closest models for us:
  - **Okta NHI**: 2 pages, white, photo, beige sidebar.
  - **SentinelOne Identity**: header strip, sidebar of benefits, numbered features, badge row.
- Our version: white pages, cobalt `#2f6fec` as the one accent, a navy header band on page 1 only, a light-blue tinted sidebar for stats and benefits, one photo, one diagram, and the ISO / SOC 2 badges where SentinelOne puts its analyst badges.

## Source PDFs

- [Okta: Securing Non-Human Identities](https://www.okta.com/sites/default/files/2025-06/Securing-Non-Human-Identities-with-Okta.pdf)
- [Okta: Identity Threat Protection datasheet](https://www.okta.com/sites/default/files/2025-11/Identity-Threat-Protection-Datasheet-OCT-2025.pdf)
- [Okta: ISPM datasheet](https://www.okta.com/sites/default/files/2025-05/ISPM-Solution-Brief-April-2025.pdf)
- [CrowdStrike: Falcon Next-Gen Identity Security](https://www.crowdstrike.com/content/dam/crowdstrike/marketing/en-us/documents/pdfs/data-sheets/falcon-next-gen-identity-security-data-sheet.pdf)
- [CrowdStrike: Falcon Identity Threat Protection](https://assets.crowdstrike.com/is/content/crowdstrikeinc/crowdstrike-falcon-identity-threat-protection-data-sheetpdf)
- [Silverfort: ITDR](https://www.silverfort.com/wp-content/uploads/2025/11/Identity-Threat-Detection-and-Response-ITDR.pdf)
- [Silverfort: Microsoft integration brief](https://www.silverfort.com/wp-content/uploads/2025/02/sb-microsoft-integration.pdf)
- [SentinelOne: Singularity Identity (via SHI)](https://www.content.shi.com/cms-content/accelerator/media/pdfs/sentinelone/sentinelone-070124-datasheet-singularity-identity.pdf)
- [SentinelOne: product packages (via C Vision)](https://www.cvisionintl.com/media/xhlbwibj/datasheet-sentinelone-singularity-product-packages.pdf)
- [Oasis: NHI solution brief (via C Vision)](https://www.cvisionintl.com/media/tlhhjt3p/non-human-idnetity-management-solution-brief-oasis-security-1.pdf)
- [Oasis: NHIM and CSPM](https://cdn.prod.website-files.com/652ba09e4e7b1ba97dd01e7b/66aa576d4466991f5f013acf_NHIM%20and%20CSPM-%20How%20Oasis%20Complements%20CSPM%20With%20Non-Human%20Identity%20Management.pdf)
- [CyberArk: Privilege Cloud (via TrustRadius)](https://media.trustradius.com/product-downloadables/26/UP/UZTWGM0D9XIA.pdf)
- [CyberArk: Shared Services (via TrustRadius)](https://media.trustradius.com/product-downloadables/3N/J3/TXIGF1GV4A4D.pdf)
- [CyberArk: Identity Security Platform (via Carahsoft)](https://static.carahsoft.com/concrete/files/1216/9513/7668/4._CyberArk_Identity_Security_Platform.pdf)

---

## How competitors present ITDR and ISPM (round 5)

**Event material.** [Likely] Vendors don't publish separate event handouts. Booth material is the same product datasheet; Delinea's RSAC "show materials", for example, are its platform datasheet. So these datasheets are the right model for an event brochure.

**How the product itself is shown:**

| Vendor · product | How the product is shown |
|---|---|
| **Okta · ITDR** (Identity Threat Protection) | 1. "Okta's Risk Engine **can detect threats like**": an icon list of 7 named threats (session hijacking, MFA brute force, cookie harvesting, phishing, privilege escalation, lateral movement). 2. An **Observe → Orient and decide → Act** loop diagram. 3. "Continuous context evaluation" as 3 cards (session, entity, device and IP risk). 4. "Precision risk response" as 3 action cards (Universal Logout, Inline MFA, Workflows). 5. Signal sources as chips. |
| **Okta · ISPM** | 1. A product screenshot on a soft panel (page 1). 2. Architecture: sources → graph engine → outcomes. 3. "How it works" as 3 rows of cropped UI next to text. 4. **An attack-path diagram**: stolen credentials → MFA misconfigured → unnecessary account → excessive permissions → critical assets, with **the fix under each link** (alert on leaked passwords, enforce MFA, remove stale accounts, reduce over-privileged access). 5. Personas. |
| **Silverfort · ITDR** | Pain points as bordered rows, then Step 1-2-3, an orange "The result" box, and one screenshot. |
| **CrowdStrike · Identity** | Bold-titled capability groups ("Stop identity attacks in real time"), then a full capability ✓ matrix. |
| **SentinelOne · Identity** | Numbered features 01–04 with an icon each, a sidebar of benefits, and an analyst badge row. |
| **Oasis · NHI** | A "Human vs non-human" comparison table, one screenshot, a capabilities list, and use-case cards. |

**What we used for page 2 of both versions:**
1. **The attack path, with the fix under each link** (Okta ISPM): credential phished or leaked → weak MFA → session hijacked → dormant or over-privileged access → critical data, with the adapID control beneath each step. This one diagram shows posture, NHI and ITDR together.
2. **"adapID detects threats like"** (Okta ITDR): 8 named threats, each with a one-line description of how it shows up.
3. **"Precise response"** as 4 action cards (Okta ITDR): step-up MFA, hold the session, revoke and reset, open a case.

These replace "One score. One action." and the "Two endings" story.

## Round 6 — latest token breaches (replaces the threat list)

Generic threat names (account takeover, MFA bypass and so on) are on every ITDR datasheet. Page 2, section 05 now names four 2025–2026 incidents. All four were token and machine-identity attacks, which is exactly what adapID covers. Each card shows the gap, the matching adapID control, and the MITRE ATT&CK technique.

| Incident | What the public sources say | Gap | ATT&CK |
|---|---|---|---|
| SAP, Nov 2026 | Der Spiegel reported that employee access tokens were stolen and used to copy and change source code on GitHub (internal name "Project Granite"). SAP confirmed an incident and said it found no evidence of access to customer business data. **SAP has not confirmed the token theft.** | Stolen developer tokens | T1528 |
| Klue, Jun 2026 | Klue's own CrowdStrike summary: a previously compromised GitHub PAT was used to push code into the integration service, which collected customers' Salesforce OAuth tokens. Victims include HackerOne, Snyk, Tanium and Jamf. The Icarus group was named. | Stale token, long-lived OAuth | T1195.002 |
| Vercel, Apr 2026 | Vercel bulletin: Context.ai, a third-party AI tool, was compromised. Its OAuth access was used to take over an employee's Google Workspace, and the attacker then enumerated non-sensitive environment variables. | Shadow AI app, broad OAuth scope | T1550.001 |
| Salesloft Drift, Aug 2025 | Google Threat Intelligence (UNC6395): stolen Drift OAuth and refresh tokens were used to export data from customers' Salesforce instances. The "700+" figure is not corroborated, so the card says "hundreds". | Over-trusted integration | T1213 |

Rules:
- The SAP card says "reportedly".
- Do not claim adapID would have prevented any of these breaches.
- Salesforce and GitHub were platforms in these incidents, not the ones breached.
- Get legal review before printing.
- Recheck the SAP facts before each print run, because the investigation is still open.
