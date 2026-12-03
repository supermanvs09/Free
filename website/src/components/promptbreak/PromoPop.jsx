import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { LEVELS, PB } from '../../data/promptbreak.js';
import { Icon } from '../ui.jsx';
import ProductMark from '../ProductMark.jsx';

/* The challenge, announced in the corner of every page except its own, as an
   enterprise notification card.
   - It arrives a few seconds after the page (never during the intro).
   - Closing it leaves a small tab in the corner; the tab can be closed too.
   - Both choices last for this browser tab only (sessionStorage).
   Automated browsers (our tests) get it only when the address has ?promo. */
const KEY = 'pb-pop-v2'; // 'mini' | 'off'

const read = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
const save = (v) => { try { sessionStorage.setItem(KEY, v); } catch { /* private mode */ } };

export default function PromoPop() {
  const { pathname, search } = useLocation();
  const [mode, setMode] = useState(null); // 'full' | 'mini' | null
  const here = pathname.startsWith(PB.path);

  useEffect(() => {
    if (here) { setMode(null); return undefined; }
    const forced = new URLSearchParams(search).has('promo');
    if (navigator.webdriver && !forced) return undefined;
    const saved = read();
    if (saved === 'off') return undefined;
    const t = setInterval(() => {
      if (document.documentElement.classList.contains('intro-on')) return; // wait for the intro to finish
      clearInterval(t); setMode(saved === 'mini' ? 'mini' : 'full');
    }, forced ? 200 : 3500);
    return () => clearInterval(t);
  }, [here, search]);

  if (!mode || here) return null;

  if (mode === 'mini') {
    return (
      <aside className="pbx-pop pbx-mini" aria-label="Promptbreak challenge">
        <Link to={PB.path} className="pbx-mini-go"><ProductMark p="zenstra" size={18} />Promptbreak<span>Red-team challenge</span></Link>
        <button type="button" className="pbx-mini-x" onClick={() => { save('off'); setMode(null); }} aria-label="Hide the Promptbreak tab"><Icon name="X" size={12} /></button>
      </aside>
    );
  }
  return (
    <aside className="pbx-pop" aria-label="Promptbreak challenge">
      <div className="pbx-pop-h">
        <ProductMark p="zenstra" size={32} />
        <span><small>Zenstra AI · Red-team challenge</small><b>Promptbreak is open</b></span>
      </div>
      <p className="pbx-pop-t">{LEVELS.length} levels, one guard. Get a Zenstra-protected agent to break its policy and win cash prizes and interviews.</p>
      <div className="pbx-pop-a">
        <Link to={PB.path} className="pbx-btn solid sm">Join the challenge<Icon name="ArrowRight" size={14} /></Link>
        <Link to={PB.boardPath} className="pbx-btn ghost sm">Leaderboard</Link>
      </div>
      <button type="button" className="pbx-pop-x" onClick={() => { save('mini'); setMode('mini'); }} aria-label="Close the Promptbreak note"><Icon name="X" size={14} /></button>
    </aside>
  );
}
