import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { FAQ, PRIZES, STEPS } from '../../data/promptbreak.js';
import { Doodle } from './Doodles.jsx';
import { Icon, Roll } from '../ui.jsx';

/* The sections around the console, in the details.so manner: a small chip,
   a serif headline, a short lead, and the content in warm frames. */

export function Head({ id, chip, title, lead }) {
  return (
    <div className="pb-sec-h">
      <div>
        <p className="pb-kicker">{chip}</p>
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

export function PbFaq() {
  return (
    <section className="pb-sec" aria-labelledby="pb-faq-h">
      <div className="pb-faq">
        <div>
          <p className="pb-kicker">Questions</p>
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

