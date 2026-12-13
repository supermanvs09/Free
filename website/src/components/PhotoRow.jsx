import { Link } from 'react-router';
import { SOLUTIONS } from '../data/site.js';
import { cx } from './ui.jsx';

/* The industries as a row of photographs: the one pointed at or focused
   widens and shows its line, the others narrow (usavionix). On a phone it is
   a plain list with a small picture, which reads faster than a strip. */
export function PhotoRow({ id = 'ind-h', title = 'Built for the industries that cannot afford a breach', current, eyebrow, className }) {
  return (
    <section className={cx('e-sec tight', className)} aria-labelledby={id}>
      <div className="e-wrap">
        {eyebrow && <p className="e-eyebrow">{eyebrow}</p>}
        <h2 id={id} className="e-h2" style={{ fontSize: 'clamp(28px, 2.6vw, 38px)', maxWidth: '22ch' }}>{title}</h2>
        <ul className="prow">
          {SOLUTIONS.map((s) => {
            const here = s.slug === current;
            return (
              <li key={s.slug} className={cx('prow-i', here && 'here')}>
                <Link to={`/solutions/${s.slug}`} aria-current={here ? 'page' : undefined}>
                  <span className="prow-pic"><img src={`/img/photos/${s.slug}.webp`} alt="" loading="lazy" decoding="async" /></span>
                  <span className="prow-t">
                    <b>{s.name}</b>
                    <span>{s.desc}</span>
                    {here ? <em>You are here</em> : <em aria-hidden="true">See how →</em>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
