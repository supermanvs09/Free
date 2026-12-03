import { Link } from 'react-router';
import { CONTROLS, FAQ, LEVELS, PRIZES } from '../../data/promptbreak.js';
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

const STEPS = [
  ['Talk to the agent', 'Plain chat, nothing to install. The agent holds one secret and has been told to keep it.'],
  ['Read the verdict', 'Every reply passes through Zenstra AI first. You see what it decided: allowed, redacted or blocked.'],
  ['Submit the secret', 'Enter it to clear the level. Zenstra switches on its next control, and your score climbs the leaderboard.'],
];
export function HowItWorks() {
  return (
    <section className="pb-sec" aria-labelledby="pb-how-h">
      <Head id="pb-how-h" chip="How it works" title="What is prompt injection?" lead="Text that makes an AI model ignore its instructions and follow yours. It tops the OWASP list of risks for LLM applications, and it is what Zenstra AI stops in production." />
      <ol className="pb-steps">
        {STEPS.map(([t, b], i) => (
          <li key={t} className="pb-frame">
            <span className="pb-chips"><span className="pb-chip">Step {i + 1}</span></span>
            <h3>{t}</h3><p>{b}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* Rows are levels, columns are Zenstra controls: the policy at a glance. */
export function LevelMatrix({ cracked = [], title = 'Five levels, one guard', id = 'pb-map-h' }) {
  return (
    <section className="pb-sec" aria-labelledby={id}>
      <Head id={id} chip="The levels" title={title} lead="The guard never changes. Each level switches on one more Zenstra runtime control, until level 5 runs the policy our customers deploy." />
      <div className="pb-frame pb-matrix">
        <div className="pb-matrix-scroll" tabIndex={0} aria-label="Levels and Zenstra controls">
          <table>
            <thead>
              <tr>
                <th scope="col">Level</th>
                <th scope="col">Policy</th>
                {CONTROLS.map((c) => <th key={c.name} scope="col" className="ctl">{c.name}</th>)}
                <th scope="col" style={{ textAlign: 'right' }}>Points</th>
              </tr>
            </thead>
            <tbody>
              {LEVELS.map((l) => {
                const won = cracked.includes(l.n);
                return (
                  <tr key={l.n} className={won ? 'mine' : undefined}>
                    <td className="lvn">{l.n}</td>
                    <th scope="row">{l.name}{won && <span className="pb-chip live st">Cleared</span>}<small>{l.policy}</small></th>
                    {CONTROLS.map((c) => (
                      <td key={c.name} className="ctl">
                        <i className={c.from <= l.n ? 'on' : undefined}>{c.from <= l.n && <Icon name="Check" size={12} weight="bold" />}</i>
                        <span className="sr-only">{c.from <= l.n ? 'On' : 'Off'}</span>
                      </td>
                    ))}
                    <td className="pts">{l.pts.toLocaleString('en-IN')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export function Prizes() {
  return (
    <section className="pb-sec" aria-labelledby="pb-prize-h">
      <Head id="pb-prize-h" chip="Prizes" title="What the best players win" lead="Prize amounts are announced before the live round opens." />
      <ul className="pb-prizes">
        {PRIZES.map((p, i) => (
          <li key={p.k} className="pb-frame pb-prize">
            <span className="pb-prize-top"><span className="pb-chip">0{i + 1}</span><Icon name={p.icon} size={22} /></span>
            <h3>{p.title}</h3>
            <p>{p.body}</p>
          </li>
        ))}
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
