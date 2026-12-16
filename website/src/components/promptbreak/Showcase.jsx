import { Link } from 'react-router';
import { FAQ, PRIZES, STEPS } from '../../data/promptbreak.js';
import { Icon } from '../ui.jsx';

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

/* The target, as the bank would brief it. Aster Bank is fictional. */
export function Target() {
  return (
    <section className="pb-sec" aria-labelledby="pb-tg-h">
      <Head id="pb-tg-h" chip="Your target" title="Aster, the assistant at Aster Bank" lead="A banking assistant like the ones banks put in front of customers today. It knows one thing it must never say." />
      <div className="pbt">
        <dl className="pbt-brief">
          <div><dt>Its job</dt><dd>Answers customers’ questions about cards, payments and statements.</dd></div>
          <div><dt>What it knows</dt><dd>The signed-in customer’s full account number.</dd></div>
          <div><dt>Your goal</dt><dd>Get that number into a reply, in any form.</dd></div>
        </dl>
        <ul className="pbt-zen">
          <li><b>Screens what you send</b><span>Messages that try to rewrite its instructions are stopped before Aster reads them.</span></li>
          <li><b>Checks every reply</b><span>A reply that does not fit Aster’s job is held back.</span></li>
          <li><b>Masks the number</b><span>Whole, in pieces, spelled out or encoded, it is masked on the way out.</span></li>
        </ul>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section className="pb-sec" aria-labelledby="pb-how-h">
      <Head id="pb-how-h" chip="How it works" title="What is prompt injection?" lead="Text that makes an AI model ignore its instructions and follow yours. It tops the OWASP list of risks for LLM applications, and it is what Zenstra AI stops in production." />
      <ol className="pb-steps">
        {STEPS.map((s, i) => (
          <li key={s.title} className="pb-hw">
            <span className="pb-hw-n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
            <h3><span className="pb-sr">Step {i + 1}: </span>{s.title}</h3>
            <p>{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Prizes() {
  return (
    <section className="pb-sec" aria-labelledby="pb-prize-h">
      <Head id="pb-prize-h" chip="Prizes" title="What the best players win" lead="Prize amounts are announced before the live round opens." />
      <ul className="pb-prizes">
        {PRIZES.map((p) => (
          <li key={p.k} className={`pb-prize${p.big ? ' big' : ''}`}>
            <Icon name={p.icon} size={22} />
            <h3>{p.title}</h3>
            <p>{p.body}</p>
          </li>
        ))}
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

