import { useRef } from 'react';
import { useSteps } from '../lib/motion.js';
import { cx } from './ui.jsx';

/* One payment decided live (aside): each check lights in turn, the line
   between them fills, and the decision lands at the end. Plays while on
   screen, rests on the full picture for reduced motion and "Pause motion". */
const NODES = [
  ['Transaction', '₹1,80,000 to a payee added 6 minutes ago', 'warn'],
  ['Device', 'New phone; SIM changed 2 days ago', 'warn'],
  ['Behaviour', 'Typing matches Priya’s profile by only 31%', 'warn'],
  ['Mule graph', 'Payee linked to 14 accounts opened this month', 'bad'],
];
export default function DecisionSteps({ say = 'Each check on its own looks almost normal. Together they show a mule payment, so it is held before the money moves.' }) {
  const ref = useRef(null);
  const k = useSteps(ref, [700, 900, 900, 900, 1100], { hold: 3200 });
  return (
    <figure ref={ref} className="ds" aria-label="Illustration: one payment checked in five steps, ending in a block">
      <ol className="ds-row">
        {NODES.map(([h, t, tone], i) => (
          <li key={h} className={cx('ds-n', k > i && 'on', tone)}>
            <span className="ds-dot" aria-hidden="true">{i + 1}</span>
            <b>{h}</b><span>{t}</span>
          </li>
        ))}
        <li className={cx('ds-n ds-end', k > 4 && 'on')}>
          <span className="ds-dot" aria-hidden="true">✕</span>
          <b>Block</b><span>Held in 63 ms. The customer gets a call.</span>
        </li>
      </ol>
      <figcaption className="vz-say">{say}</figcaption>
    </figure>
  );
}
