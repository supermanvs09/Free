import { Page, Hero as EHero, Stats as EStats, Benefits as EBenefits, Faq as EFaq, Related } from '../../components/ent/Ent.jsx';
import { NhiScene } from '../../components/ent/scenes.jsx';
import { Feature, NhiScale } from '../../components/showcase.jsx';
import { useGridPop } from '../../lib/nullmotion.jsx';
import { KeyLineage } from '../../components/viz/refs.jsx';
import { useRef } from 'react';
import { useInView, useReducedMotion } from '../../lib/motion.js';
import { Seo } from '../../lib/head.jsx';
import { PRODUCTS } from '../../data/products.js';
import { Icon, Reveal, SectionHead, cx } from '../../components/ui.jsx';
import { CtaBand, ResearchRow } from '../../components/blocks.jsx';
import { NhiFixTable } from '../../components/dashboards.jsx';
import { Zoom } from '../../components/Dash.jsx';
import { PhotoFeature, Integrations, LINKS, ACC } from '../../components/ProductKit.jsx';
import { NhiWorkbench } from '../../components/viz/workbench.jsx';
import { Logo } from '../../components/viz/kit.jsx';
import { VTabs } from '../../components/VTabs.jsx';

const p = PRODUCTS.nhi;
const A = ACC.adap;


const GENOME = [
  ['lambda-kyc-sync', 'GetSecretValue from eu-west-1', '30 days', 'Needs review', 'warn', 'lambda'],
  ['ecs-notify-svc', 'New S3 bucket read, 2:14 am', 'Established', 'Malicious', 'crit', 'ecs'],
  ['glue-ledger-etl', 'Job ran 3x usual volume', 'Established', 'Legitimate', 'ok', 'glue'],
  ['sm-fraud-train', 'Called iam:PassRole', 'Learning', 'Needs review', 'warn', 'iam'],
  ['stepfn-payouts', 'Within baseline', 'Established', 'Healthy', 'ok', 'lambda'],
];
const SECRETS = [
  ['AKIA••••7Q2F', 'payments-api/config.yml', '2 days ago', 'Real secret', 'crit', 'github'],
  ['ghp_••••x91', 'infra/deploy.sh', 'Today', 'Real secret', 'crit', 'github'],
  ['AKIA••••EXAMPLE', 'docs/setup.md', '1 week ago', 'Known harmless', 'ok', 'github'],
  ['db_password', '3 places in one commit, CodeCommit', 'Yesterday', 'Repeated value', 'warn', 'aws'],
];
const TONE = { ok: 'c-ok', warn: 'c-warn', crit: 'c-crit' };

function Table({ cols, rows, caption }) {
  return (
    <div className="rt overflow-x-auto rounded-[20px] border border-line bg-bg-1" role="region" tabIndex={0} aria-label={caption}>
      <table className="w-full min-w-[640px] text-left text-[14px]">
        <caption className="sr-only">{caption}</caption>
        <thead><tr className="border-b border-line">{cols.map((c) => <th key={c} scope="col" className="px-5 py-4 text-[12px] font-semibold text-ink-3">{c}</th>)}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r[0]} className="border-b border-line last:border-0">
            <td className="px-5 py-4 font-mono text-[13.5px] text-ink"><span className="flex items-center gap-3">{r[5] && <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] border border-line bg-white text-[#12171f]"><Logo k={r[5]} size={18} /></span>}{r[0]}</span></td><td className="px-5 py-4 text-ink-2">{r[1]}</td><td className="px-5 py-4 text-ink-3">{r[2]}</td>
            <td className="px-5 py-4"><span className={cx('vz-chip', TONE[r[4]])} style={{ fontSize: 12.5 }}>{r[3]}</span></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/* A leaked key as an engineer would meet it: the file in the repository, the
   line with the key, and adapID's verdict beside it; the other findings of the
   same scan follow, sorted by risk. Values are illustrative. */
const CODE = [
  ['11', 'payments:'],
  ['12', '  region: ap-south-1'],
  ['13', '  bucket: payments-prod-settlements'],
  ['14', '  aws_access_key_id: AKIA••••••••7Q2F', true],
  ['15', '  aws_secret_access_key: ••••••••••••', true],
  ['16', '  timeout_ms: 3000'],
];
function LeakedKey() {
  const ref = useRef(null);
  const seen = useInView(ref, { threshold: 0.35, once: true });
  const reduce = useReducedMotion();
  const on = seen || reduce;
  return (
    <div ref={ref} className="grid gap-4">
      <div className="relative overflow-hidden rounded-[20px] border border-line bg-[#0d1117] text-[#c9d1d9] shadow-[0_30px_70px_-40px_rgba(0,0,0,.6)]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/10 px-5 py-3.5 text-[14px]">
          <span className="text-white"><Logo k="github" size={18} /></span>
          <span className="font-mono text-[#e6edf3]">acme/payments-api</span><span className="text-[#7d8590]">/</span><span className="font-mono text-[#e6edf3]">config.yml</span>
          <span className="ml-auto font-mono text-[12px] text-[#7d8590]">commit 9f2c41e · 2 days ago</span>
        </div>
        <pre className="overflow-x-auto py-3 font-mono text-[13.5px] leading-[1.9] max-sm:whitespace-pre-wrap max-sm:break-all max-sm:text-[12.5px] max-sm:leading-[1.7]" aria-label="config.yml, lines 11 to 16; lines 14 and 15 hold an AWS access key and its secret">
          {CODE.map(([n, t, hot]) => (
            <span key={n} className={cx('block px-5 transition-colors duration-700 max-sm:px-4 max-sm:pl-11 max-sm:-indent-7', hot && on && 'bg-[#e5484d]/18')} style={{ transitionDelay: hot ? '500ms' : undefined }}>
              <span className="mr-5 inline-block w-6 select-none text-right text-[#8b949e] max-sm:mr-1 max-sm:indent-0">{n}</span>{t}
            </span>
          ))}
        </pre>
        {/* the verdict, inline under the lines it is about */}
        <div className={cx('mx-4 mb-4 overflow-hidden rounded-[12px] border-l-[3px] border-[#e5484d] bg-white text-[#0e1116] transition-[color,background-color,border-color,box-shadow,opacity,transform] duration-500', on ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0')} style={{ transitionDelay: '900ms' }}>
          <div className="flex flex-wrap items-start gap-x-6 gap-y-2 p-4">
            <span className="min-w-0 flex-[1_1_15rem]">
              <span className="flex items-center gap-2 text-[12px] font-semibold text-[#c4302b]"><span className="h-2 w-2 rounded-full bg-[#e5484d]" />adapID · Real secret, still active</span>
              <span className="mt-1.5 block text-[16px] font-semibold leading-snug">This key works, and reaches the bucket payments-prod-settlements.</span>
            </span>
            <span className="text-[14px] leading-relaxed text-[#5c6777]">Owner: payments team<br />Rotate it, then remove it from history</span>
          </div>
        </div>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-bg-1" aria-label="Other findings from the same scan">
        {SECRETS.slice(1).map((r) => (
          <li key={r[0]} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 text-[14px]">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-line bg-white text-[#12171f]"><Logo k={r[5]} size={16} /></span>
            <span className="font-mono text-[13.5px] text-ink">{r[0]}</span>
            <span className="text-ink-3">{r[1]}</span>
            <span className={cx('vz-chip ml-auto', TONE[r[4]])} style={{ fontSize: 12.5 }}>{r[3]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* Granted against used: each bar starts at what the identity is allowed, then
   shrinks to what CloudTrail shows it used; the rest is marked for removal. */
function GrantBars() {
  const ref = useRef(null);
  const seen = useInView(ref, { threshold: 0.4, once: true });
  const reduce = useReducedMotion();
  const done = seen || reduce;
  return (
    <div ref={ref} className="card p-6 md:p-9">
      {[['ecs-notify-svc', 214, 9, 'ecs'], ['lambda-kyc-sync', 88, 31, 'lambda'], ['glue-ledger-etl', 61, 44, 'glue']].map(([n, g, u, logo], i) => (
        <div key={n} className="border-b border-line py-5 first:pt-0 last:border-0 last:pb-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-3 font-mono text-[14px] text-ink"><span className="inline-flex h-8 w-8 items-center justify-center rounded-[12px] border border-line bg-white text-[#12171f]"><Logo k={logo} size={18} /></span>{n}</span>
            <span className="text-[14px] text-ink-3"><b className="text-ink num">{u}</b> used of <b className="text-ink num">{g}</b> granted · <b className="num" style={{ color: 'var(--color-crit)', opacity: done ? 1 : 0, transition: 'opacity .5s 1.2s' }}>{g - u} to remove</b></span>
          </div>
          <div className="relative mt-3 h-3 overflow-hidden rounded-full" style={{ background: 'repeating-linear-gradient(135deg, rgb(229 72 77 / .22) 0 6px, rgb(229 72 77 / .08) 6px 12px)' }}>
            <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: done ? `${(u / g) * 100}%` : '100%', background: A, transition: `width 1.4s cubic-bezier(.65,0,.35,1) ${i * 150}ms` }} />
          </div>
        </div>
      ))}
      <p className="mt-6 text-[14px] text-ink-3">Illustrative identities. Unused permissions are listed for removal with the CloudTrail evidence behind each one.</p>
    </div>
  );
}

const FAQ = [
  { title: 'What access does adapID need?', body: 'One read-only IAM role per AWS account, assumed with an external ID. Nothing is installed on workloads and nothing is written to your accounts.' },
  { title: 'Which identities are covered?', body: 'IAM users, roles, service-linked roles, access keys and workload identities across accounts and regions, including those with no owner, no recent use or no tag. Cross-account trusts and federated identities from Kubernetes and CI systems are mapped too.' },
  { title: 'How do you know what is used?', body: 'Granted permissions are compared with 90 days of CloudTrail activity, so unused access stands out for removal.' },
  { title: 'Where do you look for leaked secrets?', body: 'GitHub and AWS CodeCommit, with model-based triage so analysts see real exposures first, and full-history deep scans on demand.' },
  { title: 'How does it handle the OWASP Top 10 risks for non-human identities?', body: 'The checks cover the main ones: improper offboarding, secret leakage, over-privileged identities, long-lived credentials, insecure cloud deployment configurations and identity reuse across environments.' },
];

/* the AWS picture, drawn for a phone: the same three resources, at a size that reads */
function AwsArt() {
  const N = [['Users', 'IAM role'], ['Key', 'Access key'], ['Lightning', 'Lambda']];
  return (
    <div className="aws-art">
      <p className="aws-art-tag"><b>AWS</b> · prod-payments · ap-south-1</p>
      <div className="aws-art-row">{N.map(([ic, t], k) => <span key={t} className={k === 2 ? 'hot' : ''}><Icon name={ic} size={26} />{t}</span>)}</div>
      <i className="aws-art-loop" />
    </div>
  );
}

export default function Nhi() {
  const genRef = useRef(null);
  useGridPop(genRef, 'tbody tr');
  return (
    <Page>
      <Seo title={p.seoTitle} description={p.description} path={p.path} crumbs={[{ name: 'adapID AI', path: '/adapid-ai' }, { name: 'NHI Security for AWS', path: p.path }]} />
      <EHero
        mark="adapid"
        crumbs={[{ name: 'Products', to: '/' }, { name: 'adapID AI', to: '/adapid-ai' }, { name: 'NHI Security for AWS' }]}
        title="Every machine identity in your AWS accounts. Found, scored, watched."
        lead="Find every role, key and workload identity in AWS, see what each one really uses, and remove what it does not, with a fix you can trust."
        secondary={{ label: 'See granted versus used', to: '#gu-h' }}
        photo="/img/photos/analyst-laptop.webp" pos="45% 35%" alt="A cloud engineer reviewing access at his laptop"
        variant="navy" visual={<NhiScene />}
      />
      <EStats title="Machine identities now outnumber people, and most hold far more than they use." items={[p.stats[0], p.stats[1]]} />



      <Feature id="scale-h" say="Every machine identity has an owner, an age and a last-used date, so the unused ones are easy to find." title="Every key, role and service account, in one inventory" lead="Every access key, role and service account across your AWS accounts, with its owner, its age and what it really uses, under one policy, without slowing a single deploy.">
        <NhiScale />
      </Feature>
      <PhotoFeature id="pf-h" say="Most machine identities hold permissions they never use, so the fix list removes access nobody will miss." acc="adap" eyebrow="Where machine identities live" title="Every key, mapped to what it really uses." lead="90 days of CloudTrail decide what can go." img="/img/photos/p-aws.webp" phoneArt={<AwsArt />} panel={<Zoom w={680}><NhiFixTable /></Zoom>} points={[
          ['Key', 'Owner for every key', 'No orphaned access.'],
          ['ChartBar', 'Used vs granted', 'The safe fix, measured.'],
          ['ShieldCheck', 'Applied with approval', 'Nothing changes on its own.'],
        ]} />
      <Integrations title="Reads from" items={[['aws', 'AWS IAM'], ['aws', 'AWS CloudTrail'], ['kubernetes', 'Amazon EKS'], ['github', 'GitHub']]} />


      {/* lineage: where one key came from and everything it reaches */}
      <section className="sec" aria-labelledby="lin-h">
        <div className="wrap">
          <div className="island tone-d px-4 py-14 md:px-10 md:py-20">
            <SectionHead id="lin-h" eyebrow="Lineage" title="Every key has a history. adapID reads all of it." lead="Creator, storage, consumers and reach on one line. Know what breaks before you rotate." />
            <Reveal up className="mx-auto mt-14 max-w-[1120px]"><KeyLineage /></Reveal>
  </div>
        </div>
      </section>

      <section className="sec" aria-labelledby="wb-h">
        <div className="wrap grid items-center gap-12 lg:grid-cols-[.75fr_1.25fr] lg:gap-16">
          <SectionHead align="left" id="wb-h" acc={A} eyebrow="One view per identity" title="What it is, what it reaches, why it is risky, and the fix." lead="An owner, a risk level and a usage score for every machine identity." />
          <Reveal delay={100}><NhiWorkbench /></Reveal>
        </div>
      </section>

      <section className="sec" aria-labelledby="gu-h">
        <div className="wrap">
          <SectionHead id="gu-h" acc={A} eyebrow="Posture and access" title="Granted is not the same as used." lead="90 days of CloudTrail show what each identity actually uses." />
          <Reveal className="mx-auto mt-14 max-w-[900px]"><GrantBars /></Reveal>
        </div>
      </section>

      {/* vonder, vault: two watches in one place, vertical tabs beside the picture */}
      <section className="stage sec" aria-labelledby="watch-h">
        <div className="wrap">
          <p className="eyebrow" style={{ '--acc': A }}>After the inventory</p>
          <h2 id="watch-h" className="t-h2 mt-6" style={{ maxWidth: '22ch' }}>What changed, and what leaked.</h2>
          <div className="mt-12">
            <VTabs label="What adapID watches" acc={A} items={[
              { tab: 'NHI Genome', icon: 'Pulse', p: 'Each workload identity learns its normal calls, resources and schedule. Departures are graded, explained and sent for review.', node: <div ref={genRef}><Table caption="Workload identities and their departures from baseline" cols={['Identity', 'Departure from baseline', 'Baseline', 'Verdict']} rows={GENOME} /></div>, say: 'Most workloads stay inside their normal. One read a new bucket at 2:14 am, so it is marked malicious.' },
              { tab: 'Exposed secrets', icon: 'Code', p: 'Secrets found in GitHub and AWS CodeCommit are sorted by models, so analysts see real exposures before false alarms. Full-history deep scans on demand.', node: <LeakedKey />, say: 'Two keys found in code are real and live. The example key in the docs is harmless, so nobody is paged for it.' },
            ]} />
          </div>
        </div>
      </section>
      <EBenefits id="ben-h" title="Secure machine identities without slowing delivery" lead="Read-only to connect, with fixes applied only when you approve them." items={[
          ['eye', 'Every machine identity found', 'Roles, users, keys and workload identities across all your AWS accounts, including the ones nobody remembers creating.'],
          ['act', 'Least privilege, measured', 'Unused permissions removed against 90 days of real CloudTrail usage, so the fix never breaks a deploy.'],
          ['join', 'No standing secrets', 'Old and unused keys rotated or removed, each identity given an owner, and every change watched after.'],
        ]} />
      <EFaq items={FAQ} />
      <ResearchRow slugs={p.research} />
      <Related title="Other Deep Algorithms products" items={[LINKS.cirm, LINKS.zenstra, LINKS.ad]} />
      <CtaBand title={p.cta.title} body={p.cta.body} />
    </Page>
  );
}
