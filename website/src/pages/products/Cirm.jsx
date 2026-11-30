import { CirmOverview, RiskEngine, ThreatResponses } from '../../components/showcase.jsx';
import { Page, Hero, Stats, Benefits, Rows, Row, Quote, Faq, Related } from '../../components/ent/Ent.jsx';
import { Brand } from '../../components/Dash.jsx';
import { FOUNDER_QUOTE } from '../../data/company.js';
import { useState } from 'react';
import { Seo } from '../../lib/head.jsx';
import { PRODUCTS } from '../../data/products.js';
import { CtaBand, ResearchRow } from '../../components/blocks.jsx';
import { Compare, LINKS } from '../../components/ProductKit.jsx';
import { IdentityTimelines } from '../../components/Changes.jsx';

const p = PRODUCTS.adapid;


const SIGNALS = [
  { icon: 'Pulse', h: 'Behaviour baseline', p: 'When, where and how each person usually works: hours, apps, volumes and sequences.' },
  { icon: 'TreeStructure', h: 'Access and privilege', p: 'What each identity can reach, what it actually uses, and new privilege it has gained.' },
  { icon: 'DeviceMobile', h: 'Device and location', p: 'First-seen devices, impossible travel and sessions that change hands.' },
  { icon: 'IdentificationCard', h: 'HR and lifecycle', p: 'Context from your HR systems, such as joiners, movers and leavers, so access is read against role.' },
];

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
          <p className="text-[13px] font-semibold uppercase tracking-[.08em] text-ink-3">Risk score</p>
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
  { title: 'How long before it is useful?', body: 'Scoring starts on day one. Transfer learning means there is no long baselining period before detection begins.' },
  { title: 'What does it connect to?', body: 'Your identity provider, IAM, HR systems, SaaS and application logs. Assessment is read-only; adapID only gets the permissions needed for the responses you choose to enable.' },
  { title: 'Does it help with CERT-In reporting?', body: 'Yes. Every case carries a timeline and its evidence, which shortens the six-hour CERT-In incident report and the review that follows.' },
  { title: 'Can my analysts see why a score changed?', body: 'Yes. Every point of risk comes with its reason in plain language, and every action is logged for review and audit.' },
  { title: 'Does it cover machine identities too?', body: 'People and service accounts are scored here. For AWS roles, keys and workload identities in depth, NHI Security for AWS goes further, in the same adapID console.' },
  { title: 'Can it detect session hijacking and token theft?', body: 'Yes. adapID keeps scoring after sign-in. A session token replayed from a new device, network or location, or behaviour that no longer matches the identity, raises the risk and triggers your response, from step-up to revoking the session.' },
  { title: 'Does it use signals from our other security tools?', body: 'Yes. Alerts from your EDR, email security, device management and cloud logs feed the same risk score, so a compromised laptop or a phished user changes the risk of the identity, not just a ticket in another console.' },
  { title: 'Does it run around the clock?', body: 'Yes. Scoring and policy run continuously on every identity, so a risky change at 2 a.m. is answered by policy in seconds, without waiting for someone to read an alert.' },
];

export default function Cirm() {
  return (
    <Page>
      <Seo title={p.seoTitle} description={p.description} path={p.path} crumbs={[{ name: 'adapID AI', path: p.path }]} />
      <Hero
        crumbs={[{ name: 'Products', to: '/' }, { name: 'adapID AI' }]}
        title="Know the moment a trusted identity stops acting like itself."
        lead="adapID scores every person and service account against its own normal, for the whole session, and steps up, holds or revokes access the moment behaviour shifts."
        secondary={{ label: 'See a session held', to: '#two-endings' }}
        photo="/img/photos/p-glance.webp" pos="40% 40%" alt="A treasury manager at his desk, holding a cup of tea"
        variant="collage" cards={[[<SessionCard />, 'bl'], [<TodayCard />, 'tr']]}
      />

      <Stats title="Most breaches now begin with a login that looks valid." items={[p.stats[0], p.stats[1]]} />

      <Benefits id="ben-h" title="What changes when every identity is scored all session long" items={[
        ['watch', 'Risk read all session, not only at sign-in', 'Behaviour, device and context are scored for as long as the session lives, so a replayed token or a quiet insider is caught after a clean login.'],
        ['act', 'A response sized to the risk', 'Your policy decides: ask for proof, hold the session or revoke every token, in seconds and through the identity provider you already run.'],
        ['join', 'One score from every signal', 'Your IdP, HR system, EDR, email security and cloud logs feed one score, with the reason for every point written in plain language.'],
      ]} />

      <Rows id="how-h" title="How adapID decides, from first signal to contained session">
        <Row label="Continuous risk detection" title="Every session, re-scored as it happens" lead="A good login is where account takeover starts, not where it ends. adapID keeps reading behaviour, device health and context, and re-scores the identity the moment any of them changes." bullets={['Baseline per person and per service account', 'Impossible travel, new devices and replayed sessions', 'Transfer learning, so scoring starts on day one']}>
          <RiskEngine />
        </Row>
        <Row flip tone="stone" label="Identity posture" title="Every identity risk, ranked in one view" lead="People, admins, service accounts and machine identities from every source, scored and ranked, with the fixes that remove the most risk first.">
          <CirmOverview />
        </Row>
        <Row label="Adaptive response" title="Act in seconds, through the controls you already run" lead="When the score crosses your line, adapID acts on the session itself, and every step is logged for the SOC and the auditor." bullets={['Step-up MFA in Okta, Entra ID or your own IdP', 'Hold or end the session in every connected app', 'Open a case with the timeline and evidence attached']}>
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

/* The card that floats over the hero photograph: one session, held. Sample data. */
function SessionCard() {
  return (
    <>
      <div className="e-float-h"><b>adapID · live session</b><span className="e-pill crit">Held</span></div>
      <div className="e-score"><b>94</b><span className="e-small">risk · was 12 at 09:12</span></div>
      <div className="e-meter"><i style={{ width: '94%', background: 'linear-gradient(90deg,#1a7f4b,#b26a00 55%,#c62f2f)' }} /></div>
      <div style={{ marginTop: 12 }}>
        {[['Sign-in from a new city', '+38'], ['Payee added 2 min ago', '+22'], ['Typing unlike his own', '+18']].map(([t, v]) => (
          <div key={t} className="e-float-row"><span>{t}</span><span className="e-pill warn">{v}</span></div>
        ))}
      </div>
    </>
  );
}

/* the small card at the top of the collage: today, across every identity. Sample data. */
function TodayCard() {
  return (
    <>
      <div className="e-float-h"><b>Today</b><span className="e-pill ok">Live</span></div>
      {[['Sessions scored', '48,210'], ['Stepped up', '312'], ['Held', '23']].map(([t, v]) => (
        <div key={t} className="e-float-row"><span>{t}</span><span style={{ fontWeight: 600 }}>{v}</span></div>
      ))}
    </>
  );
}
