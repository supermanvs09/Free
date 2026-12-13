import { Page, Hero as EHero, Stats as EStats, Faq as EFaq, Related } from '../../components/ent/Ent.jsx';
import { ZenScene } from '../../components/ent/scenes.jsx';

import AgenticSecurity from '../../components/AgenticSecurity.jsx';
import { HubSpokes } from '../../lib/nullmotion.jsx';
import { AgentConsole, AgentAccess } from '../../components/viz/refs.jsx';
import { Seo } from '../../lib/head.jsx';
import ProductMark from '../../components/ProductMark.jsx';
import { PRODUCTS } from '../../data/products.js';
import { Icon, Reveal, SectionHead, Tabs } from '../../components/ui.jsx';
import { useState } from 'react';
import { PinnedStory } from '../../components/Pinned.jsx';
import { ControlCards } from '../../components/ControlCards.jsx';
import { CtaBand, ResearchRow } from '../../components/blocks.jsx';
import { Integrations, Compare, Explorer, LINKS } from '../../components/ProductKit.jsx';
import { ZenGateway, ZenInventory, ZenGrant, ZenMcp, ZenDetect, ZenRecord } from '../../components/viz/zenstra.jsx';
import { Logo, logoTitle } from '../../components/viz/kit.jsx';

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
  { title: 'Why can’t traditional IAM handle AI agents?', body: 'Agents act on their own, at machine speed, across many tools, often with a person’s or a shared credential. Login-time checks and static roles do not see what an agent does after it starts, so Zenstra checks each tool call at runtime.' },
  { title: 'Do we have to rewrite our agents?', body: 'No. Tool calls pass through the Zenstra gateway inside your own VPC, and discovery uses read-only connections to the platforms your teams already build on. Decisions take milliseconds; only the actions your policy marks as high-impact wait for a person.' },
  { title: 'Can Zenstra find shadow AI agents?', body: 'Yes. It discovers copilots, cloud agents, workflow automations such as n8n and Zapier, coding agents such as Cursor and Claude, and the MCP servers they connect to, including the ones built without IT, and asks for an owner for each.' },
  { title: 'How does it help against prompt injection and excessive agency?', body: 'It does not trust what the agent was told. Each tool call is compared with the agent’s declared task and grant, so an injected instruction to export data or call an unapproved tool is blocked, whatever the prompt said.' },
  { title: 'What do auditors get?', body: 'A tamper-evident decision record with the agent, its task, the policy version and the outcome for every action, exported as PDF or CSV.' },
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
                {w.logos.map((k) => <span key={k} title={logoTitle(k)} className="inline-flex h-9 w-9 items-center justify-center rounded-[12px] border border-line bg-white text-[#12171f]"><Logo k={k} size={19} color={k === 'azure' ? '#0078d4' : undefined} /><span className="sr-only">{logoTitle(k)}</span></span>)}
              </span>
            )}
            {w.code && <code className="mono mt-3 inline-block rounded-[12px] border border-line bg-fg/[.04] px-2.5 py-1.5 text-[13px] text-ink-2">{w.code}</code>}
          </span>
        </Reveal>
      ))}
    </ol>
  );
}


/* The platform at a glance, from the Zenstra AI product sheet, drawn as a
   platform datasheet the way enterprise vendors present their architecture:
   what Zenstra connects to, the three engines (each owning four of the twelve
   capabilities), what every decision produces, and the technical snapshot. */
const ENGINES = [
  { code: '01', name: 'Identity Vector', pillar: 'Observability', line: 'See every agent and every action, in real time.', caps: ['Agent and shadow agent discovery', 'Shadow LLM detection', 'Behavioural drift detection', 'Runtime anomaly detection'] },
  { code: '02', name: 'Khetaka Vault', pillar: 'Governance', line: 'Institutional memory of intent and behaviour.', caps: ['Dynamic contextual identity', 'Policy-driven governance', 'Cryptographic audit trail', 'Vendor-neutral by design'] },
  { code: '03', name: 'Zero Standing Privilege', pillar: 'Security', line: 'Access granted only when needed, verified continuously.', caps: ['Intent verification', 'Zero standing privilege', 'PII and sensitive data protection', 'Deterministic acceleration'] },
];
const STACK = [['copilotstudio', 'Copilot Studio'], ['m365', 'Microsoft Copilot'], ['claude', 'Claude'], [null, 'ChatGPT'], [null, 'Codex'], ['langchain', 'LangChain'], [null, 'crewAI'], ['n8n', 'n8n'], ['aws', 'AWS Bedrock']];
const OUTCOMES = [['ok', 'Allow'], ['hold', 'Hold for an approver'], ['crit', 'Block and contain'], ['zen', 'Decision record']];
const SNAPSHOT = [['Runs in', 'Your VPC', 'Payloads never leave your cloud'], ['Decision latency', 'p95 18 ms', 'Inline, before the call runs'], ['Identity', 'S-stream context', 'Recomputed for every action'], ['Authorisation', 'Action-scoped tokens', 'Zero standing privilege'], ['Compliance', 'DPDPA · HIPAA · GDPR', 'SOC 2 Type II']];

function PlatformSheet() {
  return (
    <div className="zps">
      {/* 1 · what it connects to */}
      <div className="zps-row">
        <p className="zps-lab"><span>A</span>Connects to</p>
        <div>
          <ul className="zps-stack">
            {STACK.map(([k, n]) => <li key={n}>{k ? <Logo k={k} size="15px" /> : <Icon name="Robot" size={14} />}{n}</li>)}
            <li className="more">and MCP servers</li>
          </ul>
          <p className="zps-note">Native coverage for agent and automation frameworks, plus vendor-agnostic monitoring for conversational LLMs. Read-only to connect; no agent rewrite.</p>
        </div>
      </div>

      {/* 2 · the platform: one control plane, three engines */}
      <div className="zps-row">
        <p className="zps-lab"><span>B</span>Platform</p>
        <div>
          <div className="zps-plane"><ProductMark p="zenstra" size={22} /><b>Zenstra AI control plane</b><span>One policy, one identity model, one record across every agent</span></div>
          <ol className="zps-engines">
            {ENGINES.map((e, i) => (
              <Reveal as="li" key={e.code} delay={i * 80} className="zps-eng">
                <p className="zps-code">{e.code}<span>{e.pillar}</span></p>
                <h3>{e.name}</h3>
                <p className="zps-line">{e.line}</p>
                <ul>{e.caps.map((c) => <li key={c}><Icon name="Check" size={13} weight="bold" />{c}</li>)}</ul>
              </Reveal>
            ))}
          </ol>
        </div>
      </div>

      {/* 3 · what every decision produces */}
      <div className="zps-row">
        <p className="zps-lab"><span>C</span>Every action</p>
        <ul className="zps-out">
          {OUTCOMES.map(([t, n]) => <li key={n} style={{ '--t': `var(--color-${t})` }}><i aria-hidden="true" />{n}</li>)}
        </ul>
      </div>

      {/* 4 · technical snapshot */}
      <dl className="zps-spec">
        {SNAPSHOT.map(([k, v, s]) => <div key={k}><dt>{k}</dt><dd><b>{v}</b><span>{s}</span></dd></div>)}
      </dl>
    </div>
  );
}

/* The agent console as one big screen driven by tabs (pools, todesktop): each
   tab lights the part of the screen it is about, with one line saying why. */
const VIEWS = [
  ['Identity', 'id', 'Each agent gets an identity of its own, never a shared login.'],
  ['Owner', 'owner', 'A named person answers for every agent, from creation to retirement.'],
  ['Scope', 'scope', 'Access narrowed to one task, and only the tools that task needs.'],
  ['Checks', 'check', 'Every action checked against the task before it runs. The last result shows here.'],
  ['Capabilities', 'caps', 'Discovery, scoped access, action checks, lifecycle and audit, on one screen.'],
];
function ConsoleTabs() {
  const [v, setV] = useState(0);
  return (
    <div className="mx-auto mt-12 max-w-[1080px]">
      <div className="flex justify-center"><Tabs items={VIEWS.map((x) => x[0])} value={v} onChange={setV} acc="var(--color-zen)" label="Parts of the agent console" /></div>
      <div className="ct-screen mt-8" role="tabpanel" aria-label={VIEWS[v][0]}>
        <AgentConsole focus={VIEWS[v][1]} />
        <p className="ct-say" aria-live="polite" key={v}>{VIEWS[v][2]}</p>
      </div>
    </div>
  );
}

/* One agent action, checked: the laptop stays while the checks around it
   light up step by step (pragenhatlen). */
const ZEN_STEPS = [
  { h: 'The agent asks to act', p: 'invoice-agent wants to send an email to 4,812 customers.' },
  { h: 'Zenstra knows who it is', p: 'Its identity and its owner are checked: invoice-agent, owned by P. Shah in Finance.' },
  { h: 'The action is compared with its task', p: 'Its task is paying approved invoices. A bulk email is not part of that task.' },
  { h: 'Policy decides before it runs', p: 'The call is blocked in 18 ms, and the owner is told why.' },
  { h: 'The decision is recorded', p: 'Agent, task, policy and outcome go on one signed line, ready for the auditor.' },
];
function ZenDevice({ k }) {
  const st = k >= 4 ? ['ok', 'Blocked and recorded'] : k >= 3 ? ['no', 'Blocked before it ran'] : k >= 2 ? ['', 'Checking against its task…'] : k >= 1 ? ['', 'Checking identity…'] : ['', 'Waiting for a decision'];
  return (
    <div className="zd" style={{ '--pn-acc': 'var(--color-zen)' }}>
      <div className="zd-lap">
        <div className="zd-scr">
          <div className="zd-top"><img src="/img/zenstra/agent.webp" alt="" /><b>invoice-agent</b><em>LangChain · Finance</em></div>
          <div className={k >= 2 ? 'zd-call bad' : 'zd-call'}><small>Tool call</small>email.send_bulk(to: customers_all, n: 4812)</div>
          <span className={`zd-st ${st[0]}`}>{st[1]}</span>
        </div>
      </div>
      <span className={k >= 1 ? 'zd-chip ok on' : 'zd-chip'} style={{ left: 0, top: 0 }}><small>Identity</small><b>invoice-agent ✓</b></span>
      <span className={k >= 1 ? 'zd-chip ok on' : 'zd-chip'} style={{ right: 0, top: 0 }}><small>Owner</small><b>Finance · P. Shah</b></span>
      <span className={k >= 2 ? 'zd-chip on' : 'zd-chip'} style={{ left: 0, bottom: 34 }}><small>Its task</small><b>Pay approved invoices</b></span>
      <span className={k >= 2 ? 'zd-chip bad on' : 'zd-chip bad'} style={{ right: 0, bottom: 34 }}><small>This action</small><b>Email 4,812 customers</b></span>
      <span className={k >= 4 ? 'zd-chip ok on' : 'zd-chip'} style={{ left: '50%', bottom: -8, marginLeft: -90, width: 180 }}><small>Record</small><b>Signed · #a91f…</b></span>
    </div>
  );
}

export default function Zenstra() {
  return (
    <Page>
      <Seo title={p.seoTitle} description={p.description} path={p.path} crumbs={[{ name: 'Zenstra AI', path: p.path }]} />
      <EHero
        mark="zenstra"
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

      <div style={{ '--pn-acc': 'var(--color-zen)' }}>
        <PinnedStory id="act-h" eyebrow="One action, checked" title="Watch Zenstra check an agent before it acts." lead="The device stays still; the checks around it light up as you scroll." steps={ZEN_STEPS} render={(k) => <ZenDevice k={k} />} />
      </div>

      <AgenticSecurity head={false} />
      <Integrations title="Finds agents built on" items={[['microsoft', 'Copilot Studio'], ['claude', 'Claude'], ['chatgpt', 'ChatGPT'], ['githubcopilot', 'GitHub Copilot'], ['cursor', 'Cursor'], ['n8n', 'n8n'], ['langchain', 'LangGraph']]} />


      {/* the console: every agent with an identity, an owner and a scope */}
      <section className="sec pt-0" aria-labelledby="con-h">
        <div className="wrap">
          <SectionHead id="con-h" acc="var(--color-zen)" eyebrow="The agent console" title="Treat every AI agent like the employee it acts as." lead="Identity, owner, scope and record, from creation to retirement." />
          <ConsoleTabs />
        </div>
      </section>

      <section className="stage sec" aria-labelledby="caps-h">
        <div className="wrap">
          <SectionHead align="left" id="caps-h" acc="var(--color-zen)" eyebrow="What Zenstra does" title="From the first agent to the last audit." lead="Six capabilities that work on their own and get stronger together. Pick one to see it work." />
          <div className="mt-12"><Explorer rows items={CAPS} acc="zen" label="Zenstra capabilities" /></div>
        </div>
      </section>

      <section className="sec" aria-labelledby="glance-h">
        <div className="wrap">
          <div className="zps-head">
            <SectionHead align="left" id="glance-h" acc="var(--color-zen)" eyebrow="The platform at a glance" title="See every agent. Check every intent. Keep every record." />
            <p className="t-lead">Three engines on one control plane: twelve capabilities, one policy and one record for every agent you run.</p>
          </div>
          <Reveal className="mt-12"><PlatformSheet /></Reveal>
        </div>
      </section>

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
      <ControlCards id="ben-h" title="Let AI agents act, safely" lead="Try the controls: each card shows what Zenstra would do."
        toggle={{ h: 'Checked before it runs', p: 'Every tool call compared with the agent’s task and your policy, before it executes.', label: 'Hold bulk actions for approval', on: 'invoice-agent → email.send_bulk to 4,812 customers: held for P. Shah to approve.', off: 'invoice-agent → email.send_bulk: sent to 4,812 customers. Found in the logs next week.' }}
        slider={{ h: 'Access narrowed to the task', p: 'A limit per call, so a valid agent cannot quietly pull everything.', label: 'Records per call, at most', min: 50, max: 2000, step: 50, init: 250, read: (v) => (v >= 180 ? `Calls reading more than ${v.toLocaleString('en-IN')} records are held. support-agent’s busiest normal call reads 180, so its work is never interrupted.` : `Calls reading more than ${v} records are held. support-agent’s busiest normal call reads 180, so some normal work would be held too.`) }}
        alert={{ h: 'Evidence on demand', p: 'A tamper-evident record of every decision, for SOC 2, ISO/IEC 42001 and DPDPA.', who: 'invoice-agent · blocked', what: 'Tried email.send_bulk, which is outside its task.', actions: [['Keep blocked', 'Kept blocked. The signed record is ready for the auditor.'], ['Allow once', 'Allowed once by P. Shah, with her reason recorded.'], ['Export record', 'Exported: agent, task, policy and outcome on one line.']] }} />
      <EFaq items={FAQ} />
      <ResearchRow slugs={p.research} title="Blogs on AI agent security" />
      <Related title="Other Deep Algorithms products" items={[LINKS.cirm, LINKS.nhi, LINKS.icms]} />
      <CtaBand title={p.cta.title} body={p.cta.body} />
    </Page>
  );
}
