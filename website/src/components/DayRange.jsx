import { useId, useState } from 'react';

/* Day 1 to Day 90 of a deployment on one slider (wattspet). The line is
   fraud losses indexed to Day 1 = 100, and it is drawn as an illustration
   of the shape, not a customer result: the first week is read-only, so it
   stays flat, then falls as policies are switched on. The words under it say
   what is actually happening on that day. */
const W = 560, H = 190, PAD = 8;
const loss = (d) => (d <= 7 ? 100 : 22 + 78 * Math.exp(-(d - 7) / 19));
const X = (d) => PAD + ((d - 1) / 89) * (W - PAD * 2);
const Y = (v) => PAD + (1 - v / 100) * (H - PAD * 2);
const PATH = Array.from({ length: 90 }, (_, i) => `${i ? 'L' : 'M'}${X(i + 1).toFixed(1)} ${Y(loss(i + 1)).toFixed(1)}`).join(' ');

const PHASE = [
  [1, 'Read-only, watching', 'Connected with read-only access. Every event is scored, nothing is blocked yet, so you see what it would have done.'],
  [8, 'Baselines learned', 'Each customer’s device, behaviour and payees are known. High-risk payees start getting a stronger check.'],
  [30, 'Policies on', 'Your fraud team sets where a hold starts. Mule payees are held before the money moves.'],
  [60, 'Steady state', 'Tuned on your own cases. Every decision carries its reasons, ready for an RBI or internal review.'],
];

const mix = (t) => { // red to green as losses fall
  const a = [220, 38, 38], b = [22, 163, 74];
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(' ')})`;
};

export function DayRange({ id = 'day-h', title = 'Day 1 to Day 90, and what changes in between', lead }) {
  const [d, setD] = useState(1);
  const uid = useId();
  const v = loss(d);
  const t = Math.min(1, (100 - v) / 70);
  const ph = [...PHASE].reverse().find((p) => d >= p[0]);
  return (
    <section className="e-sec dr-sec" aria-labelledby={id}>
      <div className="e-wrap dr" style={{ '--dr': mix(t) }}>
        <div className="dr-copy">
          <h2 id={id} className="e-h2" style={{ fontSize: 'clamp(28px, 2.8vw, 42px)', maxWidth: '18ch' }}>{title}</h2>
          {lead && <p className="e-lead" style={{ marginTop: 16 }}>{lead}</p>}
          <div className="dr-ph" aria-live="polite">
            <small className="num">Day {d}</small>
            <b>{ph[1]}</b>
            <p>{ph[2]}</p>
          </div>
        </div>
        <figure className="dr-card">
          <div className="dr-head">
            <span>Fraud losses <small>(Day 1 = 100)</small></span>
            <b className="num">{Math.round(v)}</b>
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} className="dr-svg" aria-hidden="true">
            <defs>
              <linearGradient id={`${uid}g`} x1="0" x2="1"><stop offset="0" stopColor="#dc2626" /><stop offset=".25" stopColor="#dc2626" /><stop offset=".75" stopColor="#16a34a" /></linearGradient>
              <clipPath id={`${uid}c`}><rect x="0" y="0" width={X(d)} height={H} /></clipPath>
            </defs>
            {[25, 50, 75].map((g) => <line key={g} x1={PAD} x2={W - PAD} y1={Y(g)} y2={Y(g)} className="dr-grid" />)}
            <path d={PATH} className="dr-ghost" />
            <path d={PATH} stroke={`url(#${uid}g)`} className="dr-line" clipPath={`url(#${uid}c)`} />
            <line x1={X(d)} x2={X(d)} y1={PAD} y2={H - PAD} className="dr-cur" />
            <circle cx={X(d)} cy={Y(v)} r="6" className="dr-dot" />
          </svg>
          <label className="dr-range">
            <span className="sr-only">Day of the deployment</span>
            <input type="range" min="1" max="90" value={d} onChange={(e) => setD(+e.target.value)} aria-valuetext={`Day ${d}: ${ph[1]}, losses at ${Math.round(v)} of 100`} />
          </label>
          <div className="dr-axis"><span>Day 1</span><span>Day 30</span><span>Day 60</span><span>Day 90</span></div>
          <figcaption className="dr-note">Illustrative. The shape of a typical rollout, not a customer result.</figcaption>
        </figure>
      </div>
    </section>
  );
}
