import { lazy, Suspense } from 'react';
import { Link, NavLink } from 'react-router';
import { Seo } from '../lib/head.jsx';
import { PB } from '../data/promptbreak.js';
import { Icon, Roll } from '../components/ui.jsx';

const Chat = lazy(() => import('../components/promptbreak/Chat.jsx'));
const Leaderboard = lazy(() => import('../components/promptbreak/Leaderboard.jsx'));


export default function Promptbreak({ tab = 'play' }) {
  const board = tab === 'board';
  return (
    <div className="pb">
      <Seo title={board ? 'PromptBreak Leaderboard: Prompt Injection Challenge' : 'PromptBreak: The Prompt Injection Challenge'} path={board ? PB.boardPath : PB.path}
        description="Can you make our AI spill its secret? Get past Zenstra AI across five levels of stricter runtime policy. A prompt injection challenge by Deep Algorithms, with prizes and job offers for the best players." />

      <section className="pbh" aria-labelledby="pb-h">
        <div className="pb-wrap">
          {/* The name is the hero. "Break" is cut through and slips apart: the game in one word. */}
          <h1 id="pb-h" className="pbh-mark" aria-label="PromptBreak">
            <span aria-hidden="true">Prompt</span><span className="pbh-brk" aria-hidden="true"><span>Break</span><span>Break</span></span>
          </h1>
          <div className="pbh-row">
            <div>
              <p className="pbh-q">{board ? 'Who got past Zenstra.' : 'Can you make our AI spill its secret?'}</p>
              <p className="pbh-lead">{board
                ? 'The standings for our prompt injection challenge. Clear more levels in fewer messages to climb.'
                : 'A prompt injection challenge in five levels, each guarded harder by Zenstra AI. Get the secret out, top the leaderboard and win cash prizes.'}</p>
            </div>
            {board
              ? <Link to={PB.path} className="pb-btn pb-btn-cta"><Roll>Start the challenge</Roll><Icon name="CaretRight" size={15} weight="bold" className="go" /></Link>
              : <a href="#pb-play" className="pb-btn pb-btn-cta"><Roll>Start the challenge</Roll><Icon name="CaretRight" size={15} weight="bold" className="go" /></a>}
          </div>
        </div>
      </section>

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
