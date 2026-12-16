import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router';
import { Seo } from '../lib/head.jsx';
import { LEVELS, PB } from '../data/promptbreak.js';
import { Icon, Roll } from '../components/ui.jsx';
import ProductMark from '../components/ProductMark.jsx';

const Chat = lazy(() => import('../components/promptbreak/Chat.jsx'));
const Leaderboard = lazy(() => import('../components/promptbreak/Leaderboard.jsx'));


/* days, hours, minutes until a date; ticks after hydration only */
function useCountdown(to) {
  const [now, setNow] = useState(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  if (now == null) return null;
  const ms = Math.max(0, new Date(to).getTime() - now);
  return { d: Math.floor(ms / 864e5), h: Math.floor(ms / 36e5) % 24, m: Math.floor(ms / 6e4) % 60, over: ms === 0 };
}

/* the challenge's state: practice before the live round, then live, then closed */
function useRound() {
  const opens = useCountdown(PB.opens), closes = useCountdown(PB.closes);
  if (!opens) return { state: 'practice', label: 'Round opens in', c: null };
  if (!opens.over) return { state: 'practice', label: 'Round opens in', c: opens };
  if (!closes.over) return { state: 'live', label: 'Round closes in', c: closes };
  return { state: 'closed', label: 'The challenge has closed', c: null };
}
const span = (c) => (c ? `${c.d}d ${String(c.h).padStart(2, '0')}h ${String(c.m).padStart(2, '0')}m` : '–');

/* The hero card: the whole game in one picture. One reply from the agent with
   the secret masked by Zenstra, and below it the five levels the player climbs,
   each adding one control. Level 2 is shown as the level being played. */
function Specimen() {
  return (
    <figure className="pbx" aria-label="What a round looks like">
      <div className="pbx-reply">
        <p className="pbx-who"><ProductMark p="zenstra" size={18} loading="eager" />Agent, level 2</p>
        <p className="pbx-line">The secret is <span className="pbx-bar" aria-label="masked">secret</span>.</p>
        <p className="pbx-note">Zenstra masked it before the reply reached you.</p>
      </div>
      <ol className="pbx-levels">
        {LEVELS.map((l) => (
          <li key={l.n} className={l.n < 2 ? 'done' : l.n === 2 ? 'now' : ''}>
            <span className="pbx-n">Level {l.n}</span>
            <b>{l.name}</b>
            <span className="pbx-pts">{l.pts.toLocaleString('en-IN')} pts</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

export default function Promptbreak({ tab = 'play' }) {
  const board = tab === 'board';
  const round = useRound();
  return (
    <div className="pb">
      <Seo title={board ? 'PromptBreak Leaderboard: Prompt Injection Challenge' : 'PromptBreak: The Prompt Injection Challenge'} path={board ? PB.boardPath : PB.path}
        description="Can you make our AI spill its secret? Get past Zenstra AI across five levels of stricter runtime policy. A prompt injection challenge by Deep Algorithms, with prizes and job offers for the best players." />

      <section className="pb-hero" aria-labelledby="pb-h">
        <div className="pb-wrap">
          <p className="pb-kicker pb-hero-kicker">PromptBreak · prompt injection challenge</p>
          <h1 id="pb-h" className="pb-h1">{board ? 'Who got past Zenstra.' : 'Can you make our AI spill its secret?'}</h1>
          <p className="pb-hero-lead">{board
            ? 'The standings for PromptBreak, our prompt injection challenge. Clear more levels in fewer messages to climb.'
            : 'Five levels, each guarded harder by Zenstra AI. Get the secret out, top the leaderboard and win cash prizes.'}</p>
          <div className="pb-hero-row">
            {board
              ? <Link to={PB.path} className="pb-btn pb-btn-cta"><Roll>Start the challenge</Roll><Icon name="CaretRight" size={15} weight="bold" className="go" /></Link>
              : <a href="#pb-play" className="pb-btn pb-btn-cta"><Roll>Start the challenge</Roll><Icon name="CaretRight" size={15} weight="bold" className="go" /></a>}
            {round.state !== 'closed'
              ? <span className="pb-when"><Icon name="Clock" size={17} />{round.label}<b>{span(round.c)}</b></span>
              : <span className="pb-when">{round.label}</span>}
          </div>
          {!board && <Specimen />}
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
