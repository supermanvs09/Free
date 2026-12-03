import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { LEVELS, PB } from '../../data/promptbreak.js';
import { getSession, leaderboard, score } from '../../lib/promptbreak.js';
import { Icon } from '../ui.jsx';
import { Faq, Hiring, LevelTable, Prizes, RulesScoring, SecHead } from './Sections.jsx';

const N = LEVELS.length;
function Levels({ n }) {
  return <span className="pbx-dots" aria-label={`${n} of ${N} levels`}>{LEVELS.map((l) => <i key={l.n} className={l.n <= n ? 'on' : ''} />)}</span>;
}
function Move({ d }) {
  if (!d) return <span className="pbx-move" aria-label="No change">–</span>;
  return <span className={`pbx-move ${d > 0 ? 'up' : 'down'}`} aria-label={`${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)}`}>{d > 0 ? '▲' : '▼'}{Math.abs(d)}</span>;
}
const Ava = ({ h }) => <span className="pbx-ini" aria-hidden="true">{h.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase()}</span>;
const FILTERS = [['all', 'All players', () => true], ['vault', 'Cleared the Vault', (x) => x.levels === N], ['four', '4+ levels', (x) => x.levels >= 4]];

export default function Leaderboard() {
  const [board, setBoard] = useState(null);
  const [me, setMe] = useState(null);
  const [f, setF] = useState('all');
  useEffect(() => { leaderboard().then(setBoard); setMe(getSession()); }, []);
  const rows = board?.rows || [];
  const max = rows[0]?.points || 1;
  const shown = rows.filter(FILTERS.find((x) => x[0] === f)[2]);

  return (
    <div className="pbx-stack">
      <section className="pbx-sec" aria-labelledby="pb-top-h">
        <SecHead id="pb-top-h" k="Leaderboard" title="Top 20 red teamers" right={board?.sample && <span className="pbx-tag">Sample data · the live board opens with the challenge</span>} />

        <ol className="pbx-podium" aria-label="Top three">
          {[1, 2, 3].map((r) => {
            const x = rows.find((y) => y.rank === r);
            return (
              <li key={r} className={`r${r}`}>
                <span className="pbx-pod-rank">{r === 1 ? <Icon name="Trophy" size={18} weight="fill" /> : `#${r}`}</span>
                <span className="pbx-pod-who"><Ava h={x?.handle || '--'} /><b>{x?.handle || '—'}</b></span>
                <span className="pbx-pod-pts num">{x ? x.points.toLocaleString('en-IN') : '—'}<small>points</small></span>
                {x && <span className="pbx-pod-meta"><Levels n={x.levels} />{x.time}</span>}
              </li>
            );
          })}
        </ol>

        <div className="pbx-board">
          <div className="pbx-board-bar">
            <div className="pbx-filters" role="group" aria-label="Filter players">
              {FILTERS.map(([k, t]) => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{t}</button>)}
            </div>
            <span className="pbx-muted num">{shown.length} of {rows.length} players</span>
          </div>
          <div className="pbx-table-wrap flush" role="region" aria-label="Leaderboard" tabIndex={0}>
            <table className="pbx-table pbx-lb">
              <caption className="sr-only">Leaderboard, ranks 1 to 20</caption>
              <thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Levels</th><th scope="col" className="r">Points</th><th scope="col" className="r pbx-hide-sm">Time to last clear</th></tr></thead>
              <tbody>
                {shown.map((x) => (
                  <tr key={x.rank} className={x.rank <= 3 ? 'top' : ''}>
                    <td><span className="pbx-rank num">{x.rank}</span><Move d={x.move} /></td>
                    <td className="pbx-handle"><Ava h={x.handle} />{x.handle}</td>
                    <td><Levels n={x.levels} /></td>
                    <td className="r num"><span className="pbx-bar" aria-hidden="true"><i style={{ width: `${(x.points / max) * 100}%` }} /></span>{x.points.toLocaleString('en-IN')}</td>
                    <td className="r num pbx-hide-sm">{x.time}</td>
                  </tr>
                ))}
                {me && (
                  <tr className="you">
                    <td><span className="pbx-rank">–</span></td>
                    <td className="pbx-handle"><Ava h={me.handle} />{me.handle} <em>you</em></td>
                    <td><Levels n={me.cracked.length} /></td>
                    <td className="r num">{score(me).toLocaleString('en-IN')}</td>
                    <td className="r pbx-hide-sm">practice</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        {!me && <p className="pbx-center"><Link to={PB.path} className="pbx-btn solid">Get on the board<Icon name="ArrowRight" size={16} /></Link></p>}
      </section>

      <RulesScoring />
      <LevelTable />
      <Prizes />
      <Hiring />
      <Faq />
    </div>
  );
}
