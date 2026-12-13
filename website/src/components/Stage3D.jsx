import { useRef, useState } from 'react';
import { cx, useInView, useIsoLayoutEffect } from '../lib/motion.js';

/* A product picture that carries a page's main point. It sits flat and still
   (no tilt, no perspective); the pieces that matter (a decision, a score, the
   node under attack) are wrapped in <Pop>, sit on top of the frame with a soft
   shadow and arrive just after it. (`tilt` and `range` are accepted and ignored,
   so older call sites keep working.) */
// eslint-disable-next-line no-unused-vars
export default function Stage3D({ children, className, tilt, range, style }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  const inView = useInView(ref, { threshold: 0.15, once: true });
  useIsoLayoutEffect(() => { document.documentElement.classList.add('io'); }, []);
  if (inView && !seen) setSeen(true);
  return (
    <div ref={ref} className={cx('stage3d', seen && 'in', className)} style={style}>
      <div className="tilt">{children}</div>
    </div>
  );
}

// eslint-disable-next-line no-unused-vars
export function Pop({ z, delay = 400, className, style, children, glow }) {
  return <div className={cx('pop', className)} style={{ '--d': `${delay}ms`, ...style }}>{children}</div>;
}
