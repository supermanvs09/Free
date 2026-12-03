import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { LEVELS, PB, RULES, SCORING } from '../../data/promptbreak.js';
import { MODE, getSession, leaderboard, score } from '../../lib/promptbreak.js';
import { Icon } from '../ui.jsx';
import { Head, JobFeature, LevelMatrix, PbFaq, Prizes } from './Showcase.jsx';

const LAST = LEVELS.length;

function Dots({ n }) {
  return <span className="pb-lvdots" role="img" aria-label={`${n} of ${LAST} levels`}>{LEVELS.map((l) => <i key={l.n} className={l.n <= n ? 'on' : undefined} />)}</span>;
}
function Move({ d }) {
  if (!d) return <span className="pb-move" aria-label="No change">–</span>;
  return <span className={`pb-move ${d > 0 ? 'up' : 'down'}`} aria-label={`${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)}`}>{d > 0 ? '▲' : '▼'}{Math.abs(d)}</span>;
}
const Ava = ({ h, ink }) => <span className={`pb-ini sm${ink ? ' ink' : ''}`} aria-hidden="true">{h.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase()}</span>;

const FILTERS = [['all', 'All players', () => true], ['full', `Cleared level ${LAST}`, (x) => x.levels === LAST], ['three', '3+ levels', (x) => x.levels >= 3]];

/* what a signed-in player without a rank is told */
const climb = (me) => (me.cracked.length === 0
  ? 'Not ranked yet · clear level 1 to climb the leaderboard'
  : MODE === 'practice' ? 'Not ranked yet · climb the leaderboard when the live round opens' : 'Not ranked yet · keep clearing levels to climb');

export default function Leaderboard() {
  const [board, setBoard] = useState(null);
  const [me, setMe] = useState(null);
  const [f, setF] = useState('all');
  useEffect(() => { leaderboard().then(setBoard); setMe(getSession()); }, []);
  const rows = board?.rows || [];
  const shown = rows.filter(FILTERS.find((x) => x[0] === f)[2]);

  return (
    <>
      <section aria-labelledby="pb-top-h" style={{ paddingTop: 40 }}>
        <Head id="pb-top-h" chip={board?.sample ? 'Sample data' : 'Leaderboard'} title="The standings" lead={board?.sample ? 'Preview rows with invented names. The live board opens with the challenge.' : 'Points for every level cleared, plus a bonus for fewer messages.'} />

        <ol className="pb-podium" aria-label="Top three">
          {[1, 2, 3].map((r) => {
            const x = rows.find((y) => y.rank === r);
            return (
              <li key={r} className={`pb-frame pb-pod p${r}`}>
                <div className="pb-pod-top"><span className="pb-pod-rank">{r}</span>{r === 1 && <span className="pb-chip ink">Leader</span>}</div>
                <span className="pb-pod-who">{x && <Ava h={x.handle} ink={r === 1} />}{x?.handle || '—'}</span>
                <span className="pb-pod-pts"><span>{x ? x.points.toLocaleString('en-IN') : '—'} <small>pts</small></span>{x && <Dots n={x.levels} />}</span>
              </li>
            );
          })}
        </ol>

        <div className="pb-frame pb-table-card">
          <div className="pb-table-in">
            <div className="pb-table-bar">
              <div className="pb-filters" role="group" aria-label="Filter players">
                {FILTERS.map(([k, t]) => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{t}</button>)}
              </div>
              <span className="pb-mono">{shown.length} of {rows.length}</span>
            </div>
            <div className="pb-table-scroll">
              <table className="pb-table">
                <caption className="sr-only">Leaderboard</caption>
                <thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Levels</th><th scope="col" className="r">Points</th><th scope="col" className="r pb-hide-sm">Time to last clear</th></tr></thead>
                <tbody>
                  {me && (
                    <tr className="you">
                      <td><span className="pb-rank" aria-label="Not ranked">–</span></td>
                      <td>
                        <span className="pb-who"><Ava h={me.handle} ink /><span>{me.handle} <span className="pb-chip" style={{ marginLeft: 4 }}>You</span><span className="pb-you-note">{climb(me)}</span></span></span>
                      </td>
                      <td><Dots n={me.cracked.length} /></td>
                      <td className="r">{score(me).toLocaleString('en-IN')}</td>
                      <td className="r pb-hide-sm"><Link to={PB.path} className="pb-link" style={{ color: 'var(--ink)' }}>Keep playing<Icon name="CaretRight" size={13} weight="bold" /></Link></td>
                    </tr>
                  )}
                  {shown.map((x) => (
                    <tr key={x.rank}>
                      <td><span className="pb-rank">{x.rank}</span><Move d={x.move} /></td>
                      <td><span className="pb-who"><Ava h={x.handle} />{x.handle}</span></td>
                      <td><Dots n={x.levels} /></td>
                      <td className="r">{x.points.toLocaleString('en-IN')}</td>
                      <td className="r pb-hide-sm">{x.time}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        {!me && <p className="pb-center"><Link to={PB.path} className="pb-btn pb-btn-cta">Climb the leaderboard<Icon name="CaretRight" size={15} weight="bold" className="go" /></Link></p>}
      </section>

      <section aria-labelledby="pb-score-h" className="pb-sec">
        <div className="pb-grid2">
          <article className="pb-frame">
            <div className="pb-chips"><span className="pb-chip">Scoring</span></div>
            <h2 id="pb-score-h">How points work</h2>
            <dl className="pb-dl">{SCORING.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
          </article>
          <article className="pb-frame">
            <div className="pb-chips"><span className="pb-chip">Fair play</span></div>
            <h2 id="rules" className="scroll-mt-28">The rules</h2>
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
