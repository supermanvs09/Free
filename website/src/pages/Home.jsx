import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Seo } from '../lib/head.jsx';
import ProductMark from '../components/ProductMark.jsx';
import { CERTS, CUSTOMERS } from '../data/site.js';
import { SOLUTION_PAGES } from '../data/solutions.js';
import { POSTS, formatDate } from '../data/posts.js';
import CertSeal from '../components/CertSeal.jsx';
import { PRODUCT_MENU } from '../data/nav.js';
import FilmModal, { OVERVIEW, openFilm } from '../components/home/FilmModal.jsx';
import { scrollToY } from '../lib/smooth.js';
import { IconStack } from '../lib/nullmotion.jsx';
import AgenticSecurity from '../components/AgenticSecurity.jsx';
import { Feature, IdentityGraph, NhiInventory, PostureGlance, SignalsPipeline, Wide } from '../components/showcase.jsx';
import Platforms from '../home/Platforms.jsx';
import Intro from '../home/Intro.jsx';
import { startScrollStory } from '../home/scrollStory.js';
import { ClaudeBlock } from '../home/Agents.jsx';
import { Roll, ScrollWords } from '../components/ui.jsx';

/* Home (round 3). The order enterprise security leaders use, measured in
   docs/reference/home-ia.md: promise → proof → one signature platform
   statement → products → industries → proof → research → demo. Two moving
   pictures only: the ambient hero wave and the film's Claude scene in the
   Zenstra card. Everything else is still. Visual direction: Dribbble shot
   'Liberty' (Emura), shortlist option A. */

const Arrow = () => <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
const Tick = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
const Play = () => <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg>;

const LOGOS = ['meity', 'canara-bank', 'karnataka-bank', 'dcb-bank', 'ncrtc', 'iit-kanpur', 'iit-mandi', 'iiit-hyderabad', 'bhaktivedanta', 'ccoe'];
const PROD = {
  zenstra: { secures: 'AI agents', line: 'Every AI agent, copilot and MCP server found, owned and scoped to its task, with each action checked before it runs.' },
  adapid: { secures: 'Human and machine identities', line: 'A live risk score for every login, key and service account, with the response decided the moment behaviour changes.' },
  icms: { secures: 'Personal data under the DPDP Act', line: 'Personal data found across your estate, every access checked for purpose and consent, and audit evidence on demand.' },
};

/* The AI-SPM film, as a card: a silent cut plays on a loop in the box
   (paused off screen, never for reduced motion, with its own pause control);
   a click opens the full film with sound and captions. */
function FilmTeaser() {
  const box = useRef(null), vid = useRef(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const v = vid.current; if (!v) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setPaused(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !v.dataset.user) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.25 });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);
  const toggle = (e) => {
    e.stopPropagation(); const v = vid.current;
    if (v.paused) { delete v.dataset.user; v.play().catch(() => {}); setPaused(false); } else { v.dataset.user = '1'; v.pause(); setPaused(true); }
  };
  return (
    <div className="ft" ref={box}>
      <button type="button" className="ft-open" onClick={() => openFilm(0, OVERVIEW)} aria-label={`Watch the AI-SPM overview film, ${OVERVIEW.length}, with sound and captions`}>
        <video ref={vid} className="ft-v" src="/video/ai-spm-teaser.mp4" poster={OVERVIEW.poster} muted loop playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />
        <span className="ft-shade" aria-hidden="true" />
        <span className="ft-cta" aria-hidden="true"><span className="ft-play"><Play /></span><span><b>Watch the overview</b><small>AI-SPM in {OVERVIEW.length}, with sound</small></span></span>
      </button>
      <button type="button" className="ft-pause" onClick={toggle} aria-label={paused ? 'Play the preview' : 'Pause the preview'}>{paused ? <Play /> : <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" /></svg>}</button>
    </div>
  );
}

const WHO = [
  ['bfsi', 'ind-bfsi', 'Banks and fintechs', 'Mule payments stopped at the payee.', '50% 35%'],
  ['healthcare', 'healthcare', 'Hospitals and health platforms', 'Every patient record, opened for a reason.', '50% 40%'],
  ['government', 'ind-government', 'Government and public sector', 'Citizen data kept in your own environment.', '50% 40%'],
  ['digital-platforms', 'digital-platforms', 'Digital platforms', 'The keys and agents behind every deploy.', '50% 40%'],
];

export default function Home() {
  const root = useRef(null);
  useEffect(() => { let stop = () => {}; let gone = false; startScrollStory(root.current).then((f) => { if (gone) f(); else stop = f; }); return () => { gone = true; stop(); }; }, []);
  const menu = Object.fromEntries(PRODUCT_MENU.map((l) => [l.key, l]));
  const names = Object.fromEntries(CUSTOMERS);
  return (
    <div ref={root} className="dx">
      <Intro />
      <Seo path="/" description="Deep Algorithms discovers every human, machine and AI agent identity in your enterprise and protects each one from AI-driven threats with Continuous AI Security Posture Management. ISO 27001, SOC 2 Type II, ISO 42001." />

      {/* 1 · HERO: the promise and two actions, in the middle of the first screen */}
      <section className="dx-hero rd-hero" aria-labelledby="hero-h">
        <div className="dx-wrap">
          <h1 id="hero-h" className="rise" style={{ '--d': '40ms' }}>Discover every human, machine and AI&nbsp;agent identity.</h1>
          <p className="rd-sub2 rise" style={{ '--d': '120ms' }}>Securing your Identities and Digital Ecosystem from AI&#8209;driven threats.</p>
          <div className="dx-hero-cta rise" style={{ '--d': '200ms' }}>
            <Link to="/request-demo" className="dx-btn solid"><Roll>Book a demo</Roll></Link>
            <a href="#agentic-ai" className="dx-btn ghost" onClick={(e) => { e.preventDefault(); const el = document.getElementById('agentic-ai'); if (el) { scrollToY(el.getBoundingClientRect().top + window.scrollY - 72); el.focus({ preventScroll: true }); } }}><Roll>Try agentic AI security</Roll><Arrow /></a>
          </div>
        </div>
      </section>

      {/* 2 · PROOF, in the first scroll */}
      <section className="dx-proof" aria-labelledby="proof-h">
        <div className="dx-wrap">
          <h2 id="proof-h" className="dx-proof-h">Trusted by banks, government and enterprises across India</h2>
          <ul className="dx-logos">
            {LOGOS.map((k) => <li key={k}><img src={`/img/logos/${k}-white.webp`} alt={names[k]} loading="lazy" decoding="async" /></li>)}
          </ul>
          <ul className="dx-certs" aria-label="Certifications">
            {CERTS.map((c) => <li key={c.code}>{c.name}</li>)}
          </ul>
        </div>
      </section>

      {/* 3 · CONTINUOUS AI-SPM: the name and the promise (the globe is kept in AispmGlobe.jsx) */}
      <section id="aispm" className="dx-band ink ai-band scroll-mt-20" aria-labelledby="aispm-h">
        <div className="dx-wrap">
          <div className="ai-title">
            <h2 id="aispm-h" className="ai-big">Continuous AI Security Posture Management</h2>
            <p className="ai-sub">Secure every identity, verify every intent.</p>
          </div>
          <FilmTeaser />
        </div>
      </section>

      {/* 3a · the posture of human and machine identities, protected from AI-driven threats */}
      <div className="sc-agentic sp-part">
        <div className="wrap sc-intro">
          <p className="sc-eyebrow">Identity security posture</p>
          <h2 className="sc-title">Every human and machine identity, hardened against AI-driven attacks.</h2>
          <ScrollWords className="sc-lead sws-big" text="Attackers now use AI to write the perfect phishing mail, hijack sessions and try leaked keys at machine speed. We keep each identity's posture strong and act the moment one is used against you." />
        </div>
        <Wide id="sp-ov" eyebrow="How exposed are we?" title="Your identity posture in one view, and what moves it" lead="Open issues ranked by severity, MFA coverage and every connected source, for people and machines alike.">
          <PostureGlance />
        </Wide>
        <Feature id="sp-graph" eyebrow="Who can reach what?" title="See every account a person really holds" lead="One person, five systems, three risks nobody had joined up. adapID links each identity to every account behind it, so an unused cloud admin or a missing MFA is found before an attacker finds it.">
          <IdentityGraph />
        </Feature>
        <Feature id="sp-nhi" flip eyebrow="What about machines?" title="Bring every machine identity to light" lead="Roles, keys, service accounts and workload identities in one inventory, each with an owner, a privilege and when it was last used, so dormant keys are rotated or removed.">
          <NhiInventory />
        </Feature>
        <Feature id="sp-sig" eyebrow="Who is attacking?" title="Catch AI-driven attacks with signals from your whole stack" lead="Your identity provider, email, endpoint, device and cloud logs feed one risk engine, so an AI-written phish, a replayed session or a bot trying leaked keys is seen for what it is.">
          <SignalsPipeline />
        </Feature>
      </div>

      {/* 4 · AGENTIC AI SECURITY (the hero's second action lands here) */}
      <AgenticSecurity id="agentic-ai" rows={['find', 'run']} />

      {/* 4b · ZENSTRA AI IN ACTION: the film's Claude scene, on its own */}
      <section className="dx-band ink" aria-labelledby="zen-h">
        <div className="dx-wrap">
          <div className="dx-head-s">
            <div>
              <p className="dx-k">Zenstra AI in action</p>
              <h2 id="zen-h" className="dx-h2">Secrets stopped before they leave the laptop.</h2>
            </div>
            <p className="dx-lead">A developer pastes a production .env into Claude to debug a deploy. Zenstra reads the prompt on the device, finds the keys and the password, and blocks it before it is sent.</p>
          </div>
          <article className="px-feature">
            <div className="px-feature-t">
              <div className="px-id"><ProductMark p="zenstra" size={40} /><span><b>Zenstra AI</b><small>AI agents</small></span></div>
              <h3 className="dx-h3">Let AI agents act. Check every action first.</h3>
              <ul className="px-ticks">
                <li><Tick />Discovery on every device: Copilot, ChatGPT, Claude Code and Cursor</li>
                <li><Tick />Workflow security: every hop checked against its task</li>
                <li><Tick />Cloud security: a gateway in your VPC, p95 18 ms</li>
              </ul>
              <Link to={menu.zenstra.path} className="dx-link">Explore Zenstra AI <Arrow /></Link>
            </div>
            <ClaudeBlock />
          </article>
        </div>
      </section>

      {/* 5 · OUR PRODUCTS, one lit card */}
      <Platforms />

      {/* 5b · WHO WE PROTECT: the people in each industry, photographed at work */}
      <section className="dx-band who-band" aria-labelledby="who-h">
        <div className="dx-wrap">
          <div className="dx-head-s">
            <div>
              <p className="dx-k">Who we protect</p>
              <h2 id="who-h" className="dx-h2">Built for the teams who run critical services.</h2>
            </div>
            <p className="dx-lead">Banks, hospitals, government departments and digital platforms, each with its own attacks and its own regulator.</p>
          </div>
          <ul className="who">
            {WHO.map(([slug, img, name, line, pos]) => {
              const sp = SOLUTION_PAGES[slug];
              return (
                <li key={slug}>
                  <Link to={`/solutions/${slug}`} className="who-card">
                    <img src={`/img/photos/${img}.webp`} alt="" loading="lazy" decoding="async" style={{ objectPosition: pos }} />
                    <span className="who-t"><b>{name}</b><span>{line}</span><em><strong className="num">{sp.stats[0].v}</strong> {sp.stats[0].l}</em><i>Explore<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></i></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* 6 · CERTIFICATIONS */}
      <section className="dx-band paper light sheet-up" aria-labelledby="num-h">
        <div className="dx-wrap">
          <div className="dx-head-s">
            <div>
              <p className="dx-k">Certifications</p>
              <h2 id="num-h" className="dx-h2">Certified and independently audited.</h2>
            </div>
            <p className="dx-lead">Audited every year against the standards enterprises and regulators expect.</p>
          </div>
          <ul className="ce-grid">
            {CERTS.map((c) => <li key={c.code}><CertSeal code={c.code} size={72} /><b>{c.name}</b><span>{c.desc}</span></li>)}
          </ul>
        </div>
      </section>

      {/* 7 · RESEARCH */}
      <section className="dx-band ink" aria-labelledby="res-h">
        <div className="dx-wrap">
          <div className="rs-head">
            <div>
              <p className="dx-k">Research</p>
              <h2 id="res-h" className="dx-h2">How identities get attacked, and how to stop it.</h2>
            </div>
            <Link to="/blogs" className="dx-link">All research <Arrow /></Link>
          </div>
          <div className="rs-grid">
            {POSTS.slice(0, 3).map((p) => (
              <Link key={p.slug} to={`/blogs/${p.slug}`} className="rs-card">
                <span className="rs-cat">{p.category}</span>
                <span className="rs-t">{p.title}</span>
                <span className="rs-x">{p.excerpt}</span>
                <span className="rs-m">{formatDate(p)} · {p.read} min read</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 8 · THE CLOSE: one ask, over a horizon of light */}
      <section className="dx-band ink hz-cta" aria-labelledby="close-h">
        <div className="dx-wrap">
          {/* the three product lines rise and fan out, as on every product page */}
          <IconStack className="mb-10" />
          <h2 id="close-h" className="dx-h2">Find your riskiest identity before attackers do.</h2>
          <p className="dx-lead">A 30-minute session with a Deep Algorithms engineer, on your own environment, with your own questions.</p>
          <Link to="/request-demo" className="dx-btn solid"><Roll>Book a demo</Roll></Link>
        </div>
        <div aria-hidden="true" className="cta-glow" />
      </section>
      <FilmModal />
    </div>
  );
}
