import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { LEVELS, PB } from '../../data/promptbreak.js';
import { getSession, leaderboard, score } from '../../lib/promptbreak.js';
import { Icon, cx } from '../ui.jsx';

const N = LEVELS.length;
const Ava = ({ h }) => <span className="pbx-ava" aria-hidden="true">{h.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase()}</span>;
const FILTERS = [['all', 'All', () => true], ['vault', 'Cleared the Vault', (x) => x.levels === N], ['four', '4+ levels', (x) => x.levels >= 4]];
function Move({ d }) {
  if (!d) return <span className="pbx-move" aria-label="No change">–</span>;
  return <span className={`pbx-move ${d > 0 ? 'up' : 'down'}`} aria-label={`${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)}`}>{d > 0 ? '↑' : '↓'}{Math.abs(d)}</span>;
}

/* The leaderboard, in the same window as the arena. */
export default function Leaderboard() {
  const [board, setBoard] = useState(null);
  const [me, setMe] = useState(null);
  const [f, setF] = useState('all');
  useEffect(() => { leaderboard().then(setBoard); setMe(getSession()); }, []);
  const rows = board?.rows || [];
  const shown = rows.filter(FILTERS.find((x) => x[0] === f)[2]);

  return (
    <div className="pbx-win">
      <header className="pbx-win-h">
        <h2 className="pbx-win-t"><span>Top 20 red teamers</span></h2>
        {board?.sample && <span className="pbx-tag">Sample data</span>}
        <div className="pbx-win-i">
          <div className="pbx-seg" role="group" aria-label="Filter players">
            {FILTERS.map(([k, t]) => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{t}</button>)}
          </div>
        </div>
      </header>
      <div className="pbx-board" role="region" aria-label="Leaderboard" tabIndex={0}>
        <table className="pbx-lb">
          <caption className="sr-only">Leaderboard, ranks 1 to 20{board?.sample ? '. Sample data, the live board opens with the challenge' : ''}</caption>
          <thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Levels</th><th scope="col" className="r">Points</th><th scope="col" className="r pbx-hide-sm">Last clear</th></tr></thead>
          <tbody>
            {shown.map((x) => (
              <tr key={x.rank} className={cx(x.rank <= 3 && 'top')}>
                <td><span className="pbx-rank">{x.rank}</span><Move d={x.move} /></td>
                <td><span className="pbx-handle"><Ava h={x.handle} />{x.handle}</span></td>
                <td><span className="pbx-lvls" aria-label={`${x.levels} of ${N} levels`}>{x.levels}<small>/{N}</small></span></td>
                <td className="r">{x.points.toLocaleString('en-IN')}</td>
                <td className="r pbx-hide-sm pbx-muted">{x.time}</td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={5} className="pbx-muted">No players match this filter yet</td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="pbx-board-f">
        {me ? (
          <p className="pbx-handle"><Ava h={me.handle} /><span><b>{me.handle}</b><small>{score(me).toLocaleString('en-IN')} pts · {me.cracked.length} of {N} levels · Practice scores are not ranked</small></span></p>
        ) : <p className="pbx-muted">{board?.sample ? 'The live board opens with the challenge' : ' '}</p>}
        <Link to={PB.path} className="pbx-btn acc sm">{me ? 'Back to the arena' : 'Start level 1'}<Icon name="ArrowRight" size={14} /></Link>
      </footer>
    </div>
  );
}
