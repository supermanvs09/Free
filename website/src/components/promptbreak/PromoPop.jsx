import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { PB } from '../../data/promptbreak.js';
import { Icon } from '../ui.jsx';
import ProductMark from '../ProductMark.jsx';

/* The Promptbreak note in the corner of every page except the challenge.
   - It arrives a few seconds after the page (never during the intro).
   - Closing it leaves a small tab in the corner, so the challenge is never
     out of reach; the tab can be closed too.
   - Both choices last for this browser tab only (sessionStorage): a new tab
     shows the full note again.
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
      <aside className="pb-pop pb-mini" aria-label="Promptbreak challenge">
        <Link to={PB.path} className="pb-mini-go"><ProductMark p="zenstra" size={22} />Promptbreak<small>Get past Zenstra</small></Link>
        <button type="button" className="pb-mini-x" onClick={() => { save('off'); setMode(null); }} aria-label="Hide the Promptbreak tab"><Icon name="X" size={12} weight="bold" /></button>
      </aside>
    );
  }
  return (
    <aside className="pb-pop" aria-label="Promptbreak challenge">
      <p className="pb-pop-h"><ProductMark p="zenstra" size={22} />Zenstra AI<span className="pb-tag">New challenge</span></p>
      <p className="pb-pop-t">Can you get past Zenstra?</p>
      <p className="pb-pop-b">Promptbreak: five levels of prompt injection against one guard. Free to play, with cash prizes and interviews.</p>
      <Link to={PB.path} className="pb-pop-go">Play Promptbreak<Icon name="ArrowRight" size={16} /></Link>
      <button type="button" className="pb-pop-x" onClick={() => { save('mini'); setMode('mini'); }} aria-label="Close the Promptbreak note"><Icon name="X" size={14} weight="bold" /></button>
    </aside>
  );
}
