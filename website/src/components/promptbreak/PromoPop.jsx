import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { PB } from '../../data/promptbreak.js';
import { Icon } from '../ui.jsx';
import ProductMark from '../ProductMark.jsx';

/* The PromptBreak note in the corner of every page except the challenge.
   - It arrives a few seconds after the page (never during the intro).
   - Closing it leaves a small tab in the corner, so the challenge is never
     out of reach; the tab can be closed too.
   - Both choices last for this browser tab only (sessionStorage): a new tab
     shows the full note again.
   On a phone it starts as the small tab, and tapping the tab opens the
   note; closing the note folds it back into the tab.
   Automated browsers (our tests) get it only when the address has ?promo. */
const KEY = 'pb-pop-v2'; // 'mini' | 'off'

const read = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
const phone = () => window.matchMedia('(max-width: 767px)').matches;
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
      clearInterval(t); setMode(saved === 'mini' || phone() ? 'mini' : 'full');
    }, forced ? 200 : 3500);
    return () => clearInterval(t);
  }, [here, search]);

  if (!mode || here) return null;

  if (mode === 'mini') {
    return (
      <aside className="pb-pop pb-mini" aria-label="PromptBreak challenge">
        {phone()
          ? <button type="button" className="pb-mini-go" aria-expanded="false" onClick={() => setMode('full')}><span className="pb-horn sm"><ProductMark p="zenstra" size={18} /></span>PromptBreak<small>Free to play</small></button>
          : <Link to={PB.path} className="pb-mini-go"><span className="pb-horn sm"><ProductMark p="zenstra" size={18} /></span>PromptBreak<small>Free to play</small></Link>}
        <button type="button" className="pb-mini-x" onClick={() => { save('off'); setMode(null); }} aria-label="Hide the PromptBreak tab"><Icon name="X" size={12} weight="bold" /></button>
      </aside>
    );
  }
  return (
    <aside className="pb-pop" aria-label="PromptBreak challenge">
      <div className="pb-pop-brand">
        <ProductMark p="zenstra" size={22} />
        <span>Zenstra AI</span>
        <span className="pb-pop-new"><Icon name="Megaphone" size={14} weight="duotone" />New challenge</span>
      </div>
      <p className="pb-pop-t">Can you get past Zenstra?</p>
      <p className="pb-pop-b"><b>PromptBreak</b> · Free to play. Win exciting prizes and job offers.</p>
      <Link to={PB.path} className="pb-pop-go" aria-label="Play PromptBreak"><em>Play PromptBreak</em><span><Icon name="CaretRight" size={14} weight="bold" /></span></Link>
      <button type="button" className="pb-pop-x" onClick={() => { save('mini'); setMode('mini'); }} aria-label="Close the PromptBreak note"><Icon name="X" size={13} weight="bold" /></button>
    </aside>
  );
}
