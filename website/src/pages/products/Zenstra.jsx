import { Page, Hero as EHero, Stats as EStats, Benefits as EBenefits, Faq as EFaq, Related } from '../../components/ent/Ent.jsx';
import { ZenScene } from '../../components/ent/scenes.jsx';

import AgenticSecurity from '../../components/AgenticSecurity.jsx';
import { HubSpokes } from '../../lib/nullmotion.jsx';
import { AgentConsole, AgentAccess } from '../../components/viz/refs.jsx';
import { Seo } from '../../lib/head.jsx';
import { PRODUCTS } from '../../data/products.js';
import { Icon, Reveal, SectionHead } from '../../components/ui.jsx';
import { CtaBand, ResearchRow } from '../../components/blocks.jsx';
import { Integrations, Compare, Explorer, LINKS } from '../../components/ProductKit.jsx';
import { ZenGateway, ZenInventory, ZenGrant, ZenMcp, ZenDetect, ZenRecord } from '../../components/viz/zenstra.jsx';
import { Logo, logoTitle } from '../../components/viz/kit.jsx';
import { Brand } from '../../components/Dash.jsx';
import ProductMark from '../../components/ProductMark.jsx';

const p = PRODUCTS.zenstra;

const CAPS = [
  { tab: 'Discover', anchor: 'cap-discover', icon: 'MagnifyingGlass', h: 'Every agent, including the shadow ones', p: 'Every agent, built or bought, in one inventory with an owner.', points: ['Copilot Studio, Claude, Cursor, n8n, LangGraph and more', 'Agents with no owner flagged for assignment', 'Ranked by what they can reach'], steps: [['Connect', 'Read-only connections to Copilot Studio, Claude, Cursor, n8n, LangGraph and your cloud accounts.'], ['Scan', 'Agents are found by what they are and what they touch, not by who registered them.'], ['Assign', 'Agents with no owner are flagged, assigned and ranked by access and behaviour.']], V: ZenInventory },
  { tab: 'Scope', anchor: 'cap-scope', icon: 'Fingerprint', h: 'An owner, a job and access that expires', p: 'The narrowest grant for each task. When the task ends, so does the access.', points: ['Wildcard roles replaced with task-sized grants', 'Standing keys removed', 'Risk explained in plain language'], steps: [['Declare', 'The owner states what the agent is for and which systems it may use.'], ['Grant', 'Zenstra issues the narrowest access for that task and no more.'], ['Expire', 'Access ends with the task. Renewal needs the owner, not the agent.']], V: ZenGrant },
  { tab: 'Enforce', anchor: 'cap-enforce', icon: 'ShieldCheck', h: 'Allow, hold or block, before the call runs', p: 'A gateway in your VPC checks each tool call against task, grant and policy in milliseconds.', points: ['No agent rewrite', 'Payloads never leave your cloud', 'Human approval where it counts'], steps: [['Intercept', 'Tool calls pass through the gateway. Agents are not rewritten.'], ['Decide', 'Each call is checked against the task, the grant and your policy.'], ['Act', 'Allow, block, contain the agent or send the call to a named approver.']], V: ZenGateway, props: { compact: true } },
  { tab: 'MCP', anchor: 'cap-mcp', icon: 'PlugsConnected', h: 'Trust MCP servers on purpose', p: 'Approved servers and tools per agent. Any changed tool definition is held.', points: ['Per-agent tool scope', 'Changed tools held with the difference shown', 'Unofficial servers kept out by default'], steps: [['Inventory', 'Every MCP server in use is listed with its source and the agents that call it.'], ['Approve', 'Owners allow-list servers and tools per agent. Everything else is blocked.'], ['Watch', 'A changed tool definition is held for review before any agent calls it.']], V: ZenMcp },
  { tab: 'Detect', anchor: 'cap-detect', icon: 'Pulse', h: 'Misuse of legitimate access, caught', p: 'A baseline per agent. Step outside the task, even with valid credentials, and it is contained.', points: ['Beyond what an access check allows', 'Containment by policy', 'Evidence attached'], steps: [['Learn', 'A behaviour baseline per agent: tools, volumes, destinations and timing.'], ['Spot', 'Departures from the baseline and from the declared task are scored and explained.'], ['Contain', 'Tokens are revoked or the agent paused, and the owner gets the evidence.']], V: ZenDetect },
  { tab: 'Prove', anchor: 'cap-prove', icon: 'ClipboardText', h: 'A record an auditor can read', p: 'Agent, task, policy and outcome on one tamper-evident line. Ready for SOC 2, ISO/IEC 42001 and DPDPA.', points: ['Tamper-evident chain', 'Policy version on every decision', 'PDF and CSV export'], steps: [['Record', 'Each decision is written as it happens, with the policy that produced it.'], ['Chain', 'Entries are linked so any edit or gap is visible.'], ['Export', 'Package evidence for auditors and regulators in one step.']], V: ZenRecord },
];

const FAQ = [
  { title: 'Do we have to rewrite our agents?', body: 'No. Tool calls pass through the Zenstra gateway, and discovery uses read-only connections to the platforms your teams already build on. Agents keep working as they are.' },
  { title: 'Where does Zenstra run?', body: 'The gateway runs inside your own VPC. Prompts and payloads stay in your cloud; Zenstra decides on the call and records the decision.' },
  { title: 'Which agents and platforms does it cover?', body: 'Copilots, cloud agents, workflow automations such as n8n and Zapier, coding agents such as Cursor and Claude, and the MCP servers they connect to, including shadow agents built without IT.' },
  { title: 'What do auditors get?', body: 'A tamper-evident decision record with the agent, its task, the policy version and the outcome for every action, exported as PDF or CSV.' },
  { title: 'How does it help against prompt injection and excessive agency?', body: 'It does not trust what the agent was told. Each tool call is compared with the agent’s declared task and grant, so an injected instruction to export data or call an unapproved tool is blocked, whatever the prompt said.' },
];

/* Three ways in, as zenstra.ai sets them out: an SDK for agents your teams
   build, a gateway in your own cloud, and an app that finds the AI on staff
   devices. Each card says where it runs and what it runs on. */
const WAYS = [
  { icon: 'Code', h: 'SDK', p: 'For agents your teams build: identity, task and every tool call checked inline.', code: 'zenstra.check(agent, task, call)' },
  { icon: 'Cloud', h: 'Gateway', p: 'In your VPC or Kubernetes cluster, deployed with Helm or Terraform on AWS, Azure or Google Cloud.', logos: ['aws', 'azure', 'gcp', 'kubernetes', 'terraform'] },
  { icon: 'Laptop', h: 'AI Discovery app', p: 'On Windows and macOS, deployed through Intune, Jamf or Kandji, to find the AI tools staff already use.', logos: ['windows', 'apple'] },
];
function Deployment() {
  return (
    <ol className="space-y-3">
      {WAYS.map((w, i) => (
        <Reveal as="li" key={w.h} delay={i * 90} className="card card-hover flex gap-4 p-5 md:p-6">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]" style={{ background: 'color-mix(in oklab, var(--color-zen) 16%, transparent)', color: 'var(--color-zen)' }}><Icon name={w.icon} size={22} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-semibold tracking-[-0.01em]">{w.h}</span>
            <span className="mt-1 block text-[16px] leading-relaxed text-ink-2">{w.p}</span>
            {w.logos && (
              <span className="mt-3 flex flex-wrap gap-2">
                {w.logos.map((k) => <span key={k} title={logoTitle(k)} className="inline-flex h-9 w-9 items-center justify-center rounded-[9px] border border-line bg-white text-[#12171f]"><Logo k={k} size={19} color={k === 'azure' ? '#0078d4' : undefined} /><span className="sr-only">{logoTitle(k)}</span></span>)}
              </span>
            )}
            {w.code && <code className="mono mt-3 inline-block rounded-[8px] border border-line bg-fg/[.04] px-2.5 py-1.5 text-[13px] text-ink-2">{w.code}</code>}
          </span>
        </Reveal>
      ))}
    </ol>
  );
}


/* The platform at a glance, from the Zenstra AI product sheet: three modules
   on one control plane, each with the capabilities it owns; the stacks it
   covers; and the technical facts a security architect asks for first. */
const MODULES = [
  { k: 'Identity Vector', h: 'Observability', p: 'See every agent and every action, as it happens.', caps: ['Agent and shadow agent discovery', 'Shadow LLM detection', 'Behavioural drift detection', 'Runtime anomaly detection'] },
  { k: 'Khetaka Vault', h: 'Governance', p: 'The record of what each agent was meant to do, and did.', caps: ['Intent verification', 'Policy-driven governance', 'PII and sensitive data protection', 'Cryptographic audit trail'] },
  { k: 'Zero Standing Privilege', h: 'Security', p: 'Access granted for the task, checked on every call.', caps: ['Zero standing privilege', 'Dynamic contextual identity', 'Deterministic acceleration', 'Vendor-neutral by design'] },
];
const STACK = [['microsoft', 'Copilot Studio'], ['microsoft', 'Microsoft Copilot'], ['chatgpt', 'ChatGPT'], ['claude', 'Claude'], ['githubcopilot', 'GitHub Copilot'], ['cursor', 'Cursor'], ['n8n', 'n8n'], ['langchain', 'LangChain'], [null, 'crewAI'], ['aws', 'AWS Bedrock']];
const SPECS = [
  ['Deployment', 'Gateway in your VPC or Kubernetes cluster (Helm, Terraform) on AWS, Azure or Google Cloud'],
  ['Data residency', 'Prompts and payloads stay in your cloud; only decisions and redacted evidence leave it'],
  ['Identity', 'Context-based identity per agent, recomputed for every action'],
  ['Authorisation', 'Zero standing privilege, with action-scoped tokens that expire with the task'],
  ['Decision latency', 'Inline, p95 18 ms at the gateway'],
  ['Compliance', 'DPDPA, HIPAA, GDPR, SOC 2 Type II, ISO/IEC 42001'],
];

function Glance() {
  return (
    <section className="e-sec e-rule" aria-labelledby="glance-h">
      <div className="e-wrap">
        <div className="zg-head">
          <div>
            <p className="zg-k">The platform at a glance</p>
            <h2 id="glance-h" className="e-h2">One control plane for every AI agent you run.</h2>
          </div>
          <p className="e-lead">Three modules share one identity, one policy and one record, so what discovery finds, enforcement can act on and an auditor can verify.</p>
        </div>

        <div className="zg-arch">
          <div className="zg-arch-top">
            <span className="zg-brand"><ProductMark p="zenstra" size={28} />Zenstra AI platform</span>
            <span className="zg-tag">12 capabilities · 3 modules</span>
          </div>
          <ol className="zg-mods">
            {MODULES.map((m, i) => (
              <li key={m.k}>
                <span className="zg-num">{String(i + 1).padStart(2, '0')}</span>
                <p className="zg-mk">{m.k}</p>
                <h3 className="zg-mh">{m.h}</h3>
                <p className="zg-mp">{m.p}</p>
                <ul>{m.caps.map((c) => <li key={c}><Icon name="Check" size={14} weight="bold" />{c}</li>)}</ul>
              </li>
            ))}
          </ol>
          <div className="zg-plane">
            <span>Shared control plane</span>
            <ul>{['One agent identity', 'One policy engine', 'One tamper-evident record'].map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        </div>

        <div className="zg-lower">
          <div>
            <h3 className="zg-sub">Works with your stack</h3>
            <p className="e-body">Native coverage for agent and automation frameworks, plus vendor-neutral monitoring for conversational LLMs.</p>
            <ul className="zg-logos">
              {STACK.map(([k, n]) => <li key={n}>{k ? <Brand k={k} s={22} /> : <span className="zg-mono" aria-hidden="true">{n.slice(0, 2)}</span>}<span>{n}</span></li>)}
            </ul>
          </div>
          <div>
            <h3 className="zg-sub">Technical snapshot</h3>
            <dl className="zg-spec">
              {SPECS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Zenstra() {
  return (
    <Page>
      <Seo title={p.seoTitle} description={p.description} path={p.path} crumbs={[{ name: 'Zenstra AI', path: p.path }]} />
      <EHero
        crumbs={[{ name: 'Products', to: '/' }, { name: 'Zenstra AI' }]}
        title="Let AI agents act. Check every action first."
        lead="Find every AI agent, give it an owner and a scope, and check every tool call against its task before it runs."
        secondary={{ label: 'See it check an agent', to: '#where-h' }}
        photo="/img/photos/developer-night.webp" pos="50% 45%" alt="A developer building an AI agent late at night"
        variant="open" visual={<ZenScene />}
      />
      <EStats title="AI agents now act with real credentials, and most have no owner and no limit." items={[p.stats[0], p.stats[1]]} />

      {/* controlled access: every agent tied to a person, every grant scoped */}
      <section className="sec" aria-labelledby="where-h">
        <div className="wrap">
          <div className="island tone-d px-4 py-14 md:px-10 md:py-20">
            <SectionHead id="where-h" eyebrow="Controlled access" title="Agent security starts with an owner and a scope." lead="Every agent tied to its owner, with access narrowed to its task." />
            <ul className="mx-auto mt-8 grid max-w-[880px] gap-3 text-[16px] text-white/85 md:grid-cols-3">
              {['Every agent has a named owner who answers for it.', 'Every credential is mapped to the systems it reaches.', 'Every grant is scoped to the task and expires on its own.'].map((t) => <li key={t} className="flex gap-2.5"><Icon name="CheckCircle" size={18} weight="fill" className="mt-0.5 shrink-0 text-[#5b8ff5]" />{t}</li>)}
            </ul>
            <Reveal up className="mx-auto mt-12 max-w-[1040px]"><AgentAccess /></Reveal>
          </div>
        </div>
      </section>

      <AgenticSecurity head={false} />
      <Integrations title="Finds agents built on" items={[['microsoft', 'Copilot Studio'], ['claude', 'Claude'], ['chatgpt', 'ChatGPT'], ['githubcopilot', 'GitHub Copilot'], ['cursor', 'Cursor'], ['n8n', 'n8n'], ['langchain', 'LangGraph']]} />


      {/* the console: every agent with an identity, an owner and a scope */}
      <section className="sec pt-0" aria-labelledby="con-h">
        <div className="wrap">
          <SectionHead id="con-h" acc="var(--color-zen)" eyebrow="The agent console" title="Treat every AI agent like the employee it acts as." lead="Identity, owner, scope and record, from creation to retirement." />
          <Reveal up className="mx-auto mt-14 max-w-[1080px]"><AgentConsole /></Reveal>
        </div>
      </section>

      <section className="stage sec" aria-labelledby="caps-h">
        <div className="wrap">
          <SectionHead align="left" id="caps-h" acc="var(--color-zen)" eyebrow="What Zenstra does" title="From the first agent to the last audit." lead="Six capabilities that work on their own and get stronger together. Pick one to see it work." />
          <div className="mt-12"><Explorer items={CAPS} acc="zen" label="Zenstra capabilities" /></div>
        </div>
      </section>

      <Glance />


      <section className="sec" aria-labelledby="dep-h">
        <div className="wrap grid items-center gap-12 lg:grid-cols-[.8fr_1.2fr] lg:gap-16">
          <Reveal>
            <p className="eyebrow" style={{ '--acc': 'var(--color-zen)' }}>Deployment</p>
            <h2 id="dep-h" className="t-h2 mt-6">Deploys the way your stack already works.</h2>
            <p className="t-lead mt-5">No agent rewrite. Prompts and payloads are evaluated inside your environment; only decisions and redacted evidence reach the Zenstra control plane.</p>
            <HubSpokes />
          </Reveal>
          <Deployment />
        </div>
      </section>

      <section className="sec" aria-labelledby="cmp-h">
        <div className="wrap">
          <SectionHead id="cmp-h" acc="var(--color-zen)" eyebrow="Why it is different" title="Built to decide, not only to watch." />
          <Reveal className="mt-12">
            <Compare acc="zen" caption="How Zenstra compares with logging and identity tools for AI agents" cols={['Logs and SIEM', 'Identity tools', 'Zenstra AI']} rows={[
              ['Finds agents nobody registered', false, 'Some', true],
              ['Knows each agent’s task', false, false, true],
              ['Decides before the tool runs', false, 'At sign-in only', true],
              ['Catches misuse of valid access', 'After the fact', false, true],
              ['Evidence an auditor can verify', 'Raw logs', 'Access reviews', 'Tamper-evident record'],
            ]} />
          </Reveal>
        </div>
      </section>
      <EBenefits id="ben-h" title="Let AI agents act, safely" lead="What changes when every agent has an owner, a scope and a record." items={[
          ['eye', 'Every agent, accounted for', 'Built, bought and shadow agents in one inventory, each tied to the person it acts for.'],
          ['act', 'Checked before it runs', 'Every tool call compared with the agent’s task and your policy, and held or blocked before it executes.'],
          ['join', 'Evidence on demand', 'A tamper-evident record of every decision, ready for SOC 2, ISO/IEC 42001 and DPDPA reviews.'],
        ]} />
      <EFaq items={FAQ} />
      <ResearchRow slugs={p.research} title="Blogs on AI agent security" />
      <Related title="Other Deep Algorithms products" items={[LINKS.cirm, LINKS.nhi, LINKS.icms]} />
      <CtaBand title={p.cta.title} body={p.cta.body} />
    </Page>
  );
}
