import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CERTS } from '../data/site.js';
import { Roll } from '../components/ui.jsx';
import { scrollToY } from '../lib/smooth.js';

/* The home hero, editorial: the live sentence set huge, with our three products
   standing in the line as pills (adapID before "human", Zenstra before
   "AI agent", ICMS before "identity"), a hand-drawn ring round "every", a
   rotating AI-SPM badge, and two certification tapes crossing at the slash's
   angle. Words rise once the intro has handed off (or at once without one). */

const Arrow = () => <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

const PILLS = {
  adapid: { img: '/brand/products/adapid.webp', name: 'adapID AI', bg: '#dff1ff' },
  zenstra: { img: '/brand/products/zenstra.webp', name: 'Zenstra AI', bg: '#e6e8ff' },
  icms: { img: '/brand/products/icms.webp', name: 'ICMS', bg: '#dcf3fb' },
};
function Pill({ p, i }) {
  const d = PILLS[p];
  return (
    <span className="hx-pill" style={{ '--bg': d.bg, '--i': i }} aria-hidden="true">
      <img src={d.img} alt="" width="96" height="96" decoding="async" />
      <span className="hx-pill-n" data-n={d.name} />
    </span>
  );
}

// the sentence, word by word; a pill sits before some words
const LINE = [['Discover'], ['every', 'ring'], ['human,', 'adapid'], ['machine'], ['and'], ['AI agent', 'zenstra'], ['identity.', 'icms']];

const TAPE = [...CERTS.map((c) => c.name), 'Humans', 'Machines', 'AI agents', 'Built in Hyderabad'];
function Tape({ cls, rev }) {
  const run = [...TAPE, ...TAPE];
  return (
    <div className={`hx-tape ${cls}`} aria-hidden="true">
      <div className={`hx-tape-t${rev ? ' rev' : ''}`}>{[0, 1].map((k) => <span key={k}>{run.map((w, j) => <span key={j}>{w}<i>✦</i></span>)}</span>)}</div>
    </div>
  );
}

export default function HeroEditorial() {
  const [go, setGo] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const html = document.documentElement;
    const start = () => setGo(true);
    if (html.classList.contains('intro-on') || html.classList.contains('intro-pre')) {
      let t2;
      // let the flying lockup clear the headline before its words rise, so the two never cross
      const later = () => { t2 = setTimeout(start, 300); };
      window.addEventListener('da:intro-done', later, { once: true });
      const t = setTimeout(start, 9000); // never strand the hero if the intro is skipped some other way
      return () => { window.removeEventListener('da:intro-done', later); clearTimeout(t); clearTimeout(t2); };
    }
    start();
    return undefined;
  }, []);
  const toAgents = (e) => {
    e.preventDefault();
    const el = document.getElementById('agentic-ai');
    if (el) { scrollToY(el.getBoundingClientRect().top + window.scrollY - 72); el.focus({ preventScroll: true }); }
  };
  let wi = 0, pi = 0;
  return (
    <section ref={ref} className={`hx${go ? ' go' : ''}`} aria-labelledby="hero-h">
      <div className="hx-wrap">
        <h1 id="hero-h" className="hx-h">
          {LINE.map(([w, extra]) => {
            const k = wi++;
            const pill = extra && extra !== 'ring' ? <Pill p={extra} i={pi++} /> : null;
            return [
              k ? ' ' : null,
              <span key={w} className="hx-wd" style={{ '--w': k }}>
                {pill}
                <span className="hx-wm"><span className="hx-wi">{w}</span>{extra === 'ring' && (
                  <svg className="hx-ring" viewBox="0 0 300 120" preserveAspectRatio="none" aria-hidden="true"><path d="M152 14C78 8 14 30 12 62c-2 34 70 50 150 46 76-4 130-26 126-56C284 22 214 8 140 12 108 14 84 20 64 30" /></svg>
                )}</span>
              </span>,
            ];
          })}
        </h1>
        <div className="hx-foot">
          <p className="hx-sub rd-sub2">Securing your Identities and Digital Ecosystem from AI&#8209;driven threats.</p>
          <div className="hx-cta">
            <Link to="/request-demo" className="hx-btn solid"><Roll>Book a demo</Roll></Link>
            <a href="#agentic-ai" className="hx-btn ghost" onClick={toAgents}><Roll>Try agentic AI security</Roll><Arrow /></a>
          </div>
        </div>
        <a href="#aispm" className="hx-badge" aria-label="Continuous AI Security Posture Management: read more"
          onClick={(e) => { e.preventDefault(); const el = document.getElementById('aispm'); if (el) scrollToY(el.getBoundingClientRect().top + window.scrollY - 72); }}>
          <svg viewBox="0 0 200 200" aria-hidden="true"><defs><path id="hx-circ" d="M100 100m-78 0a78 78 0 1 1 156 0a78 78 0 1 1-156 0" /></defs>
            <text><textPath href="#hx-circ">Continuous AI-SPM ✦ every identity ✦ every intent ✦ </textPath></text></svg>
          <img src="/brand/mark.webp" alt="" width="64" height="67" />
        </a>
      </div>
      <Tape cls="a" />
      <Tape cls="b" rev />
    </section>
  );
}
