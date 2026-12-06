import { useEffect, useRef, useState } from 'react';
import { useInView, useReducedMotion } from '../lib/motion.js';
import ProductMark from './ProductMark.jsx';
import { cx } from './ui.jsx';

/* The industry hero picture: a photograph of the people it protects, a
   card that steps through the page's sourced numbers one at a time, and an
   alert that arrives on the screen in the photo, the way the product would
   show it (manychat, usavionix). The card holds while it is pointed at or
   focused, stops off screen, and never moves for reduced motion. */
const ALERT = {
  bfsi: { k: 'Payee flagged', t: 'Mule risk 92 · ₹1,80,000 held', s: 'before it clears' },
  healthcare: { k: 'Unusual access', t: '1,240 records exported at 2:04 am', s: 'session held' },
  government: { k: 'Admin sign-in', t: 'New device · Tier 0 account', s: 'stronger check asked' },
  'digital-platforms': { k: 'AWS key misuse', t: 'Key used from an unknown network', s: 'key disabled' },
};
const HOLD = 4800;

export function StatCycle({ stats, lines }) {
  const [i, setI] = useState(0);
  const [held, setHeld] = useState(false);
  const ref = useRef(null);
  const seen = useInView(ref, { threshold: 0.3 });
  const reduce = useReducedMotion();
  const run = seen && !held && !reduce && stats.length > 1;
  useEffect(() => {
    if (!run) return undefined;
    const t = setTimeout(() => setI((x) => (x + 1) % stats.length), HOLD);
    return () => clearTimeout(t);
  }, [run, i, stats.length]);
  const s = stats[i];
  return (
    <div ref={ref} className="e-float e-col-bl ind-stat scy" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div className="scy-body" key={i}>
        <b className="num">{s.v}</b>
        <span>{s.l}</span>
        {s.s && <small className="scy-src">Source: {s.s}</small>}
      </div>
      <div className="scy-foot">
        <span className="scy-dots" role="group" aria-label="Numbers">
          {stats.map((x, k) => (
            <button key={x.v} type="button" className={cx('scy-dot', k === i && 'on', k === i && run && 'run')} style={{ '--hold': `${HOLD}ms` }} aria-label={`Show ${x.v}`} aria-pressed={k === i} onClick={() => setI(k)} />
          ))}
        </span>
        {lines && <span className="ind-by">Protected by{lines.map((l) => <ProductMark key={l} p={l} size={22} alt />)}</span>}
      </div>
    </div>
  );
}

export function PhotoAlert({ slug }) {
  const a = ALERT[slug];
  if (!a) return null;
  return (
    <div className="e-float e-col-tr ph-alert" role="img" aria-label={`Sample alert: ${a.k}, ${a.t}, ${a.s}`}>
      <span className="ph-alert-ic" aria-hidden="true">!</span>
      <span><small>{a.k}</small><b>{a.t}</b><em>{a.s}</em></span>
    </div>
  );
}
