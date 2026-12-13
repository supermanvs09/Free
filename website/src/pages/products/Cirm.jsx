import { CirmOverview, PostureGlance, RiskEngine, ThreatResponses } from '../../components/showcase.jsx';
import { Page, Hero, Stats, Rows, Row, Quote, Faq, Related } from '../../components/ent/Ent.jsx';
import { Brand } from '../../components/Dash.jsx';
import { FOUNDER_QUOTE } from '../../data/company.js';
import { useState } from 'react';
import { Seo } from '../../lib/head.jsx';
import { PRODUCTS } from '../../data/products.js';
import { CtaBand, ResearchRow } from '../../components/blocks.jsx';
import { Compare, LINKS } from '../../components/ProductKit.jsx';
import { IdentityTimelines } from '../../components/Changes.jsx';
import { VTabs } from '../../components/VTabs.jsx';
import { ControlCards } from '../../components/ControlCards.jsx';

const p = PRODUCTS.adapid;


const SIGNALS = [
  { icon: 'Pulse', h: 'Behaviour baseline', p: 'When, where and how each person usually works: hours, apps, volumes and sequences.' },
  { icon: 'TreeStructure', h: 'Access and privilege', p: 'What each identity can reach, what it actually uses, and new privilege it has gained.' },
  { icon: 'DeviceMobile', h: 'Device and location', p: 'First-seen devices, impossible travel and sessions that change hands.' },
  { icon: 'IdentificationCard', h: 'HR and lifecycle', p: 'Context from your HR systems, such as joiners, movers and leavers, so access is read against role.' },
];

/* One small product picture per signal, for the vertical tabs (vonder). */
const HOURS = [2, 1, 1, 0, 0, 1, 6, 30, 70, 88, 92, 84, 60, 80, 90, 86, 70, 40, 18, 8, 4, 2, 1, 1];
const SIG_PIC = {
  'Behaviour baseline': (
    <div className="sg-card"><div className="sg-h"><b>Rahul M. · when he works</b><span>last 90 days</span></div>
      <div className="sg-bars">{HOURS.map((h, i) => <i key={i} className={i === 2 ? 'x' : ''} style={{ height: `${i === 2 ? 64 : Math.max(3, h)}%` }} />)}</div>
      <div className="sg-ax"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
      <div className="sg-row"><span>Bulk export at 02:14<small>Outside his usual hours, 40 times his usual volume</small></span><em className="bad">+38 risk</em></div>
    </div>),
  'Access and privilege': (
    <div className="sg-card"><div className="sg-h"><b>svc-reporting · access</b><span>held vs used</span></div>
      {[['Salesforce: read reports', 92, 'ok', 'Used daily'], ['AWS: s3:* on 41 buckets', 4, 'warn', 'Used on 2 buckets'], ['Entra: Global Admin', 0, 'bad', 'Never used, gained 3 days ago']].map(([h, u, t, n]) => (
        <div key={h} className="sg-row"><span>{h}<small>{n}</small></span><span className="sg-use" style={{ width: 120 }}><span><i style={{ width: `${Math.max(2, u)}%` }} /></span><em className={t}>{u}%</em></span></div>
      ))}
    </div>),
  'Device and location': (
    <div className="sg-card"><div className="sg-h"><b>Priya S. · sessions today</b><span>3 devices</span></div>
      {[['MacBook Pro · Hyderabad', 'Usual laptop, 09:12', 'ok', 'Known'], ['iPhone 15 · Hyderabad', 'Usual phone, 10:40', 'ok', 'Known'], ['Windows PC · Lagos', 'First seen, 11:02, 52 min after Hyderabad', 'bad', 'Impossible travel']].map(([h, n, t, l]) => (
        <div key={h} className="sg-row"><span>{h}<small>{n}</small></span><em className={t}>{l}</em></div>
      ))}
    </div>),
  'HR and lifecycle': (
    <div className="sg-card"><div className="sg-h"><b>Lifecycle events this week</b><span>from your HR system</span></div>
      {[['Anil K. · leaver, last day Friday', 'Still downloading from SharePoint', 'bad', 'Watch closely'], ['Meera J. · moved to Marketing', 'Kept Finance approvals', 'warn', 'Remove old access'], ['Dev R. · joined Monday', 'Access matches his role', 'ok', 'In policy']].map(([h, n, t, l]) => (
        <div key={h} className="sg-row"><span>{h}<small>{n}</small></span><em className={t}>{l}</em></div>
      ))}
    </div>),
};
const SIG_SAY = {
  'Behaviour baseline': 'Rahul normally works from 8 am to 8 pm; an export at 2 am is new, so his risk rises.',
  'Access and privilege': 'This account holds far more than it uses, and a new admin right it never uses is the biggest risk.',
  'Device and location': 'Priya cannot be in Hyderabad and Lagos within an hour, so the third session is treated as someone else.',
  'HR and lifecycle': 'Access is read against each person’s role, so a leaver still downloading files stands out.',
};

const ZONES = [
  { to: 40, label: 'Allow', tone: 'var(--color-ok)', act: 'Normal work continues. Nothing is interrupted.' },
  { to: 70, label: 'Step-up', tone: 'var(--color-warn)', act: 'Ask for a stronger check before the next sensitive action.' },
  { to: 90, label: 'Hold session', tone: 'var(--color-hold)', act: 'Pause the session and notify the identity owner and the SOC.' },
  { to: 101, label: 'Block and revoke', tone: 'var(--color-crit)', act: 'End sessions, revoke tokens and open a case with the evidence attached.' },
];
function RiskPolicy() {
  const [v, setV] = useState(81);
  const z = ZONES.find((x) => v < x.to);
  return (
    <div className="card p-6 md:p-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-semibold text-ink-3">Risk score</p>
          <p className="mt-1 text-[56px] font-medium leading-none tracking-[-0.015em] num" style={{ color: z.tone }}>{v}</p>
        </div>
        <div className="max-w-[420px] text-right">
          <p className="text-[22px] font-semibold tracking-[-0.02em]" style={{ color: z.tone }}>{z.label}</p>
          <p className="mt-1 text-[16px] text-ink-2">{z.act}</p>
        </div>
      </div>
      <div className="relative mt-8">
        <div className="flex h-3 overflow-hidden rounded-full">
          {ZONES.map((x, i) => <span key={x.label} style={{ flex: (x.to - (i ? ZONES[i - 1].to : 0)), background: x.tone, opacity: x === z ? 1 : 0.35 }} />)}
        </div>
        <input type="range" min="0" max="100" value={v} onChange={(e) => setV(+e.target.value)} aria-label="Drag to set a risk score" className="absolute inset-x-0 -top-2 h-7 w-full cursor-pointer appearance-none bg-transparent [&::-webkit-slider-thumb]:h-7 [&::-webkit-slider-thumb]:w-7 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-4 [&::-webkit-slider-thumb]:border-[#0f141b] [&::-webkit-slider-thumb]:bg-white [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white" />
        <div className="mt-4 grid grid-cols-4 text-[14px] text-ink-3">{ZONES.map((x) => <span key={x.label}>{x.label}</span>)}</div>
      </div>
      <p className="mt-6 text-[14px] text-ink-3">Drag the score. Thresholds and responses are your policy; these are an example.</p>
    </div>
  );
}

const FAQ = [
  { title: 'How is this different from ITDR?', body: 'Identity threat detection tells you an attack happened. adapID scores every identity continuously and acts when behaviour changes, before the stolen login is used for anything that matters.' },
  { title: 'Can it detect session hijacking and token theft?', body: 'Yes. adapID keeps scoring after sign-in. A session token replayed from a new device, network or location, or behaviour that no longer matches the identity, raises the risk and triggers your response, from step-up to revoking the session.' },
  { title: 'What does it connect to?', body: 'Your identity provider, IAM, HR systems, SaaS and application logs, plus alerts from your EDR, email security, device management and cloud logs, which feed the same risk score. Assessment is read-only. AWS roles, keys and workload identities are covered in depth by NHI Security for AWS, in the same console.' },
  { title: 'Can my analysts see why a score changed?', body: 'Yes. Every point of risk comes with its reason in plain language, and every action is logged with its timeline and evidence, ready for review, audit and the six-hour CERT-In report.' },
  { title: 'How long before it is useful?', body: 'Scoring starts on day one: transfer learning means there is no long baselining period. From then on it runs around the clock, so a risky change at 2 a.m. is answered by policy in seconds.' },
];

export default function Cirm() {
  return (
    <Page>
      <Seo title={p.seoTitle} description={p.description} path={p.path} crumbs={[{ name: 'adapID AI', path: p.path }]} />
      <Hero
        mark="adapid"
        crumbs={[{ name: 'Products', to: '/' }, { name: 'adapID AI' }]}
        title="Know the moment a trusted identity stops acting like itself."
        lead="adapID scores every person and service account against its own normal, for the whole session, and steps up, holds or revokes access the moment behaviour shifts."
        secondary={{ label: 'See a session held', to: '#two-endings' }}
        variant="wide" visual={<PostureGlance />}
      />

      <Stats title="Most breaches now begin with a login that looks valid." items={[p.stats[0], p.stats[1]]} />

      <ControlCards id="ben-h" title="What changes when every identity is scored all session long" lead="Try the controls: each card shows what adapID would do."
        toggle={{ h: 'Risk read all session, not only at sign-in', p: 'Behaviour, device and context are scored for as long as the session lives.', label: 'Re-score after sign-in', on: 'A token replayed at 11:02 from a new device: caught in one second, session held.', off: 'A token replayed at 11:02 from a new device: accepted. The attacker stays in.' }}
        slider={{ h: 'A response sized to the risk', p: 'Your policy decides where a stronger check starts.', label: 'Ask for proof above a risk of', min: 30, max: 95, init: 70, read: (v) => `${Math.round(12400 * Math.exp(-v / 14)).toLocaleString('en-IN')} of today’s 12,400 sign-ins would be asked for a stronger check. The rest pass unnoticed.` }}
        alert={{ h: 'One score from every signal', p: 'Your IdP, HR system, EDR, email and cloud logs feed one score, with its reasons.', who: 'svc-payments · risk 91', what: 'Token used from a new country, 4 minutes after a key change.', actions: [['Hold sessions', 'Sessions held. The owner and the SOC are notified, with the reasons.'], ['Revoke tokens', 'Every token revoked. A case opened with the evidence attached.'], ['Dismiss', 'Dismissed with a reason, and recorded for audit.']] }} />

      <section className="e-sec" aria-labelledby="sig-h">
        <div className="e-wrap">
          <h2 id="sig-h" className="e-h2" style={{ maxWidth: '20ch' }}>Four signals behind every score</h2>
          <p className="e-lead" style={{ marginTop: 20, marginBottom: 48, maxWidth: 680 }}>Choose a signal to see what adapID reads, and what it noticed.</p>
          <VTabs label="Signals adapID reads" items={SIGNALS.map((x) => ({ tab: x.h, p: x.p, icon: x.icon, node: <div className="sg">{SIG_PIC[x.h]}</div>, say: SIG_SAY[x.h] }))} />
        </div>
      </section>

      <Rows id="how-h" title="How adapID decides, from first signal to contained session">
        <Row label="Continuous risk detection" say="The login was good, but what happened after it was not, so the risk score rose mid-session." title="Every session, re-scored as it happens" lead="A good login is where account takeover starts, not where it ends. adapID keeps reading behaviour, device health and context, and re-scores the identity the moment any of them changes." bullets={['Baseline per person and per service account', 'Impossible travel, new devices and replayed sessions', 'Transfer learning, so scoring starts on day one']}>
          <RiskEngine />
        </Row>
        <Row flip tone="stone" label="Identity posture" say="Every identity is ranked by risk, so your team fixes the few that matter first." title="Every identity risk, ranked in one view" lead="People, admins, service accounts and machine identities from every source, scored and ranked, with the fixes that remove the most risk first.">
          <CirmOverview />
        </Row>
        <Row label="Adaptive response" say="When the score crosses your line, the session is held through the tools you already run." title="Act in seconds, through the controls you already run" lead="When the score crosses your line, adapID acts on the session itself, and every step is logged for the SOC and the auditor." bullets={['Step-up MFA in Okta, Entra ID or your own IdP', 'Hold or end the session in every connected app', 'Open a case with the timeline and evidence attached']}>
          <ThreatResponses />
        </Row>
      </Rows>

      <section className="e-sec e-rule" id="two-endings" aria-labelledby="chg-h">
        <div className="e-wrap">
          <h2 id="chg-h" className="e-h2" style={{ maxWidth: '20ch' }}>The same stolen password. Two endings.</h2>
          <p className="e-lead" style={{ marginTop: 20, maxWidth: 680 }}>Password and MFA both pass. In one ending the attacker stays for 47 days. In the other, for one second.</p>
          <div style={{ marginTop: 56 }}><IdentityTimelines /></div>
        </div>
      </section>

      <section className="e-sec" aria-labelledby="pol-h">
        <div className="e-wrap e-row">
          <div>
            <h2 id="pol-h" className="e-h2" style={{ fontSize: 'clamp(28px, 2.6vw, 38px)' }}>Your thresholds. Your responses. Applied in seconds.</h2>
            <p className="e-lead">Low risk passes unnoticed. Rising risk asks for proof. High risk is held or revoked automatically. Drag the score to see your policy act.</p>
          </div>
          <div className="e-panel stone"><div className="e-panel-in"><RiskPolicy /></div></div>
        </div>
      </section>

      <section className="e-sec e-rule" aria-labelledby="cmp-h">
        <div className="e-wrap">
          <h2 id="cmp-h" className="e-h2" style={{ maxWidth: '22ch' }}>Detection raises an alert. Risk management changes the outcome.</h2>
          <div style={{ marginTop: 48 }}>
            <Compare acc="adap" caption="adapID CIRM compared with SIEM rules and ITDR" cols={['SIEM rules', 'ITDR', 'adapID CIRM']} rows={[
              ['When it acts', 'After an alert', 'After detection', 'Continuously, before misuse'],
              ['What it tells you', 'A rule matched', 'An attack is under way', 'A 0 to 100 score with the reason for every point'],
              ['What it does', 'Opens a ticket', 'Raises an alert for the SOC', 'Steps up, holds or revokes the session, by your policy'],
              ['Ready from', 'Rules written by hand', 'After tuning', 'Day one, with transfer learning'],
              ['Machine identities', false, 'Limited', 'With NHI Security'],
            ]} />
          </div>
        </div>
      </section>

      <Quote cut photo={`/img/people/${FOUNDER_QUOTE.img}-cut.webp`} text={FOUNDER_QUOTE.text} name={FOUNDER_QUOTE.name} role={`${FOUNDER_QUOTE.role}, Deep Algorithms`} source={FOUNDER_QUOTE.source} href={FOUNDER_QUOTE.href} />

      <section className="e-sec tight" aria-labelledby="con-h">
        <div className="e-wrap">
          <h2 id="con-h" className="e-h2" style={{ fontSize: 'clamp(28px, 2.6vw, 38px)' }}>Works with the identity stack you already run</h2>
          <ul className="e-logos">
            {[['okta', 'Okta'], ['entra', 'Microsoft Entra ID'], ['ad', 'Active Directory'], ['m365', 'Microsoft 365'], ['google', 'Google Workspace'], ['aws', 'AWS'], ['github', 'GitHub'], ['atlassian', 'Atlassian'], ['salesforce', 'Salesforce'], ['slack', 'Slack']].map(([k, n]) => <li key={k}><Brand k={k} s={22} />{n}</li>)}
          </ul>
        </div>
      </section>

      <Faq items={FAQ} />
      <ResearchRow slugs={p.research} title="Blogs on identity attacks" />
      <Related title="Other Deep Algorithms products" items={[LINKS.zenstra, LINKS.nhi, LINKS.icms]} />
      <CtaBand title={p.cta.title} body={p.cta.body} />
    </Page>
  );
}
