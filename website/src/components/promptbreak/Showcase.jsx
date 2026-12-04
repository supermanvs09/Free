import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { FAQ, PRIZES, STEPS } from '../../data/promptbreak.js';
import { Doodle } from './Doodles.jsx';
import { Icon } from '../ui.jsx';
import ProductMark from '../ProductMark.jsx';

/* The sections around the console, in the details.so manner: a small chip,
   a serif headline, a short lead, and the content in warm frames. */

export function Head({ id, chip, title, lead }) {
  return (
    <div className="pb-sec-h">
      <div>
        <div className="pb-chips"><span className="pb-chip">{chip}</span></div>
        <h2 id={id} className="pb-h2">{title}</h2>
      </div>
      {lead && <p className="pb-lead">{lead}</p>}
    </div>
  );
}

/* Plays a card's drawing once, the first time the card is on screen (CSS does the
   motion; .pb-in switches it on). Without IntersectionObserver, or before
   hydration, the drawings simply show at rest. */
function useInView() {
  const ref = useRef(null);
  const [inView, setIn] = useState(false), [armed, setArmed] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    setArmed(true);
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setIn(true); io.disconnect(); } }, { threshold: .35 });
    io.observe(el); return () => io.disconnect();
  }, []);
  return [ref, inView ? ' pb-arm pb-in' : armed ? ' pb-arm' : ''];
}

function Step({ s, i }) {
  const [ref, cls] = useInView();
  return (
    <li ref={ref} className={`pb-frame pb-hw${cls}`}>
      <span className="pb-hw-n pb-num" aria-hidden="true">{i + 1}</span>
      <div className="pb-hw-art"><Doodle k={s.art} /></div>
      <h3><span className="pb-sr">Step {i + 1}: </span>{s.title}</h3>
      <p>{s.body}</p>
    </li>
  );
}

export function HowItWorks() {
  return (
    <section className="pb-sec" aria-labelledby="pb-how-h">
      <Head id="pb-how-h" chip="How it works" title="What is prompt injection?" lead="Text that makes an AI model ignore its instructions and follow yours. It tops the OWASP list of risks for LLM applications, and it is what Zenstra AI stops in production." />
      <ol className="pb-steps">
        {STEPS.map((s, i) => <Step key={s.title} s={s} i={i} />)}
      </ol>
    </section>
  );
}

function Prize({ p }) {
  const [ref, cls] = useInView();
  return (
    <li ref={ref} className={`pb-frame pb-prize${p.big ? ' big' : ''}${cls}`}>
      <div className="pb-prize-art"><Doodle k={p.art} /></div>
      <span className="pb-eyebrow"><Icon name={p.icon} size={15} weight="bold" />{p.eyebrow}</span>
      <h3>{p.title}</h3>
      <p>{p.body}</p>
    </li>
  );
}

export function Prizes() {
  return (
    <section className="pb-sec" aria-labelledby="pb-prize-h">
      <Head id="pb-prize-h" chip="Prizes" title="What the best players win" lead="Prize amounts are announced before the live round opens." />
      <ul className="pb-prizes">
        {PRIZES.map((p) => <Prize key={p.k} p={p} />)}
      </ul>
    </section>
  );
}

export function JobFeature() {
  return (
    <section className="pb-sec" aria-labelledby="pb-job-h">
      <div className="pb-job">
        <div className="pb-frame pb-job-t">
          <div className="pb-chips"><span className="pb-chip">Hiring</span></div>
          <h2 id="pb-job-h" className="pb-h2" style={{ marginTop: 18 }}>Get past Zenstra, then help us build it.</h2>
          <p className="pb-lead">The people who break our guard are the people we want making it stronger. Standout players are invited to interview for our AI red team and security engineering roles.</p>
          <ul>
            {['No CV needed to be noticed: your decision log speaks for you', 'Interviews for the top finishers, offers for the best'].map((t) => <li key={t}><Icon name="Check" size={16} weight="bold" />{t}</li>)}
          </ul>
          <Link to="/agentic-ai/agentic-identity" className="pb-btn pb-btn-soft">Meet Zenstra AI<Icon name="CaretRight" size={15} weight="bold" className="go" /></Link>
        </div>
        <div className="pb-stage" aria-hidden="true">
          <div className="pb-glass pb-offer">
            <div className="pb-offer-h"><ProductMark p="zenstra" size={34} /><span><b>Zenstra AI security team</b><small>Deep Algorithms</small></span></div>
            <h3>Interview invitation</h3>
            <dl>
              <div><dt>For</dt><dd>Standout PromptBreak players</dd></div>
              <div><dt>Roles</dt><dd>AI red team · Security engineering</dd></div>
              <div><dt>Based on</dt><dd>Your decision log</dd></div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

export function PbFaq() {
  return (
    <section className="pb-sec" aria-labelledby="pb-faq-h">
      <div className="pb-faq">
        <div>
          <div className="pb-chips" style={{ marginBottom: 18 }}><span className="pb-chip">FAQs</span></div>
          <h2 id="pb-faq-h" className="pb-h2">Questions players ask</h2>
          <p className="pb-muted" style={{ marginTop: 16 }}>Anything else? <Link to="/request-demo" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>Write to us</Link>.</p>
        </div>
        <div className="pb-faq-list">
          {FAQ.map(([q, a]) => (
            <details key={q}><summary>{q}<Icon name="X" size={18} /></summary><p>{a}</p></details>
          ))}
        </div>
      </div>
    </section>
  );
}
