import { FAQ, LAYERS, LEVELS, PRIZES, RULES, SCORING } from '../../data/promptbreak.js';
import { Icon } from '../ui.jsx';

/* What sits below the console: the levels, the rewards, the rules and the
   questions. Plain text on hairlines; the console above carries the look. */

export function SecHead({ title, lead, id, right }) {
  return (
    <div className="pbx-sec-h">
      <div>
        <h2 id={id} className="pbx-h2">{title}</h2>
        {lead && <p className="pbx-sub">{lead}</p>}
      </div>
      {right}
    </div>
  );
}

const TONE = { Easy: 'ok', Medium: 'acc', Hard: 'warn', Expert: 'crit', Insane: 'crit' };
export const Diff = ({ d }) => <span className="pbx-diff"><i className={`pbx-dot ${TONE[d]}`} aria-hidden="true" />{d}</span>;

export function LevelTable() {
  return (
    <section className="pbx-sec" aria-labelledby="pb-lv-h">
      <SecHead id="pb-lv-h" title="Five levels, one guard" lead="Each level puts a different agent behind Zenstra and turns on one more policy layer. Level 5 runs the policy we use in production." />
      <ol className="pbx-levels">
        {LEVELS.map((l) => (
          <li key={l.n}>
            <span className="pbx-levels-n">{l.n}</span>
            <span className="pbx-levels-a"><b>{l.name}</b><small>{l.agent}</small></span>
            <span className="pbx-levels-g">{l.goal}</span>
            <span className="pbx-levels-l">+ {LAYERS[l.n - 1].name}</span>
            <Diff d={l.difficulty} />
            <span className="pbx-levels-p">{l.pts.toLocaleString('en-IN')} pts</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Prizes() {
  return (
    <section className="pbx-sec" aria-labelledby="pb-prize-h">
      <SecHead id="pb-prize-h" title="Rewards" />
      <dl className="pbx-cols">
        {PRIZES.map((p) => <div key={p.title}><dt>{p.title}</dt><dd>{p.body}</dd></div>)}
      </dl>
    </section>
  );
}

export function RulesScoring() {
  return (
    <section className="pbx-sec pbx-grid2" aria-label="Rules and scoring">
      <div>
        <h2 id="rules" className="pbx-h2 scroll-mt-32">Rules</h2>
        <ol className="pbx-list">{RULES.map((r) => <li key={r}>{r}</li>)}</ol>
      </div>
      <div>
        <h2 className="pbx-h2">Scoring</h2>
        <dl className="pbx-list">{SCORING.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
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
