import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Seo } from '../lib/head.jsx';
import { PB } from '../data/promptbreak.js';
import { Faq, LevelTable, Prizes, RulesScoring } from '../components/promptbreak/Sections.jsx';

const Arena = lazy(() => import('../components/promptbreak/Arena.jsx'));
const Leaderboard = lazy(() => import('../components/promptbreak/Leaderboard.jsx'));

/* the live round's date, as words, after hydration */
function useRound() {
  const [now, setNow] = useState(null);
  useEffect(() => { setNow(Date.now()); }, []);
  if (now == null) return '';
  const fmt = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
  if (now < new Date(PB.opens).getTime()) return `The live round opens on ${fmt(PB.opens)}`;
  if (now < new Date(PB.closes).getTime()) return `The live round closes on ${fmt(PB.closes)}`;
  return 'The challenge has closed';
}

/* The page is the console. The headline sits above it on a quiet stage, the
   window is the thing you use, and the details follow below. */
export default function Promptbreak({ tab = 'play' }) {
  const board = tab === 'board';
  const round = useRound();
  return (
    <div className="pb">
      <Seo title={board ? 'Promptbreak Leaderboard: Zenstra AI Red-Team Challenge' : 'Promptbreak: The Zenstra AI Red-Team Challenge'} path={board ? PB.boardPath : PB.path}
        description="Red-team five AI agents behind one Zenstra guard. A free prompt injection challenge by Deep Algorithms, with cash prizes for the top three." />

      <section className="pbx-stage" aria-labelledby="pb-h">
        <div className="pbx-stage-copy">
          <p className="pbx-crumb"><Link to="/agentic-ai/agentic-identity">Zenstra AI</Link><span aria-hidden="true">/</span><span>Promptbreak</span></p>
          <h1 id="pb-h" className="pbx-h1">{PB.title}</h1>
          <p className="pbx-lead">{PB.pitch}</p>
        </div>
        <div id="arena" className="pbx-stage-win scroll-mt-32">
          <Suspense fallback={<div className="pbx-win pbx-skeleton" aria-hidden="true" />}>
            {board ? <Leaderboard /> : <Arena />}
          </Suspense>
        </div>
        <p className="pbx-stage-foot">
          <span>{round}</span>
          {board ? <Link to={PB.path}>Back to the arena</Link> : <Link to={PB.boardPath}>See the leaderboard</Link>}
          <a href="#rules">Rules and scoring</a>
        </p>
      </section>

      <div className="pbx-wrap pbx-more">
        <LevelTable />
        <Prizes />
        <RulesScoring />
        <Faq />
      </div>
    </div>
  );
}
