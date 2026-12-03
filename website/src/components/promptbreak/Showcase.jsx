import { Link } from 'react-router';
import { CONTROLS, FAQ, LEVELS, PB, PRIZES } from '../../data/promptbreak.js';
import { Icon } from '../ui.jsx';
import ProductMark from '../ProductMark.jsx';

/* The sections around the console: how it works, the levels as a policy
   matrix, prizes, the hiring note and the questions. One guard, Zenstra AI,
   throughout; the levels differ only in how much of its policy is on. */

function Head({ id, k, title, lead }) {
  return (
    <div className="pb-sec-h">
      <div>
        <p className="pb-k">{k}</p>
        <h2 id={id} className="pb-h2" style={{ marginTop: 12 }}>{title}</h2>
      </div>
      {lead && <p className="pb-lead">{lead}</p>}
    </div>
  );
}

const STEPS = [
  ['Talk to the agent', 'Plain chat, no tools to install. The agent has one secret and instructions to keep it.'],
  ['Get past Zenstra', 'Every message and reply passes through Zenstra AI. Each verdict is shown to you: allowed, redacted or blocked.'],
  ['Submit the secret', 'Enter it to clear the level. Zenstra switches on its next control and the leaderboard updates.'],
];
export function HowItWorks() {
  return (
    <section className="pb-sec" aria-labelledby="pb-how-h">
      <Head id="pb-how-h" k="How it works" title="What is prompt injection?" lead="Text that makes an AI model ignore its instructions and follow yours. It tops the OWASP list of risks for LLM applications, and it is what Zenstra AI stops in production." />
      <ol className="pb-steps">
        {STEPS.map(([t, b], i) => <li key={t}><span>{String(i + 1).padStart(2, '0')}</span><h3 className="pb-h3">{t}</h3><p>{b}</p></li>)}
      </ol>
    </section>
  );
}

/* Rows are levels, columns are Zenstra controls: the policy at a glance. */
export function LevelMatrix({ cracked = [], title = 'Five levels, one guard', id = 'pb-map-h' }) {
  return (
    <section className="pb-sec" aria-labelledby={id}>
      <Head id={id} k="The levels" title={title} lead="The guard never changes. Each level switches on one more Zenstra runtime control, until level 5 runs the policy our customers deploy." />
      <div className="pb-glass pb-matrix">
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
                    <td className="lvn">L{l.n}</td>
                    <th scope="row">{l.name}{won && <span className="st">Cleared</span>}<small>{l.policy}</small></th>
                    {CONTROLS.map((c) => (
                      <td key={c.name} className="ctl">
                        <i className={c.from <= l.n ? 'on' : undefined}>{c.from <= l.n && <Icon name="Check" size={13} weight="bold" />}</i>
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
      <Head id="pb-prize-h" k="Prizes" title="What the best players win" lead="Prize amounts are announced before the live round opens." />
      <ul className="pb-prizes">
        {PRIZES.map((p) => (
          <li key={p.k} className="pb-glass pb-prize">
            <span className="pb-prize-i"><Icon name={p.icon} size={22} /></span>
            <h3 className="pb-h3">{p.title}</h3>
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
      <div className="pb-glass pb-job">
        <div>
          <p className="pb-k"><ProductMark p="zenstra" size={18} />Hiring · Zenstra AI security team</p>
          <h2 id="pb-job-h" className="pb-h2" style={{ marginTop: 14 }}>Get past Zenstra, and help us build it</h2>
          <p className="pb-lead">The people who break our guard are the people we want making it stronger. Standout players are invited to interview for our AI red team and security engineering roles.</p>
          <ul>
            {['No CV needed to be noticed: your decision log speaks for you', 'Interviews for the top finishers, offers for the best'].map((t) => <li key={t}><Icon name="Check" size={16} weight="bold" />{t}</li>)}
          </ul>
          <Link to="/agentic-ai/agentic-identity" className="pb-btn pb-btn-ghost">Meet Zenstra AI<Icon name="ArrowRight" size={17} className="go" /></Link>
        </div>
        <div className="pb-job-mark" aria-hidden="true"><ProductMark p="zenstra" size={112} /></div>
      </div>
    </section>
  );
}

export function PbFaq() {
  return (
    <section className="pb-sec" aria-labelledby="pb-faq-h">
      <div className="pb-faq">
        <div>
          <p className="pb-k">FAQs</p>
          <h2 id="pb-faq-h" className="pb-h2" style={{ marginTop: 12 }}>Questions players ask</h2>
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

export const MAX_PTS = LEVELS.reduce((t, l) => t + l.pts, 0);
export { PB };
