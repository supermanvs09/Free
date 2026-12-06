import { useEffect, useRef, useState } from 'react';
import { cx } from './ui.jsx';

/* A picture that stays put while the steps beside it scroll past
   (pragenhatlen, harvesthall). The step nearest the middle of the screen is
   the current one, and the picture shows that moment. `stack` makes the step
   cards pile up on each other as they arrive. On a phone the picture is not
   pinned: it sits above the steps, and tapping a step shows that moment. The
   prerendered page shows the last step, so nothing is hidden without script. */
export function PinnedStory({ id, eyebrow, title, lead, steps, render, stack, flip, className, tone }) {
  const [k, setK] = useState(steps.length - 1);
  const refs = useRef([]);
  useEffect(() => {
    setK(0);
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => { if (e.isIntersecting) setK(+e.target.dataset.i); });
    }, { rootMargin: '-45% 0px -45% 0px' });
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [steps.length]);
  return (
    <section className={cx('pn-sec', tone && `pn-${tone}`, className)} aria-labelledby={id}>
      <div className="wrap">
        <div className="pn-head">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h2 id={id} className="t-h2 mt-5">{title}</h2>
          {lead && <p className="t-lead mt-5">{lead}</p>}
        </div>
        <div className={cx('pn', flip && 'flip', stack && 'stack')}>
          <div className="pn-pin"><div className="pn-dev" aria-live="polite">{render(k)}</div></div>
          <ol className="pn-steps">
            {steps.map((s, i) => (
              <li key={s.h} ref={(el) => { refs.current[i] = el; }} data-i={i} className={cx('pn-step', i === k && 'on', i < k && 'past')} style={{ '--i': i }}>
                <button type="button" className="pn-card" onClick={() => setK(i)} aria-current={i === k ? 'step' : undefined}>
                  <span className="pn-n num">{String(i + 1).padStart(2, '0')}</span>
                  <span className="pn-h">{s.h}</span>
                  <span className="pn-p">{s.p}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
