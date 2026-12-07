# Copy bank for the adapID brochure: how Okta states it, and how we state it

Source: the okta.com captures in `research/okta/` (29 Nov 2026). Pages used: Identity Threat Protection (04), ISPM (05), Non-human identities (08), Identity Governance (13), Privileged Access (14), Adaptive MFA (16), Lifecycle Management (17), End-to-end identity protection (24), Regulatory compliance (37).

## Read this first

- **Column "Okta (verbatim)"** is Okta's exact wording. Use it as a model for tone and structure. **Do not print it word for word.** Their sentences are copyrighted marketing copy, some phrases are product names they own (Universal Logout, Okta AI, ThreatInsight), and copying a competitor's lines into our brochure is easy for a buyer or a lawyer to spot. `research/okta/README.md` sets the same rule.
- **Column "adapID (ready to use)"** keeps Okta's structure and industry terms, but every claim is true of adapID (from `website/src/data` and the CIRM and NHI product pages). Copy these directly.
- **Industry terms** (section 12) are shared vocabulary, not Okta's property. Use them freely.

---

## 1. Headline / hero

| Okta (verbatim) | Page | adapID (ready to use) |
|---|---|---|
| "Continuously assess user context and automatically respond to identity threats across your ecosystem." | ITP | Continuously assess every identity's risk and automatically respond to identity threats across your stack. |
| "Take control of your identity sprawl" | ISPM | Take control of identity sprawl, human and machine. |
| "Secure non-human identities at scale" | NHI | Secure every machine identity in AWS, at scale. |
| "Automate threat response with real-time identity protection" | E2E | Real-time identity protection, with response you control. |
| "Shift from chasing fires to proactively preventing breaches." | ISPM | Stop chasing alerts. Stop the breach that starts with a trusted identity. |
| — | — | Know the moment a trusted identity stops acting like itself. *(our own line, from the CIRM page)* |

## 2. Problem / challenge

| Okta (verbatim) | Page | adapID (ready to use) |
|---|---|---|
| "Identity is the leading attack vector in increasingly complex environments" | ITP | Identity is now the primary attack surface. Most breaches begin with a login that looks valid. |
| "Traditional solutions are falling short" | E2E | Why existing controls fall short |
| "Today's threats move faster than manual investigation." | E2E | Identity attacks move faster than manual investigation can follow. |
| "Disconnected tools create high-volume, low-context alerts that overwhelm security teams, delay containment, and give attackers the advantage." | E2E | Disconnected tools raise alerts without the reason behind them. Containment waits while the stolen session is still in use. |
| "Can't get ahead of risk" / "Manual response is too slow" / "Alerts lack critical context" | E2E | Three challenge headings we can mirror: **Authentication is a moment, sessions last hours** · **Identity sprawl outpaces governance** · **Alerts without action** |
| "More machines mean more unseen threats" | NHI | Machine identities now outnumber people, and most hold far more access than they use. |
| "Non-human identities often have "keys to the kingdom" and are frequently unmanaged, with static, long-lived credentials." | NHI | Service accounts, roles and access keys often hold broad access, have no owner and use static, long-lived credentials. |

## 3. Statistics (sourced)

Okta cites third-party figures with footnotes. We do the same, with sources we already use on the website.

| Okta used | Source Okta cites | What we use instead |
|---|---|---|
| 80+% of all data breaches stem from attacks on identity | Verizon DBIR 2024 | **₹25.5 Cr**: average cost of a data breach in India, 2026, the highest on record (IBM Cost of a Data Breach Report 2026) |
| 1.9 billion session cookies stolen from Fortune 1000 employees in 2022 | SpyCloud, 2023 | **82 : 1**: machine identities for every human identity (CyberArk Identity Security Landscape 2025) |
| 50 to 1: NHIs outnumber human identities | (footnoted) | **94%**: success rate of identity-centric attacks in our analysis (Deep Algorithms research, 2026) |
| 10 key NHI risks identified by OWASP in 2025 | OWASP | **0**: average alerts raised while those attacks ran (Deep Algorithms research, 2026) |

If we want the Verizon or SpyCloud figures, quote them from the original reports and cite those reports, not Okta.

## 4. Solution overview

| Okta (verbatim) | Page | adapID (ready to use) |
|---|---|---|
| "Okta seamlessly integrates identity signals with intelligence from your SaaS and security solutions to continuously detect emerging threats and automate responses." | ITP | adapID combines signals from your identity provider, HR, EDR, email, SaaS and cloud logs into one risk score per identity, and acts through the controls you already run. |
| "Move from alert to action" | E2E | From identity alerts to identity risk management. |
| "Turn compounding chaos into clear control" | NHI | One inventory, one risk score, one policy for every identity. |
| "Continuously scan for risks across all human and non-human identities (NHIs). Then, prioritize vulnerabilities by impact and streamline remediation." | ISPM | Every identity, human and machine, scored and ranked, with the fixes that remove the most risk first. |

## 5. Benefits (3–4 short pillars)

| Okta (verbatim) | Page | adapID (ready to use) |
|---|---|---|
| **Always on protection**: "Stay ahead of identity threats with continuous monitoring and AI-driven detections throughout user sessions." | ITP | **Continuous protection**: every session re-scored as it happens, not only at sign-in. |
| **Automated threat response**: "Take immediate action with flexible, adaptive security controls to stop threats in real-time." | ITP | **Response in seconds**: step up, hold or revoke access by your policy. |
| **Connected security intelligence**: "Break down silos by unifying intelligence from across your tech stack for smarter access decisions." | ITP | **One score from every signal**: IdP, HR, EDR, email and cloud logs in a single risk score, with its reasons. |
| "Deploy in minutes and get stronger security up and running right away." | ISPM | **Value from day one**: read-only connectors and transfer learning, with no long baselining period. |

## 6. ITDR capabilities (maps to adapID CIRM)

| Okta (verbatim) | Page | adapID (ready to use) |
|---|---|---|
| **Unlock protection that never sleeps**: "Enforce ongoing protection against identity threats like session hijacking and token theft. Okta continuously monitors user behavior, device health, and other contextual signals, enabling agile, real-time risk assessment." | ITP | **Continuous risk evaluation**: adapID reads behaviour, device health and context throughout the session and re-scores the identity the moment any of them changes, catching session hijacking and token theft after sign-in. |
| **Enable automated, real-time threat responses**: "Continuously assess policy configurations to drive actions based on changes in identity, device, or user context" | ITP | **Risk-based response**: when the score crosses your threshold, adapID steps up MFA in Okta, Entra ID or your own IdP, holds the session, or revokes it. |
| **Enforce secure, universal session termination**: "Instantly terminate sessions across all supported apps and devices to block unauthorized access when a threat is detected or during personnel changes." | ITP | **Session termination across connected apps**: end the session and revoke tokens in every connected app, and open a case with the timeline and evidence attached. |
| **Uncover actionable insights from the noise** | ITP | **Explainable by design**: every point of risk comes with its reason in plain language, for analysts and auditors. |
| **Amplify threat insights from your ecosystem** | ITP | **Signals from your whole stack**: identity provider, email, endpoint, device and cloud logs feed one risk engine. |
| "Okta detects risk signals and triggers automated actions like step-up MFA, account suspension, or session revocation across connected apps." | E2E | adapID detects risk mid-session and triggers step-up MFA, a session hold or session revocation across connected apps. |
| "Precision risk response … Instead of a simple deny, ITP can take precise actions like requiring a re-authentication with phishing-resistant MFA or terminating user sessions. This stops attackers while minimizing the impact on legitimate users' productivity." | ITP FAQ | A response sized to the risk: low risk passes unnoticed, rising risk asks for proof, high risk is held or revoked. Attackers are stopped; legitimate users keep working. |
| FAQ: "Can ITP detect session hijacking?" … "monitoring for things like 'impossible travel' and sudden changes in device posture or network context." | ITP FAQ | Impossible travel, first-seen devices and replayed session tokens are caught after sign-in. |
| "Rather than simply generating more alerts, it turns identity-risk signals into automated access decisions and remediation actions" | ITP FAQ | Detection raises an alert. Risk management changes the outcome. *(our own line)* |

## 7. ISPM / posture capabilities (maps to adapID identity posture view and NHI Security)

| Okta (verbatim) | Page | adapID (ready to use) |
|---|---|---|
| "Go beyond simple lists. From human users to AI agents, visualize the complex relationships between all your identities and their corresponding permissions." | ISPM | See what every identity can reach and what it actually uses, not just a list of accounts. |
| "Quickly spot and resolve your most urgent identity security issues, mapped to known best practices and prioritized based on attack chains and consolidated context." | ISPM | Every identity risk, ranked in one view, so your team fixes the few that matter first. |
| "Identify shadow admin accounts and permissions, and enforce least privilege." | ISPM | Find unused and shadow admin rights, and enforce least privilege based on real usage. |
| "Continuously scan and analyze your organization's identity graph to detect access points without MFA, and identify local accounts." | ISPM | Find MFA gaps, weak password hygiene and over-privileged accounts across every source. |
| "Easily identify offboarded users who still have active access" | ISPM | Leavers who still have access, and still use it, stand out. |
| FAQ: "identifies 'dormant' accounts that have not been used for 90 days" | ISPM FAQ | Permissions and keys unused in 90 days of CloudTrail are listed for removal. |
| FAQ: "'permission creep', where users have more access than their current role requires … reducing the potential blast radius" | ISPM FAQ | Remove permission creep and reduce the blast radius of any compromised identity. |
| AWS card: "Understand and validate MFA bypass and least-privilege access to virtual machines, databases, and S3 buckets by identities and API keys." | ISPM | Map what every role, user and access key can reach in AWS, and what it really uses. |

## 8. Non-human identities (maps to adapID NHI Security for AWS)

| Okta (verbatim) | Page | adapID (ready to use) |
|---|---|---|
| "Protect your ever-growing network of service accounts, tokens, AI agents, and more." | NHI | Every IAM role, user, access key and workload identity across your AWS accounts and regions, found. |
| **Bring every asset to light** | NHI | **Complete NHI inventory**, including identities with no owner, no recent use or no tag. |
| **Deploy smart defenses**: "Using automated risk scoring and policy automation…" | NHI | **Risk-scored and baselined**: an owner, a risk level and a usage score for every machine identity, with normal behaviour learned for 26 AWS workload families. |
| "From tokens to workloads, you can now govern, rotate, and restrict access through one policy engine, without slowing innovation." | NHI | Rotate old keys, remove unused permissions and give every identity an owner, without slowing a single deploy. |
| FAQ: "Can Okta discover 'Shadow' service accounts?" | NHI FAQ | Discover shadow service accounts and keys nobody remembers creating. |
| "Okta tackles OWASP's top 10 NHI risks" | NHI | Built to address the core OWASP Non-Human Identities Top 10 risks: improper offboarding, secret leakage, overprivileged NHIs, insecure cloud deployment, long-lived secrets and NHI reuse. |

## 9. Adaptive / step-up (supporting lines)

| Okta (verbatim) | Page | adapID (ready to use) |
|---|---|---|
| "Create contextual access policies that assess devices, networks, locations, user behavior, IP addresses, and more." | Adaptive MFA | Policies that read device, network, location and behaviour, applied all session long. |
| "Reduce user friction by … requiring step-up authentication only for sensitive apps and scenarios." | Adaptive MFA | Stronger checks only when risk rises, so normal work is never interrupted. |
| "Mitigate the risk of session hijacking by automatically re-evaluating your device's security state after establishing your SSO session." | Adaptive MFA | Device and session risk re-evaluated after sign-in, not just at the door. |

## 10. Lifecycle / governance (supporting lines)

| Okta (verbatim) | Page | adapID (ready to use) |
|---|---|---|
| "Automate the joiner, mover, and leaver process" | Lifecycle | Joiner, mover and leaver context from HR, so access is always read against role. |
| "Catch privilege creep and proactively reduce standing access" | Governance | Catch privilege creep and remove standing access nobody uses. |
| "Trigger access reviews in response to threat signals" | Governance | Risk changes trigger action, not just a quarterly review. |

## 11. Compliance and CTA

| Okta (verbatim) | Page | adapID (ready to use) |
|---|---|---|
| "Streamline compliance and stay audit-ready" | Compliance | Audit-ready by design: every score and action logged with its timeline and evidence. |
| "Without real-time visibility and automated remediation, it's a challenge for teams to map misconfigurations or fix violations quickly." | Compliance | Evidence ready for review, audit and the six-hour CERT-In report. |
| "Let's get you going" / "Start a free trial or talk with us — the next step is all yours." | ITP, ISPM | See adapID on your own identity data. A Deep Algorithms engineer connects a read-only sandbox and walks you through the findings in 30 minutes. |

## 12. Industry terms we can use freely

Identity threat detection and response (ITDR) · identity security posture management (ISPM) · continuous risk evaluation · in-session protection · real-time risk assessment · session hijacking · token theft / token replay · impossible travel · step-up authentication · phishing-resistant MFA · session termination / session revocation · identity sprawl · attack surface · blast radius · least privilege · standing access · privilege creep / permission creep · shadow admins · dormant accounts · offboarded users with access · non-human identities (NHIs) · machine identities · service accounts · workload identities · long-lived credentials · secret leakage · OWASP NHI Top 10 · joiner, mover, leaver · zero trust · audit-ready · read-only · agentless.

**Do not use (Okta product names or trademarks):** Universal Logout, Okta AI, ThreatInsight, Identity Threat Protection (as a name), Okta Identity Governance, Secure Identity Integrations, "identity security fabric" (Okta's campaign phrase).

## 13. Okta's page pattern (the order a reader expects)

1. **Hero:** product name, one-sentence promise, CTA.
2. **Problem + stats band:** 2–4 footnoted numbers.
3. **Benefits:** 3 short pillars with line icons.
4. **Capabilities:** 4–6 items, each with a bold heading and 1–2 sentences.
5. **Integrations / partners:** logo strip.
6. **Proof:** customer quote with name and title.
7. **FAQ** in plain questions.
8. **CTA:** "talk to us".
