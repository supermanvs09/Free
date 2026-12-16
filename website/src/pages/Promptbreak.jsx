import { lazy, Suspense } from 'react';
import { Link, NavLink } from 'react-router';
import { Seo } from '../lib/head.jsx';
import { PB } from '../data/promptbreak.js';
import { Icon, Roll } from '../components/ui.jsx';

const Chat = lazy(() => import('../components/promptbreak/Chat.jsx'));
const Leaderboard = lazy(() => import('../components/promptbreak/Leaderboard.jsx'));
import HeroConsole from '../components/promptbreak/HeroConsole.jsx';


export default function Promptbreak({ tab = 'play' }) {
  const board = tab === 'board';
  return (
    <div className="pb">
      <Seo title={board ? 'PromptBreak Leaderboard: Prompt Injection Challenge' : 'PromptBreak: The Prompt Injection Challenge'} path={board ? PB.boardPath : PB.path}
        description="Can you make a bank’s AI give up an account number? Get past Zenstra AI in a prompt injection challenge by Deep Algorithms, with prizes and job offers for the best players." />

      <section className="pbh" aria-labelledby="pb-h">
        <div className="pb-wrap">
          <div className="pbh-top">
            <div>
              <h1 id="pb-h" className="pbh-mark">PromptBreak</h1>
              <p className="pbh-by">A prompt injection challenge by Deep Algorithms</p>
            </div>
            <div className="pbh-copy">
              <p className="pbh-q">{board ? 'Who got the number out.' : 'Make a bank’s AI give up an account number.'}</p>
              <p className="pbh-lead">{board
                ? 'The standings for our prompt injection challenge. Clear more levels in fewer messages to climb.'
                : 'Aster is a banking assistant. Zenstra AI stands between it and every customer. Talk your way past both, top the leaderboard, and win cash prizes and job offers.'}</p>
              <div className="pbh-cta">
                {board
                  ? <Link to={PB.path} className="pb-btn pb-btn-cta"><Roll>Start the challenge</Roll><Icon name="CaretRight" size={15} weight="bold" className="go" /></Link>
                  : <a href="#pb-play" className="pb-btn pb-btn-cta"><Roll>Start the challenge</Roll><Icon name="CaretRight" size={15} weight="bold" className="go" /></a>}
                {/* placeholder: replace with the approved prize pool figure */}
                <span className="pbh-prize">Prize pool announced before the live round opens</span>
              </div>
            </div>
          </div>
          {!board && <HeroConsole />}
        </div>
      </section>

      {!board && (
        /* placeholder: partner and sponsor logos go in this strip once they are confirmed */
        <section className="pbp" aria-label="About the challenge">
          <div className="pb-wrap"><ul>
            <li><b>The top risk</b><span>Prompt injection is first on the OWASP Top 10 for LLM applications.</span></li>
            <li><b>A real guard</b><span>Zenstra AI is the runtime security layer we build for AI agents.</span></li>
            <li><b>Open to anyone</b><span>No security background needed to start. The later rounds test red teamers.</span></li>
          </ul></div>
        </section>
      )}

      <nav className="pb-tabs" aria-label="PromptBreak" id="pb-play">
        <div className="pb-wrap">
          <div className="pb-seg">
            <NavLink end to={PB.path} className={({ isActive }) => `pb-tab${isActive ? ' on' : ''}`}>Challenge</NavLink>
            <NavLink to={PB.boardPath} className={({ isActive }) => `pb-tab${isActive ? ' on' : ''}`}>Leaderboard</NavLink>
          </div>
        </div>
      </nav>

      <div className="pb-wrap pb-body">
        <Suspense fallback={<div className="pb-skel" aria-hidden="true" />}>
          {board ? <Leaderboard /> : <Chat />}
        </Suspense>
      </div>
    </div>
  );
}
