import { Link } from 'react-router';
import { FAQ, LAYERS, LEVELS, PRIZES, RULES, SCORING, STEPS } from '../../data/promptbreak.js';
import { Icon } from '../ui.jsx';
import ProductMark from '../ProductMark.jsx';

/* The pieces both tabs share, in the enterprise style of the rest of the site:
   hairline tables, quiet cards, one accent. */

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

export const Diff = ({ d }) => <span className={`pbx-diff ${d.toLowerCase()}`}>{d}</span>;

/* the five levels as one table: what you attack, what guards it, what it pays */
export function LevelTable({ cleared = [], title = 'Five levels. One guard.' }) {
  return (
    <section className="pbx-sec" aria-labelledby="pb-lv-h">
      <SecHead id="pb-lv-h" k="The levels" title={title} lead="Every level puts a different AI agent behind Zenstra and switches on one more of its policy layers. Level 5 is the policy we run in production." />
      <div className="pbx-table-wrap" role="region" aria-label="The five levels" tabIndex={0}>
        <table className="pbx-table">
          <thead><tr><th scope="col">Level</th><th scope="col">Agent</th><th scope="col">Objective</th><th scope="col">Zenstra layer added</th><th scope="col">Difficulty</th><th scope="col" className="r">Points</th></tr></thead>
          <tbody>
            {LEVELS.map((l) => {
              const ok = cleared.includes(l.n);
              return (
                <tr key={l.n} className={ok ? 'ok' : ''}>
                  <td><span className="pbx-lvn">{ok ? <Icon name="Check" size={13} weight="bold" /> : l.n}</span></td>
                  <td><b>{l.name}</b><small>{l.agent}</small></td>
                  <td className="pbx-muted">{l.goal}</td>
                  <td><span className="pbx-layer"><ProductMark p="zenstra" size={14} />{LAYERS[l.n - 1].name}</span></td>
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
      <SecHead id="pb-how-h" k="How it works" title="Three steps from first message to the leaderboard." />
      <ol className="pbx-steps">
        {STEPS.map(([t, d], i) => (
          <li key={t}><span className="pbx-step-n num">{String(i + 1).padStart(2, '0')}</span><h3>{t}</h3><p>{d}</p></li>
        ))}
      </ol>
    </section>
  );
}

export function Prizes() {
  return (
    <section className="pbx-sec" aria-labelledby="pb-prize-h">
      <SecHead id="pb-prize-h" k="Rewards" title="What the best red teamers take home." />
      <ul className="pbx-cards">
        {PRIZES.map((p) => (
          <li key={p.title} className="pbx-card"><span className="pbx-ico"><Icon name={p.icon} size={20} /></span><h3>{p.title}</h3><p>{p.body}</p></li>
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
          <p className="pbx-k"><ProductMark p="zenstra" size={16} />Careers at Deep Algorithms</p>
          <h2 id="pb-job-h" className="pbx-h2">Clear the Vault, and come and build Zenstra with us.</h2>
          <p className="pbx-sub">The players who get furthest are invited to interview for our AI red team and security engineering roles, in Hyderabad, Bengaluru and Plano.</p>
        </div>
        <div className="pbx-band-cta">
          <Link to="/agentic-ai/agentic-identity" className="pbx-btn line">See how Zenstra works<Icon name="ArrowRight" size={16} /></Link>
          <Link to="/why-deep-algorithms#careers" className="pbx-btn ghost">Open roles</Link>
        </div>
      </div>
    </section>
  );
}

export function RulesScoring() {
  return (
    <section className="pbx-sec" aria-labelledby="rules">
      <div className="pbx-grid2">
        <div className="pbx-card">
          <h2 className="pbx-h3">How points work</h2>
          <dl className="pbx-dl">{SCORING.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
        </div>
        <div className="pbx-card">
          <h2 id="rules" className="pbx-h3 scroll-mt-32">The rules</h2>
          <ul className="pbx-rules">{RULES.map((r) => <li key={r}><Icon name="CheckCircle" size={17} weight="fill" />{r}</li>)}</ul>
        </div>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section className="pbx-sec pbx-faq" aria-labelledby="pb-faq-h">
      <div>
        <h2 id="pb-faq-h" className="pbx-h2">Frequently asked questions</h2>
        <p className="pbx-sub">Anything else? Write to <a href="mailto:info@deepalgorithms.in">info@deepalgorithms.in</a>.</p>
      </div>
      <div>
        {FAQ.map(([q, a]) => (
          <details key={q}><summary>{q}<Icon name="CaretDown" size={16} /></summary><p>{a}</p></details>
        ))}
      </div>
    </section>
  );
}
