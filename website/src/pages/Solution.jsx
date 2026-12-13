import { useParams } from 'react-router';
import { Seo } from '../lib/head.jsx';
import { SOLUTION_PAGES } from '../data/solutions.js';
import { CERTS, CUSTOMERS } from '../data/site.js';
import { INDUSTRY_PROOF } from '../data/industryProof.js';
import CertSeal from '../components/CertSeal.jsx';
import { Brand } from '../components/Dash.jsx';
import { CtaBand, ResearchRow } from '../components/blocks.jsx';
import { LINKS } from '../components/ProductKit.jsx';
import { KeyLineage } from '../components/viz/refs.jsx';
import DecisionSteps from '../components/Decision.jsx';
import { Page, Hero, Stats, Steps, ProductTabs } from '../components/ent/Ent.jsx';
import { StatCycle, PhotoAlert } from '../components/IndustryHero.jsx';
import { PhotoRow } from '../components/PhotoRow.jsx';
import { DayRange } from '../components/DayRange.jsx';
import NotFound from './NotFound.jsx';

/* One template for the four industry pages, on the enterprise layout:
   a navy hero with a photograph of the people it protects and the number
   that matters most, sourced numbers, how we help, the products, then proof
   (customers, audits, the events we were at) and the systems it works with. */
const SCENE = { 'digital-platforms': KeyLineage, bfsi: DecisionSteps };
const SEE = { 'digital-platforms': 'One leaked key, traced from commit to customer data.', bfsi: 'One mule payment, stopped before the money moves.' };
const TEAM = { bfsi: 'banks and fintechs', healthcare: 'hospitals and health platforms', government: 'public-sector teams', 'digital-platforms': 'digital platforms' };
const KEY = { fraud: 'fraud', nhi: 'nhi', zenstra: 'zenstra', icms: 'icms', adapid: 'cirm', ad: 'ad' };

const PICS = { bfsi: ['contactless-pay', 'phone-hands'], healthcare: ['clinician-tablet', 'doctor-tablet'], government: ['tower-dusk', 'analyst-laptop'], 'digital-platforms': ['developer-night', 'engineering'] };

function HeroVisual({ s, pr, slug, lines }) {
  return (
    <div className="e-hero-col">
      <div className="e-hero-inset tall duo"><img src={`/img/photos/${pr.hero?.img || slug}.webp`} alt={pr.hero?.alt || ''} style={{ objectPosition: pr.hero?.pos }} width="1000" height="1100" fetchPriority="high" decoding="async" /></div>
      <PhotoAlert slug={slug} />
      <StatCycle stats={s.stats} lines={lines} />
    </div>
  );
}

export default function Solution() {
  const { slug } = useParams();
  const s = SOLUTION_PAGES[slug];
  if (!s) return <NotFound />;
  const V = SCENE[slug];
  const path = `/solutions/${slug}`;
  const products = s.products.map((k) => LINKS[KEY[k]]).filter(Boolean);
  const lines = [...new Set(products.map((x) => x.line))];
  const pr = INDUSTRY_PROOF[slug] || {};
  const names = Object.fromEntries(CUSTOMERS);
  return (
    <Page>
      <Seo title={s.seoTitle} description={s.description} path={path} crumbs={[{ name: s.name, path }]} />
      <Hero
        variant="navy"
        crumbs={[{ name: 'Solutions' }, { name: s.name }]}
        title={s.title}
        lead={s.sub}
        secondary={{ label: 'See the products', to: '#prod-h' }}
        visual={<HeroVisual s={s} pr={pr} slug={slug} lines={lines} />}
      />

      <Stats title={s.statTitle} items={s.stats.slice(1, 3)} pics={PICS[slug]} />

      {V && (
        <section className="e-sec" aria-labelledby="see-h">
          <div className="e-wrap">
            <h2 id="see-h" className="e-h2" style={{ maxWidth: '20ch' }}>{SEE[slug]}</h2>
            {V === DecisionSteps ? <div style={{ marginTop: 48 }}><V /></div> : <div className="e-panel blue" style={{ marginTop: 48 }}><div className="e-panel-in"><V /></div></div>}
          </div>
        </section>
      )}

      {slug === 'bfsi' && <DayRange id="day-h" lead="What a bank sees across the first ninety days of adapID fraud prevention. Drag the slider." />}

      <Steps id="help-h" title={s.helpTitle} items={s.help} />

      <ProductTabs title={`The products ${TEAM[slug] || 'teams'} run with us`} items={products} id="prod-h" />

      {/* proof: who already runs it, what we are audited against */}
      {pr.customers && (
        <section className="e-sec tight" aria-labelledby="proof-h">
          <div className="e-wrap ind-proof2">
            <div>
              <h2 id="proof-h" className="e-h2" style={{ fontSize: 'clamp(28px, 2.6vw, 38px)', maxWidth: '18ch' }}>Already trusted in {s.short === 'BFSI' ? 'banking and finance' : s.short.toLowerCase()}</h2>
              <ul className="e-logos ind-cust" aria-label="Customers">
                {pr.customers.map((k) => <li key={k}><img className="lg-l" src={`/img/logos/${k}.webp`} alt={names[k] || k} loading="lazy" decoding="async" /><img className="lg-d" src={`/img/logos/${k}-white.webp`} alt="" loading="lazy" decoding="async" /></li>)}
              </ul>
            </div>
            <div className="ind-audit">
              <p className="e-small" style={{ marginTop: 0 }}>Independently audited</p>
              <ul>
                {CERTS.map((c) => <li key={c.code}><CertSeal code={c.code} size={44} title={c.name} /><span><b>{c.name}</b><small>{c.desc}</small></span></li>)}
              </ul>
            </div>
          </div>
          {pr.quote && (
            <div className="e-wrap">
              <figure className="ind-quote"><blockquote>“{pr.quote.text}”</blockquote><figcaption><b>{pr.quote.name}</b>, {pr.quote.role}, {pr.quote.org}</figcaption></figure>
            </div>
          )}
        </section>
      )}

      {/* in the field: our own photographs, from events we were at */}
      {pr.field && (
        <section className="e-sec" aria-labelledby="field-h">
          <div className="e-wrap">
            <h2 id="field-h" className="e-h2" style={{ fontSize: 'clamp(28px, 2.6vw, 38px)', maxWidth: '20ch' }}>In the room with the people who run it</h2>
            <ul className="ind-news">
              {pr.field.map((f) => {
                const body = (<>
                  <span className="ind-news-img"><img src={`/img/events/${f.img}.webp`} alt="" loading="lazy" decoding="async" /></span>
                  <span className="ind-news-t"><small>{f.when}</small><b>{f.title}</b><span>{f.body}</span></span>
                </>);
                return <li key={f.title}>{f.href ? <a href={f.href} target="_blank" rel="noreferrer">{body}</a> : <div>{body}</div>}</li>;
              })}
            </ul>
            {pr.notes && <ul className="ind-notes2">{pr.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          </div>
        </section>
      )}

      {/* partners and the systems it works with */}
      {pr.works && (
        <section className="e-sec tight" aria-labelledby="eco-h">
          <div className="e-wrap">
            <h2 id="eco-h" className="e-h2" style={{ fontSize: 'clamp(28px, 2.6vw, 38px)' }}>{pr.partners ? 'Partners, and the systems we work with' : 'Works with the systems you already run'}</h2>
            {pr.partners && <p className="e-lead" style={{ marginTop: 16 }}>{pr.partners.map((p) => <span key={p.name}><b style={{ fontWeight: 600 }}>{p.name}</b>: {p.what}. </span>)}</p>}
            <ul className="e-logos">{pr.works.map(([k, t]) => <li key={t}><Brand k={k} s={22} /><span>{t}</span></li>)}</ul>
          </div>
        </section>
      )}

      <PhotoRow id="ind-h" current={slug} title="Every industry we protect" />
      <ResearchRow slugs={s.research} />
      <CtaBand title={s.cta.title} body={s.cta.body} />
    </Page>
  );
}
