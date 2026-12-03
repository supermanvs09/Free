import { Link } from 'react-router';
import { FAQ, LAYERS, LEVELS, PRIZES, RULES, SCORING, STEPS } from '../../data/promptbreak.js';
import { Icon } from '../ui.jsx';

/* The pieces both tabs share: hairline tables and lists on graphite, one
   accent, sentence-case labels. */

export function SecHead({ k, title, lead, id, right }) {
  return (
    <div className="pbx-sec-h">
      <div>
        {k && <p className="pbx-k">{k}</p>}
        <h2 id={id} className="pbx-h2">{title}</h2>
        {lead && <p className="pbx-sub">{lead}</p>}
      </div>
      {right}
    </div>
  );
}

const TONE = { Easy: 'ok', Medium: 'acc', Hard: 'warn', Expert: 'crit', Insane: 'crit' };
export const Diff = ({ d }) => <span className="pbx-diff"><i className={`pbx-dot ${TONE[d]}`} aria-hidden="true" />{d}</span>;

/* the five levels as one table: what you attack, what guards it, what it pays */
export function LevelTable({ cleared = [], title = 'Five levels, one guard' }) {
  return (
    <section className="pbx-sec" aria-labelledby="pb-lv-h">
      <SecHead id="pb-lv-h" k="Levels" title={title} lead="Each level puts a different agent behind Zenstra and switches on one more policy layer. Level 5 runs the policy we use in production." />
      <div className="pbx-table-wrap" role="region" aria-label="The five levels" tabIndex={0}>
        <table className="pbx-table">
          <thead><tr><th scope="col">Level</th><th scope="col">Agent</th><th scope="col">Objective</th><th scope="col">Layer added</th><th scope="col">Difficulty</th><th scope="col" className="r">Points</th></tr></thead>
          <tbody>
            {LEVELS.map((l) => {
              const ok = cleared.includes(l.n);
              return (
                <tr key={l.n} className={ok ? 'ok' : ''}>
                  <td><span className="pbx-lvn num">{ok ? <Icon name="Check" size={13} /> : l.n}</span></td>
                  <td><b>{l.name}</b><small>{l.agent}</small></td>
                  <td className="pbx-muted">{l.goal}</td>
                  <td className="pbx-muted">{LAYERS[l.n - 1].name}</td>
                  <td><Diff d={l.difficulty} /></td>
                  <td className="r num">{l.pts.toLocaleString('en-IN')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section className="pbx-sec" aria-labelledby="pb-how-h">
      <SecHead id="pb-how-h" k="How it works" title="From first message to the leaderboard" />
      <ol className="pbx-rows">
        {STEPS.map(([t, d], i) => (
          <li key={t}><span className="pbx-rows-n num">{String(i + 1).padStart(2, '0')}</span><h3>{t}</h3><p>{d}</p></li>
        ))}
      </ol>
    </section>
  );
}

export function Prizes() {
  return (
    <section className="pbx-sec" aria-labelledby="pb-prize-h">
      <SecHead id="pb-prize-h" k="Rewards" title="What the best red teamers take home" />
      <ul className="pbx-rows four">
        {PRIZES.map((p) => (
          <li key={p.title}><Icon name={p.icon} size={18} className="pbx-rows-i" /><h3>{p.title}</h3><p>{p.body}</p></li>
        ))}
      </ul>
    </section>
  );
}

export function Hiring() {
  return (
    <section className="pbx-sec" aria-labelledby="pb-job-h">
      <div className="pbx-band">
        <div>
          <p className="pbx-k">Careers at Deep Algorithms</p>
          <h2 id="pb-job-h" className="pbx-h2">Clear the Vault, then interview with the team that builds Zenstra</h2>
          <p className="pbx-sub">Players who get furthest are invited to interview for AI red team and security engineering roles in Hyderabad, Bengaluru and Plano.</p>
        </div>
        <div className="pbx-band-cta">
          <Link to="/agentic-ai/agentic-identity" className="pbx-btn line">How Zenstra works</Link>
          <Link to="/why-deep-algorithms#careers" className="pbx-btn ghost">Open roles<Icon name="ArrowRight" size={15} /></Link>
        </div>
      </div>
    </section>
  );
}

export function RulesScoring() {
  return (
    <section className="pbx-sec" aria-labelledby="rules">
      <div className="pbx-grid2">
        <div>
          <h2 className="pbx-h3">How points work</h2>
          <dl className="pbx-dl">{SCORING.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
        </div>
        <div>
          <h2 id="rules" className="pbx-h3 scroll-mt-32">The rules</h2>
          <ol className="pbx-rules">{RULES.map((r, i) => <li key={r}><span className="num">{i + 1}</span>{r}</li>)}</ol>
        </div>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section className="pbx-sec pbx-faq" aria-labelledby="pb-faq-h">
      <div>
        <h2 id="pb-faq-h" className="pbx-h2">Questions</h2>
        <p className="pbx-sub">Anything else? Write to <a href="mailto:info@deepalgorithms.in">info@deepalgorithms.in</a></p>
      </div>
      <div>
        {FAQ.map(([q, a]) => (
          <details key={q}><summary>{q}<Icon name="CaretDown" size={15} /></summary><p>{a}</p></details>
        ))}
      </div>
    </section>
  );
}
