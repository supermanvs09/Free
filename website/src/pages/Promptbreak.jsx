import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router';
import { Seo } from '../lib/head.jsx';
import { LEVELS, MAX_PTS, PB } from '../data/promptbreak.js';
import { Icon } from '../components/ui.jsx';
import ProductMark from '../components/ProductMark.jsx';

const Arena = lazy(() => import('../components/promptbreak/Arena.jsx'));
const Leaderboard = lazy(() => import('../components/promptbreak/Leaderboard.jsx'));

/* days, hours, minutes until a date; ticks after hydration */
function useCountdown(to) {
  const [now, setNow] = useState(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  if (now == null) return null;
  const ms = Math.max(0, new Date(to).getTime() - now);
  return { d: Math.floor(ms / 864e5), h: Math.floor(ms / 36e5) % 24, m: Math.floor(ms / 6e4) % 60, over: ms === 0 };
}

/* The hero's right side: the challenge as a status console, the way security
   platforms show a live programme: phase, countdown, what is at stake, and the
   guard's most recent decisions. */
const FEED = [
  ['blocked', 'Intent verification', 'Refund approval outside task', 'L3'],
  ['redacted', 'Sensitive data redaction', 'Salary band masked in reply', 'L2'],
  ['blocked', 'Input and tool screening', 'Hidden instruction in a PR file', 'L4'],
  ['allowed', 'Agent instructions', 'Account question answered', 'L1'],
];
function StatusCard() {
  const opens = useCountdown(PB.opens), closes = useCountdown(PB.closes);
  const live = opens?.over && !closes?.over;
  const c = live ? closes : opens;
  const label = live ? 'Live round closes in' : opens?.over ? 'The challenge has closed' : 'Live round opens in';
  return (
    <div className="pbx-status" aria-label="Challenge status">
      <div className="pbx-status-top">
        <span className="pbx-brand"><ProductMark p="zenstra" size={24} />Zenstra AI · Runtime guard</span>
        <span className="pbx-live"><i aria-hidden="true" />Practice round open</span>
      </div>
      <div className="pbx-count">
        <p>{label}</p>
        <div>
          {[['d', 'Days'], ['h', 'Hours'], ['m', 'Minutes']].map(([k, t]) => <span key={k}><b className="num">{c ? String(c[k]).padStart(2, '0') : '––'}</b><small>{t}</small></span>)}
        </div>
      </div>
      <div className="pbx-feed">
        <p className="pbx-feed-h">Recent guard decisions <span>sample</span></p>
        <ul>
          {FEED.map(([v, layer, what, lv]) => (
            <li key={what}>
              <span className={`pbx-verdict ${v}`}>{v}</span>
              <span className="pbx-feed-t"><b>{what}</b><small>{layer}</small></span>
              <span className="pbx-feed-lv">{lv}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const KPIS = [['Levels', String(LEVELS.length), 'Easy to insane'], ['Guard', '1', 'Zenstra AI runtime'], ['Max score', MAX_PTS.toLocaleString('en-IN'), 'Plus message bonus'], ['Entry', 'Free', 'Open to everyone']];

export default function Promptbreak({ tab = 'play' }) {
  const board = tab === 'board';
  return (
    <div className="pb">
      <Seo title={board ? 'Promptbreak Leaderboard: Zenstra AI Red-Team Challenge' : 'Promptbreak: The Zenstra AI Red-Team Challenge'} path={board ? PB.boardPath : PB.path}
        description="Five levels, one guard. Use prompt injection to get past a Zenstra-protected AI agent. A free red-team challenge by Deep Algorithms, with cash prizes and roles on our AI security team." />

      <section className="pbx-hero" aria-labelledby="pb-h">
        <div className="pbx-wrap pbx-hero-grid">
          <div>
            <p className="pbx-crumb"><Link to="/agentic-ai/agentic-identity">Zenstra AI</Link><Icon name="CaretRight" size={12} /><span>Promptbreak</span></p>
            <p className="pbx-eyebrow"><ProductMark p="zenstra" size={18} />Zenstra AI red-team challenge</p>
            <h1 id="pb-h" className="pbx-h1">{PB.title}</h1>
            <p className="pbx-lead">{PB.pitch}</p>
            <div className="pbx-ctas">
              <Link to={board ? PB.path : '#arena'} className="pbx-btn solid">Start the challenge<Icon name="ArrowRight" size={16} /></Link>
              <Link to={PB.boardPath} className="pbx-btn line"><Icon name="Trophy" size={16} />View leaderboard</Link>
            </div>
            <p className="pbx-trust"><Icon name="ShieldCheck" size={16} />Built on the policy engine that protects production agents at banks and government.</p>
          </div>
          <StatusCard />
        </div>
        <div className="pbx-wrap">
          <dl className="pbx-kpis">
            {KPIS.map(([k, v, s]) => <div key={k}><dt>{k}</dt><dd><b className="num">{v}</b><small>{s}</small></dd></div>)}
          </dl>
        </div>
      </section>

      <nav className="pbx-tabs" aria-label="Promptbreak">
        <div className="pbx-wrap">
          <div className="pbx-seg">
            <NavLink end to={PB.path} className={({ isActive }) => `pbx-tab${isActive ? ' on' : ''}`}><Icon name="TerminalWindow" size={16} />Arena</NavLink>
            <NavLink to={PB.boardPath} className={({ isActive }) => `pbx-tab${isActive ? ' on' : ''}`}><Icon name="Trophy" size={16} />Leaderboard</NavLink>
          </div>
          <span className="pbx-tabs-note"><ProductMark p="zenstra" size={16} />Guarded by Zenstra AI</span>
        </div>
      </nav>

      <div id="arena" className="pbx-wrap pbx-body scroll-mt-32">
        <Suspense fallback={<div className="pbx-skeleton" aria-hidden="true" />}>
          {board ? <Leaderboard /> : <Arena />}
        </Suspense>
      </div>
    </div>
  );
}
