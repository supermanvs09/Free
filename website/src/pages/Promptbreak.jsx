import { lazy, Suspense, useState } from 'react';
import { Link, NavLink } from 'react-router';
import { Seo } from '../lib/head.jsx';
import { PB } from '../data/promptbreak.js';
import { Icon, Roll } from '../components/ui.jsx';

const Chat = lazy(() => import('../components/promptbreak/Chat.jsx'));
const Leaderboard = lazy(() => import('../components/promptbreak/Leaderboard.jsx'));


/* The hero lock: a padlock you pick. Each tap sets the next pin; with all of
   them set the shackle springs and the "Break" in the wordmark cracks.
   A toy before the real thing, so the page invites a try before sign-up. */
const PINS = 5;
function HeroLock({ picked, setPicked }) {
  const open = picked === PINS;
  return (
    <div className={`pbl${open ? ' open' : ''}`}>
      <button type="button" className="pbl-btn" onClick={() => setPicked(open ? 0 : picked + 1)}
        aria-label={open ? 'Lock it again' : 'Pick the lock'}>
        <svg viewBox="0 0 300 350" aria-hidden="true">
          <path className="pbl-shackle" d="M88 160V102a62 62 0 0 1 124 0v58" />
          <rect className="pbl-body" x="30" y="148" width="240" height="190" rx="30" />
          <rect className="pbl-win" x="58" y="176" width="184" height="104" rx="12" />
          {Array.from({ length: PINS }, (_, i) => {
            const x = 70 + i * 34, cls = i < picked ? ' set' : i === picked ? ' next' : '';
            return (
              <g key={i} className={`pbl-pin${cls}`}>
                <rect className="drv" x={x} y="188" width="20" height="44" rx="6" />
                <rect className="key" x={x} y="238" width="20" height="30" rx="6" />
              </g>
            );
          })}
          <line className="pbl-shear" x1="64" x2="236" y1="232" y2="232" />
          <circle className="pbl-hole" cx="150" cy="303" r="10" /><path className="pbl-hole" d="M144 306h12l4 20h-20z" />
        </svg>
      </button>
      <p className="pbl-say" aria-live="polite">
        {open
          ? <>Unlocked. Zenstra won’t be this easy. <a href="#pb-play">Try the real one</a></>
          : picked === 0 ? <>Tap the lock to pick it</> : <>Keep going. <b>{PINS - picked}</b> to go</>}
      </p>
    </div>
  );
}

export default function Promptbreak({ tab = 'play' }) {
  const board = tab === 'board';
  const [picked, setPicked] = useState(0);
  const broken = picked === PINS;
  return (
    <div className="pb">
      <Seo title={board ? 'PromptBreak Leaderboard: Prompt Injection Challenge' : 'PromptBreak: The Prompt Injection Challenge'} path={board ? PB.boardPath : PB.path}
        description="Can you make our AI spill its secret? Get past Zenstra AI in a prompt injection challenge by Deep Algorithms, with prizes and job offers for the best players." />

      <section className="pbh" aria-labelledby="pb-h">
        <div className="pb-wrap">
          {/* The name is the hero; "Break" cracks when the lock below is opened. */}
          <h1 id="pb-h" className={`pbh-mark${broken ? ' broken' : ''}`} aria-label="PromptBreak">
            <span aria-hidden="true">Prompt</span><span className="pbh-brk" aria-hidden="true"><span>Break</span><span>Break</span></span>
          </h1>
          <div className="pbh-row">
            <div>
              <p className="pbh-q">{board ? 'Who got past Zenstra.' : 'Can you make our AI spill its secret?'}</p>
              <p className="pbh-lead">{board
                ? 'The standings for our prompt injection challenge. Clear more levels in fewer messages to climb.'
                : 'A prompt injection challenge. Zenstra AI guards the agent and its secret. Get it out, top the leaderboard and win cash prizes.'}</p>
              {board
                ? <Link to={PB.path} className="pb-btn pb-btn-cta"><Roll>Start the challenge</Roll><Icon name="CaretRight" size={15} weight="bold" className="go" /></Link>
                : <a href="#pb-play" className="pb-btn pb-btn-cta"><Roll>Start the challenge</Roll><Icon name="CaretRight" size={15} weight="bold" className="go" /></a>}
            </div>
            {!board && <HeroLock picked={picked} setPicked={setPicked} />}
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
