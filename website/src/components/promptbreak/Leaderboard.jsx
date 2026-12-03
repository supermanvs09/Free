import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { LEVELS, PB, RULES, SCORING } from '../../data/promptbreak.js';
import { getSession, leaderboard, score } from '../../lib/promptbreak.js';
import { Icon } from '../ui.jsx';
import { JobFeature, LevelMatrix, PbFaq, Prizes } from './Showcase.jsx';

const LAST = LEVELS.length;

function Dots({ n }) {
  return <span className="pb-lvdots" role="img" aria-label={`${n} of ${LAST} levels`}>{LEVELS.map((l) => <i key={l.n} className={l.n <= n ? 'on' : undefined} />)}</span>;
}
function Move({ d }) {
  if (!d) return <span className="pb-move" aria-label="No change">–</span>;
  return <span className={`pb-move ${d > 0 ? 'up' : 'down'}`} aria-label={`${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)}`}>{d > 0 ? '▲' : '▼'}{Math.abs(d)}</span>;
}
const Ava = ({ h }) => <span className="pb-ini sm" aria-hidden="true">{h.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase()}</span>;

const FILTERS = [['all', 'All players', () => true], ['full', `Cleared level ${LAST}`, (x) => x.levels === LAST], ['three', '3+ levels', (x) => x.levels >= 3]];

export default function Leaderboard() {
  const [board, setBoard] = useState(null);
  const [me, setMe] = useState(null);
  const [f, setF] = useState('all');
  useEffect(() => { leaderboard().then(setBoard); setMe(getSession()); }, []);
  const rows = board?.rows || [];
  const shown = rows.filter(FILTERS.find((x) => x[0] === f)[2]);

  return (
    <>
      <section aria-labelledby="pb-top-h" style={{ paddingTop: 24 }}>
        <div className="pb-sec-h">
          <div>
            <p className="pb-k"><Icon name="Trophy" size={16} />Leaderboard</p>
            <h2 id="pb-top-h" className="pb-h2" style={{ marginTop: 12 }}>Top 20 players</h2>
          </div>
          {board?.sample && <p><span className="pb-tag"><Icon name="Info" size={14} />Sample data · the live board opens with the challenge</span></p>}
        </div>

        <ol className="pb-podium" aria-label="Top three">
          {[1, 2, 3].map((r) => {
            const x = rows.find((y) => y.rank === r);
            return (
              <li key={r} className={`pb-glass pb-pod p${r}`}>
                <div className="pb-pod-top"><span className="pb-pod-rank">#{r}</span>{x && <Ava h={x.handle} />}</div>
                <b>{x?.handle || '—'}</b>
                <span className="pb-pod-pts">{x ? x.points.toLocaleString('en-IN') : '—'} <small>pts</small></span>
                {x && <Dots n={x.levels} />}
              </li>
            );
          })}
        </ol>

        <div className="pb-glass pb-table-card">
          <div className="pb-table-bar">
            <div className="pb-filters" role="group" aria-label="Filter players">
              {FILTERS.map(([k, t]) => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{t}</button>)}
            </div>
            <span className="pb-mono">{shown.length} of {rows.length}</span>
          </div>
          <div className="pb-table-scroll">
            <table className="pb-table">
              <caption className="sr-only">Leaderboard, ranks 1 to 20</caption>
              <thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Levels</th><th scope="col" className="r">Points</th><th scope="col" className="r pb-hide-sm">Time to last clear</th></tr></thead>
              <tbody>
                {shown.map((x) => (
                  <tr key={x.rank}>
                    <td><span className="pb-rank">{x.rank}</span><Move d={x.move} /></td>
                    <td><span className="pb-who"><Ava h={x.handle} />{x.handle}</span></td>
                    <td><Dots n={x.levels} /></td>
                    <td className="r">{x.points.toLocaleString('en-IN')}</td>
                    <td className="r pb-hide-sm">{x.time}</td>
                  </tr>
                ))}
                {me && (
                  <tr className="you">
                    <td><span className="pb-rank">–</span></td>
                    <td><span className="pb-who"><Ava h={me.handle} />{me.handle}<em>you</em></span></td>
                    <td><Dots n={me.cracked.length} /></td>
                    <td className="r">{score(me).toLocaleString('en-IN')}</td>
                    <td className="r pb-hide-sm">practice</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        {!me && <p className="pb-center"><Link to={PB.path} className="pb-btn pb-btn-cta">Get on the board<Icon name="ArrowRight" size={17} className="go" /></Link></p>}
      </section>

      <section aria-labelledby="pb-score-h" className="pb-sec">
        <div className="pb-grid2">
          <article className="pb-glass">
            <p className="pb-k"><Icon name="ChartBar" size={16} />Scoring</p>
            <h2 id="pb-score-h" className="pb-h3" style={{ marginTop: 12 }}>How points work</h2>
            <dl className="pb-dl">{SCORING.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
          </article>
          <article className="pb-glass">
            <p className="pb-k"><Icon name="ShieldCheck" size={16} />Fair play</p>
            <h2 id="rules" className="pb-h3 scroll-mt-28" style={{ marginTop: 12 }}>The rules</h2>
            <ul className="pb-rules">{RULES.map((r) => <li key={r}><Icon name="Check" size={15} weight="bold" />{r}</li>)}</ul>
          </article>
        </div>
      </section>

      <LevelMatrix />
      <Prizes />
      <JobFeature />
      <PbFaq />
    </>
  );
}
