# 36-agentic-enterprise-blueprint

URL: https://www.okta.com/solutions/secure-ai/agentic-enterprise-blueprint/
Title: Secure Your Agentic Enterprise: AI Security Blueprint | Okta
Meta description: "Secure your AI agents before they scale. Explore Okta’s blueprint for the secure agentic enterprise and discover how to manage, govern, and control AI identity."
Page height: 28920px. Screenshots: 14 viewport shots; elements: el-blueprint-architecture.jpg, el-table.jpg

## Page job
Long-form whitepaper-as-web-page with sticky TOC: principles, reference architecture, board questions.

## Best sentences (verbatim)
- "Gartner predicts that by 2028, an average global Fortune 500 enterprise will have over 150,000 agents in use"
- "Security cannot be retrofitted at the model or network layer alone."
- "The Governance Gap: Five Questions Every Board Is Asking"
- "Every hosted agent is a distinct security identity, not an afterthought."
- "Access is scoped to each task, not standing."
- "Delegation is traceable end-to-end."
- "Agent Runtime is isolated and monitored, not just provisioned."

## Interface / visual ideas to borrow -> our page
- Dense reference-architecture diagram on navy: 4 columns (Where are my agents? / What can they do? / What are they doing? / How do I respond?) with sub-boxes, plus posture, governance, telemetry rails (el-blueprint-architecture.jpg) -> Zenstra reference architecture graphic.
- Principle statements in 'X, not Y' form -> Zenstra principles list ('Every tool call is authorised, not assumed').
- Sticky TOC + long-form web whitepaper -> /blogs pillar page 'DPDPA compliance guide' or 'Securing AI agents in Indian enterprises'.
- Comparison table (el-table.jpg) -> Zenstra maturity model table.

## Icons / illustration style
Navy blueprint grid with cyan outlines -- 'architectural drawing' style.


## Section-by-section structure (verbatim, auto-extracted in DOM order)

h1/h2 = section starts; CTA = link/button labels.

- h3: Table of Contents
- h3: TABLE OF CONTENTS
- CTA: Executive Summary
- CTA: 1. Introduction
- CTA: 2. Blueprint Principles
- CTA: 3. Blueprint Reference Architecture
- CTA: 4. Operationalizing with Global System Integrators (GSIs)
- CTA: 5. Conclusion: Shaping the Future of AI Security
- CTA: Blueprint in Action
- CTA: Best Practices for Getting Started
- h3: SHARE
- p: The traditional enterprise security perimeter is being challenged in the face of AI agents. Experimental LLM chatbots have given way to autonomous, multi-step agentic workflows in barely two years. Software used to do what it was told; now it decides, acts, and connects on its own. That autonomy offers real business value, but introduces a governance challenge most security teams are not yet equipped to manage.
- p: Gartner predicts that by 2028, an average global Fortune 500 enterprise will have over 150,000 agents in use, up from less than 15 in 2025, generating significant agent sprawl, IT complexity and management challenges. These agents don't just display data. They reason, route, call downstream APIs, spawn sub-agents, and execute multi-step operations across numerous enterprise systems.
- CTA: Gartner predicts
- p: Without a unified architectural standard, organizations face a widening identity, security, and governance gap: shadow agents multiply, credentials get inherited across trust boundaries, and execution goes uncontained. The Blueprint Alliance reference architecture is an open, multi-vendor framework, published for open community use, that shifts security from the network perimeter to a unified, zero-trust, agentic control plane, giving technology leaders a concrete way to scale agentic deployments without losing control.
- p: For decades, enterprise security relied on a clear separation between human identities (managed via IAM, MFA, SSO) and machine identities (managed via static service accounts, API keys, or cloud-based compute services). Autonomous AI agents collapse this dichotomy. When an AI agent acts on behalf of a human employee, inherits access privileges, queries vector databases, and triggers financial transactions, it is an active business entity, not just code in a service account.
- p: Security cannot be retrofitted at the model or network layer alone. It has to be anchored in an agentic control plane that continuously governs visibility, connectivity, and execution.
- h3: The Governance Gap: Five Questions Every Board Is Asking
- p: AI agents are multiplying faster than most security teams can keep track of. Gartner predicts that by 2028, an average global Fortune 500 enterprise will have over 150,000 agents in use, up from less than 15 in 2025, generating significant agent sprawl, IT complexity and management challenges. Only 13% of organizations think they have the right AI agent governance in place. That gap is why cybersecurity and compliance committees keep coming back to the same five questions.
- li: Where are our AI agents, and who owns them?
- li: How do we restrict what agents can execute and stay on task?
- li: Can we audit and explain autonomous decision-making after the fact?
- li: What is our data exposure and third-party risk across the agent supply chain?
- li: Do we have a verified kill switch and rollback plan if an agent goes rogue?
- p: These five questions map onto the four pillars of the Blueprint reference architecture in Section 3. Discovery and identity registration answer question one, Access Management answers question two, Runtime Authorization and Monitoring answers questions three and four, and Active Containment answers question five. Answering these five questions with evidence, not just assurances, lets a CISO safely accelerate agent adoption while matching control depth to regulatory and operational exposure. Those who cannot remain vulnerable to significant and increasing security incidents.
- p: These questions serve as a diagnostic tool to evaluate risk rather than a uniform checklist. Security requirements naturally vary by operational scope, as a read-only productivity assistant does not need the same containment controls as an agent executing financial transactions. Diagnosing which risks actually apply allows security teams to match controls to real-world exposure. This keeps organizations from over-engineering low-risk deployments and slipping into multi-month approval delays, while ensuring high-risk agents receive appropriate operational boundaries.
- p: The Blueprint Alliance framework extends zero trust to agents: treat them as first-class identities, not as code, credentials, or an afterthought bolted onto the human identity stack. These six principles hold up everything that follows.
- p: Every hosted agent is a distinct security identity, not an afterthought. Agents get provisioned, authenticated, and de-provisioned with the same rigor as employees and service accounts. No exceptions for pilots, no exceptions for internal tools. Local runtimes operate under specialized endpoint containment rather than formal identity-directory registration.
- p: Access is scoped to each task, not standing. While task-scoped dynamic grants represent the aspirational goal, practical implementations pair short-lived task grants with resilient baseline permissions to balance overhead.
- p: Delegation is traceable end-to-end. When a human delegates to an agent and that agent spawns a sub-agent, the chain of accountability must survive each hop. Every action should trace back to the human or process that authorized it. While end-to-end multi-hop delegation remains an aspirational target given today's tooling, this blueprint defines the reference trajectory as standards mature.
- p: Agent Runtime is isolated and monitored, not just provisioned. Access decisions made at setup time are necessary, not sufficient. The blueprint requires continuous observation across execution runs to establish behavioral baselines, not just what it was granted.
- p: Containment is instant and reversible. Every agent, regardless of vendor or platform, needs a targeted kill switch that can suspend, quarantine, or terminate it in real time, with a clear way back. Pairing continuous behavioral monitoring with a structural execution boundary closes the gap between 'authorized' and 'safe' by containing the blast radius the moment an agent deviates from its baseline.
- p: Governance adapts at the velocity of AI. Static security policies cannot keep pace with rapidly evolving agentic capabilities and governance has to catch what policies alone can’t anticipate. This blueprint operates as an adaptable architecture that scales alongside emerging agent behaviors, pairing static permission ceilings with dynamic real-time scoping, allowing organizations to maintain hard guardrails while adapting access to context.
- p: Together, these six principles extend zero trust to a new class of identities: agents that operate constantly, persistently, and autonomously across the enterprise. Get them right, and the identity, security, and governance gap closes.
- p: Fill out the form to access this content.
- p: The Blueprint Reference Architecture grounds agentic enterprise security in four operational questions required to govern autonomous execution, each mapping to a pillar of the reference architecture:
- li: Where are my agents?
- li: What can they do?
- li: What are they doing?
- li: How do I respond?
- p: Spanning all of these questions is the need for a strong foundation of execution context and risk signals, fed continuously by runtime telemetry, logging, and observability. Together, these act as the connective tissue that enables the system to see risk patterns, and respond in concert.
- h3: 3.1 Pillar 1: Where are my agents? (Development, Discovery & Identity)
- p: The foundational challenge of securing the agentic enterprise is visibility. Organizations cannot govern or protect what they do not know exists. This pillar establishes a comprehensive tracking capability across all corporate environments to identify, catalog, and evaluate every AI agent traversing the corporate infrastructure, whether sanctioned or unmanaged. This pillar concludes by registering validated agents as governed identities with accountable owners, producing the authoritative inventory that Pillar 2 binds access policies to.
- h4: 3.1.1 AI Agent Discovery
- p: AI Agent Discovery serves as the continuous detection mechanism for the enterprise agent footprint. It maps the complete lifecycle of agents from internal engineering pipelines to external third-party integrations, ensuring that no active model or autonomous process operates in a blind spot.
- p: This component focuses on internal engineering environments where proprietary agents are actively built, trained, and tuned. Securing the development pipeline helps ensure security-by-design before an agent ever interacts with production data.
- p: Agent Type: Who built it?
- p: Agent Category: Who is it for?
- p: Ingestion Channel: How is it found?
- p: Employees naturally turn to unapproved AI tools to optimize their workflows, introducing compliance, data exfiltration, and operational security risks. Shadow AI Discovery actively scans corporate perimeters to detect unauthorized agent deployments and usage. Discovery and monitoring capabilities should be implemented in accordance with applicable privacy, employment, labor, works-council and data-protection requirements, with appropriate transparency, proportionality, data minimization, retention and access controls.
- p: Once discovered, agents must be continuously evaluated. AIASPM provides the diagnostic layer that assesses risk profiles, configuration hygiene, and known software weaknesses across the entire agent inventory.
- p: Where Agent Import (Section 3.1.1.2) captures provenance and metadata during discovery, the Agent Directory is the authoritative identity repository where cryptographic credentials, ownership, and policy entitlements are formally registered and maintained for all validated, enterprise-hosted agents. Registration is the boundary between a discovered agent and a governed one, and it is the prerequisite for every access decision in Pillar 2.
- p: Agent Classes: What role does it play?
- p: Identity Substrate: What proves it’s really that agent?
- h3: 3.2 Pillar 2: What can they do? (Access & Entitlements)
- p: Autonomous agents are fundamentally designed to act, which requires them to connect to data, APIs, and systems. Building on the verified identities established in Pillar 1, this pillar defines the boundaries and permissions that govern how agents interact with corporate resources across both direct human-delegated sessions and complex, multi-agent workflows, augmenting legacy human-centric models with machine-to-machine AI governance.
- h4: 3.2.1 Access Policies (Define access policies)
- p: Access Policies specify the operational boundaries for what an identity-verified agent is allowed to read, write, or execute. Given the unpredictable nature of generative AI outputs, these policies must be deeply contextual and adaptive.
- h4: 3.2.2 Governance
- p: Governance provides the compliance baseline and continuous oversight loop, using automated tooling rather than manual rubber-stamp reviews to keep agent privileges aligned with the principle of least privilege at agent velocity.
- h3: 3.3 Pillar 3: What are they doing? (Runtime Authorization & Control)
- p: Visibility and identity are ineffective without inline runtime monitoring and enforcement. This pillar focuses on intercepting, inspecting, and authorizing agent actions in real time as they execute tasks, ensuring they do not engage in malicious behavior, mishandle sensitive data, or compromise critical enterprise targets.
- h4: 3.3.1 Runtime Authorization and Monitoring
- p: Runtime Authorization and Monitoring serves as the active inspection layer for live agent sessions. It sits directly in the execution path, analyzing both the inputs flowing into the agent and the actions or outputs radiating back out.
- p: Monitoring provides deep observability, threat detection, and active enforcement, scanning runtime telemetry for anomalous behavior, data leakage, and external exploitation attempts, and applying controls such as sandboxing and endpoint isolation in real time.
- p: 3.3.1.3 Continuous Intent and Alignment Enforcement
- p: Continuous intent and alignment enforcement determines whether an agent remains within the boundaries of its delegated task throughout execution or has drifted into unauthorized purpose expansion. It complements initial access policies: intent-based policy determines what an agent may initially access, whereas continuous alignment enforcement evaluates whether evolving, multi-step behaviors remain appropriate over time.
- p: Key capabilities include:
- h4: 3.3.2 Resource Access
- p: Resource Access delineates the actual blast radius of an agent. It categorizes the diverse downstream targets that an agent can interact with, helping ensure that appropriate security wrappers surround every interface.
- p: Target Resources represent the destinations of an agent's actions. Whether pulling context or pushing changes, these endpoints must be continuously cataloged and defended.
- h3: 3.4 Pillar 4: How do I respond? (Active Containment)
- p: The final pillar of the blueprint transforms telemetry into immediate containment. When monitoring systems flag anomalous behavior, compromised credentials, or a prompt-injection attack, the enterprise must have highly automated, surgical mitigation mechanisms that favor proportional, least-disruptive responses (rate-limiting, quarantine) over destructive actions that could cause a self-inflicted outage.
- h4: 3.4.1 Response/Enforcement (Throttling & Containment)
- p: The automated operational control loop is designed to respond to risk signals in real time. It acts as a coordinated control layer, not a single centralized chokepoint, executing targeted, proportional security responses across the entire technical stack.
- p: Enforcement is most effective when paired with a standardized notification protocol: the system that detects risk publishes a Kill Switch event, the subscribing systems act, and the outcome is published back as a confirmation signal.
- h4: 3.4.2 Access Recovery
- p: A kill switch is only half the control loop: every containment action needs a matching path back to a verified, last known good state. Access Recovery governs how a contained, quarantined, or terminated agent is restored to service, confirming that reinstatement is deliberate, documented, and traceable, rather than an automatic reversal of the enforcement action. Fully automated, standardized recovery workflows remain a target state; most organizations today still require manual sign-off at one or more of the steps below.
- h3: 3.5 Cross-Cutting Foundation Components
- p: These architectural layers do not live in silos; they sit underneath and across all four pillars, serving as the tissue that connects visibility, identity, monitoring, and response into a unified security fabric.
- h4: 3.5.1 Execution Context & Risk Signals
- h4: 3.5.2 AI Agent Telemetry, Logging, and Observability
- h4: 4.1 Deployment Advisory & Architecture Enablement
- p: GSIs translate the four pillars into a sequenced, organization-specific rollout rather than a simultaneous, all-at-once deployment. This includes:
- h4: 4.2 Standardized Risk Scoring Matrices
- p: Not every agent warrants the same level of control depth, and GSIs provide calibrated scoring frameworks that prevent organizations from over-engineering low-risk deployments or under-protecting high-risk ones. This includes:
- h4: 4.3 Continuous Lifecycle Management
- p: Agent governance is not a one-time certification; GSIs operate the ongoing lifecycle processes that keep the Agent Directory and Access Policies accurate as the environment changes:
- h4: 4.4 Regulatory & Compliance Alignment
- p: GSIs bridge the architecture to the specific regulatory regimes an enterprise operates under, translating technical controls into evidence designed to support regulatory, compliance, and audit requirements:
- h4: 4.5 Sector-Specific Playbooks
- p: Control requirements vary by sector, requiring GSIs to maintain playbooks tailored to distinct operational environments:
- p: Founding members continuously update these playbooks as joint interoperability results are published, verifying the operating model adapts alongside emerging agentic capabilities.
- p: The Blueprint Alliance governs agent behavior at production runtime. Built directly into the enterprise stack rather than retrofitted as an external layer, this architecture provides the structural safeguards required to deploy agentic automation safely at scale.
- p: By regularly publishing joint interoperability results and reference integrations, the Alliance delivers an evolving, multi-vendor ecosystem that moves at the speed of agentic innovation.
- p: The five scenarios below show how the pillars in Section 3 work together in practice. Each is a composite, built from patterns seen across early Alliance engagements rather than any single named customer. These composites illustrate the architecture's intended behavior; they are not evidence of deployed outcomes at Alliance-member scale today. Read them as the architecture in motion, not a case study of one deployment.
- p: Turning access reviews into a continuous process. During each continuous access-certification cycle, a Global System Integrator's managed service pulls the full Agent Directory and Access Policies state through the blueprint's open telemetry layer, flags agents whose owners have left the company, and routes Separation of Duties exceptions to the right system owner. A manual, spreadsheet-driven review becomes a continuous, audit-ready workflow.
- p: You don't need every capability in this blueprint on day one. Here's the order Alliance member deployments have actually followed.
- p: Stand up unified logging and telemetry first. You cannot debug policy enforcement or baseline behavior without a single, normalized log lake; treat this as the prerequisite beneath every step below.
- p: Then start with discovery, not policy. You can't govern what you can't see. Stand up Shadow AI Discovery and an initial Agent Inventory before you write a single access policy. Most teams are surprised by how many agents are already running.
- p: Register before you restrict. Bring all discovered agents into a single Agent Directory with verified identities and owners before you layer on fine-grained or intent-based policies. A policy on an unregistered agent is a policy on nothing.
- p: Layer authorization. Fine-grained (FGA) and relationship-based (ReBAC) controls have to be in place before intent-based authorization can correctly scope down agent permissions.
- p: Instrument runtime before you automate the response. Deploy monitoring, tracing, and DLP/output filtering widely enough to establish a real behavioral baseline before wiring automated enforcement to Risk Signals. Automate containment against noisy or incomplete telemetry, and false positives will erode trust in the whole system.
- p: Pressure-test the kill switch before you need it. Validate token revocation, session termination, and network quarantine against a non-production agent on a regular cadence. A kill switch you've never tested is a hypothesis, not a control.
- p: Treat governance as continuous, not a project. Access Reviews, Access Requests, and Separation of Duties checks should run on the same cadence as human identity governance, not as a one-time agentic AI initiative. A Global System Integrator can help make that shift from project to operating model.
- p: ABOUT THE AUTHOR
- p: Authored by the founding members of the Blueprint Alliance
- p: A cross-industry reference architecture for CISOs, CIOs, CTOs, and Enterprise Security Architects
