# Brochure copy notes (adapID AI CIRM tri-fold)

How the copy was audited and rewritten (December 2026). Use this as the checklist for the next edit.

## What the identity-security market does (researched December 2026)

Sources: the product pages of CrowdStrike, Silverfort, CyberArk, SailPoint, Semperis, Saviynt, Veza, Oasis, Push, Zscaler,
BeyondTrust, Proofpoint, Microsoft Entra, Ping and Reco, and their LinkedIn Ad Library entries.

1. **The hero is a verb, an outcome and a time.** "Stop identity threats before they become breaches." "Stop modern
   identity-based attacks in real time." "See the risk. Take back control."
2. **The problem is told from the attacker's side, with sourced numbers.** For example, "Attackers don't break in, they log in"
   plus three cited statistics. One vendor cites the same Sophos 2026 figure we use: 71% of organisations had at least one
   identity-related breach in the past year.
3. **Capabilities name real things.** Shadow admins, dormant accounts, Kerberoasting, token replay. The response verbs are
   concrete: block, challenge with MFA, terminate the session.
4. **The category is set by contrast.** "Detection without action isn't security." "From reactive alerts to inline protection."
5. **Effort and speed are promised:** "up and running in under an hour", "findings within a day", "in just 2 days",
   "no rip-and-replace".
6. **The call to action offers something the buyer receives, not a meeting.** "A detailed report and a 1:1 session." "See your
   true privileges for the first time." "A live, personalised walkthrough built around your environment."
7. **Ads use one tension line, one number and one offer.** "When AI goes rogue, do you have a plug to pull?" "Over-privileged
   non-human credentials turn minor token leaks into major breaches." "3:07am. Active Directory is down."
8. **Proof is shown at scale.** "Trusted by 1,000+ organizations", "150+ million identities protected", named analyst reports.

## Weak points found, and what replaced them

| Where | Was | Why weak | Now |
|---|---|---|---|
| Flap headline | Every identity. Continuously verified. | Any vendor could say it | Detection raises an alert. adapID changes the outcome. (adapID product page) |
| Flap body | continuously discovers, assesses and protects every identity | Three vague verbs | Keeps a live risk score for every identity and acts while the session is still open |
| Flap | ISPM / ITDR acronyms | Acronyms, not our names | Moved to inside panel 2 with full names; the flap now holds the comparison table |
| Back | See adapID on your own identity data / In the demo: three features | A feature list, no reason to book | Watch a stolen session get caught. Live. You leave with: exposure, proof, fit, evidence |
| Inside 1 sub | Attackers no longer break in. They sign in... | The industry cliché | MFA passes, the session is trusted, and a stolen token or key carries on unchecked |
| Inside 1 breaches | Two cases, no conclusion | The reader has to draw it | In both, attackers held valid tokens. Every sign-in check would have passed. |
| Inside 2 headline | One platform. Every identity type. | Generic | Close the gap before it is used. Stop the session when it is. |
| Inside 2 benefits | Unified visibility, Smarter decisions, Automated response, Stronger posture | Buzzwords with no nouns | Continuous Identity Posture Gap Assessment, Runtime Identity Threat Detection and Response, Behavioural Genome |
| Inside 3 steps | Rank: every gap, ranked by impact | Says nothing about what is ranked | Assess: posture gaps ranked by what an attacker could reach |

## Claims that need sign-off before print

- 30s, <60s and Day 1 come from the DAS brochure and need engineering confirmation.
- "Takeover held in under 60s" in the demo assumes the demo shows this live.
- "After 30–90 days of tuning" for alert-only tools is a characterisation of the category, not a cited figure.
- 71% (Sophos 2026), 82:1 (CyberArk 2025) and ₹25.5 Cr (IBM 2026) are cited on the panel.

## Round 2: "Why adapID" and "How it works" rebuilt (December 2026)

Design patterns taken from competitor sections:
- Silverfort's "Why Silverfort is different" puts the winning column in a tinted, highlighted card.
- CrowdStrike and Silverfort show "How it works" as a connected flow of icons and verbs (Observe, Analyze, Respond).
- Ping shows the decision itself: allowed with a green tick, denied with a red cross.

What we built:
- **Flap.** "One stolen password. Two endings." The same session drawn as two timelines, taken from the adapID product page:
  47 days inside without adapID, 2 minutes with it. The adapID lane is the highlighted card, and the key moments are coloured.
- **How it works.** A four-node pipeline (Discover, Assess, Score, Respond). Each node has chips naming its real inputs or
  actions. Underneath sits one risk meter with the policy bands and a 94 marker, the same score as the flap story.
- **Back.** "Find your riskiest identity before attackers do."

The flap story is labelled as an illustration with sample times. The meter thresholds are labelled as an example.

## Round 3: "Why adapID AI CIRM" rebuilt as differentiator pillars (December 2026)

References:
- Okta's identity security posture page: "Take control of your identity sprawl"; "Continuously scan for risks... then prioritize by impact."
- Okta's identity threat protection page: three benefit pillars, "Always on protection", "Automated threat response" and
  "Connected security intelligence", each an icon, a short claim and one line of proof.
- JupiterOne: "Why graph-native beats every point-tool stack", using the same claim-plus-proof rows.
- Dribbble cybersecurity and "why choose us" brochures: one accent colour, icon tiles and lots of whitespace.

The flap headline is now "Identity security that doesn't stop at sign-in." It is followed by five rows of icon, claim and one
line of proof: continuous scoring (30 seconds), people and machines in one view, acting not just alerting (under 60 seconds),
protection from day one, and evidence for every decision.

## Round 4: statements rewritten in the enterprise style (December 2026)

The model is Okta's posture management and threat protection pages, which the user supplied. Their statements are complete
sentences that open with a verb and say what happens, to what, across what scope. For example: "Continuously scan for risks
across all human and non-human identities. Then, prioritize vulnerabilities by impact and streamline remediation."

We wrote our own sentences in that style and did not copy Okta's wording.

Taglines (chosen by the user):
- Flap: Protect Every Identity. Secure Every Access.
- The gap: Identity Is the New Battleground.
- How it works: Identity security for the SOC.
- Platform: Prevent identity breaches before, during and after sign-in.

From the Canva cybersecurity brochure templates we took the "industries we serve" idea, used as
"Trusted by banks and government" above the client logos.

## Round 5: "Why adapID AI CIRM" as a bento of proof tiles (December 2026)

Research: Dribbble searches for bento grids, "why choose us" sections and cybersecurity feature sections, plus the
1Password, Wiz and Vanta home pages. On a dark background, the attractive versions use tiles, not lists. Each tile carries
one big number or one small visual (a ring, a gauge, a line), a short title and one line of text. 1Password's "facts" and
"everything you need" tiles are the closest model.

The flap now holds five tiles:
- A full-width 30s tile with a score line that stays flat and then spikes to "94 · held".
- Two half-width tiles: <60s ("Takeover stopped") and Day 1 ("Instant baseline").
- A full-width "Every identity, one view" tile with five identity-type icons.
- A slim "Audit-ready" strip.

The score line is a diagram, not a product screen.

## Round 6: SAP case, verified stats, ISPM + ITDR in How it works (December 2026)

- **SAP case.** Rewritten to the November 2026 GitHub incident. Der Spiegel reported stolen employee tokens were used to copy and alter source code, an incident SAP calls "Project Granite". SAP confirmed only "suspicious activity" and has not confirmed the token theft, so the copy says "reportedly". Source: https://www.helpnetsecurity.com/2026/11/30/sap-breach-github/
- **Stats checked:**
  - 71%: Sophos, State of Identity Security 2026 (70.9%, n=5,000).
    https://www.sophos.com/en-us/press/press-releases/2026/05/71-percent-organizations-suffered-identity-breach-state-of-identity-security-2026
  - 82:1: CyberArk, 2025 Identity Security Landscape.
    https://www.businesswire.com/news/home/20250423817886/en/Machine-Identities-Outnumber-Humans-by-More-Than-80-to-1-New-Report-Exposes-the-Exponential-Threats-of-Fragmented-Identity-Security
  - ₹25.5 Cr: IBM, Cost of a Data Breach 2026, India (up from ₹22 Cr in 2025). Checked against press coverage only, not the IBM newsroom page.
    https://www.business-standard.com/technology/tech-news/india-s-average-data-breach-cost-hits-record-25-5-cr-in-2026-ibm-report-126080301193_1.html
- **How it works.** Now two groups:
  - ISPM (Discover, Assess)
  - ITDR (Detect, Respond)

  The meter labels were replaced with four response tiers: Trusted, Verify, Contain and Cut off. The live 94 session is highlighted in the Cut off tier.
- **Why card.** "Stops threats like account takeover and token replay automatically." The audit card now reads "Answer every audit with evidence", with Who, What, When, Why and Action taken chips.

## Round 7: How it works, live score replaced (December 2026)

- **What replaced the score table.** A white "case" card, the only light surface on the panel, so it reads first after the headline. It shows what the SOC receives with every incident: the timeline, the reason for each point of risk, and each action with its policy. Below that is a CERT-In "6 hrs" band.
  - Why: practitioner research shows the SOC's bottleneck is investigation and "time-to-context", not detection.
  - The CERT-In directions of 28 April 2022 require incidents to be reported within six hours. This is the India-specific pressure our bank and government buyers feel. Our own CIRM product page already says the case evidence shortens this report.
- **ISPM linked to ITDR.** A dashed connector between the two groups reads "Reach and gaps feed the live risk score". This shows one system rather than two lists, and the CIRM page supports it ("what each identity can reach ... new privilege it has gained" is a scoring signal).
- **Discover.** Now names its sources: identity provider, HR, cloud, SaaS.
- **Respond.** Now reads "through the identity provider you already run". The footer line was dropped because this says it.
- **Gap panel.** The conclusion is now a callout with the line "Only behaviour after sign-in gives them away", which sets up the inside panels.
- **Sign-off needed.**
  - That the case contents (timeline, reasons, actions with policy) exist in the product today.
  - The CERT-In wording.

## Round 8 (December 2026)

- **SAP.** Copy now reads "...stolen employee tokens to access SAP's GitHub repositories". The source-code alteration claim was removed.
- **Audit card.** Now "Stay audit-ready, every day." with chips for RBI, SEBI, CERT-In and the DPDP Act.
  - The pattern follows how ISPM vendors (Delinea, Omada, Rapid7) talk about compliance: continuous evidence, mapped to named regulations.
  - The regulators come from our own Why page ("Regulatory evidence for RBI, SEBI and the DPDP Act"). Sign-off needed that this applies to adapID.
- **How it works.**
  - The ISPM/ITDR acronyms were removed. The group labels are now "Before an attack" and "During a session", the same wording as the Why and Platform panels.
  - The Respond step is now "Respond and remediate", with "and remediate" in accent. Its chips (end sessions, revoke tokens, disable keys) come from the CIRM page.

## Round 9

- **Audit card.** Reverted at the user's request to "Prove every decision. Each action is logged with its reason, ready for your SOC and auditors."
- **Regulator chips removed.** This also removes the unverified mapping to RBI, SEBI and the DPDP Act.

## Round 10

- **Logos.** Now two rows under "Trusted by leading institutions":
  - Canara Bank, Karnataka Bank, DCB Bank, MeitY
  - NCRTC, CCoE, Bhaktivedanta, IIIT Hyderabad

  All appear on the site's customer list. IIT Kanpur and IIT Mandi were skipped: their crest logos are unreadable at 19px.
- **Cover.** "Identity risk · NHI security" removed.

## Round 11: larger type

- **Small sizes raised by 0.5 to 1px:**
  - 8 to 9px
  - 9 to 9.5px
  - 10.5 to 11px
  - 11.5 to 12px

  Body text is now about 8.3pt and footnotes 6.75pt.
- **Room made for the larger type:**
  - Assess and Detect cut to one-line copy.
  - Spacing tightened in the flap bento and the gap stats.

## Large-type version

`trifold-b-large.html` is a second version with small text one step larger: body text 12px (9pt).

To fit, it carries less than the standard version:
- **The gap:** shorter sources line; no "Only behaviour after sign-in" line.
- **How it works:**
  - Assess copy is one line.
  - Two chips per step.
- **Back:** "Your SOC's audit trail".
