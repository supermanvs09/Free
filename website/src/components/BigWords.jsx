import { useState } from 'react';
import { Link } from 'react-router';
import { SOLUTION_PAGES } from '../data/solutions.js';
import { SOLUTIONS } from '../data/site.js';
import { cx } from './ui.jsx';

/* The industries set as giant words (itsasidejob). Pointing at one, or
   focusing it, dims the rest and shows two sourced numbers from that
   industry's page beside it. On touch the numbers sit under each word. */
const WORD = { bfsi: 'Banking', healthcare: 'Healthcare', government: 'Government', 'digital-platforms': 'Digital platforms' };

export function BigWords({ id = 'words-h', title = 'Where our customers work' }) {
  const [on, setOn] = useState(null);
  return (
    <section className="e-sec bw-sec" aria-labelledby={id}>
      <div className="e-wrap">
        <p className="e-eyebrow" id={id}>{title}</p>
        <ul className={cx('bw', on && 'has')} onMouseLeave={() => setOn(null)}>
          {SOLUTIONS.map((s) => {
            const p = SOLUTION_PAGES[s.slug];
            const proof = p.stats.filter((x) => x.s).slice(0, 2);
            const use = proof.length ? proof : p.stats.slice(0, 2);
            return (
              <li key={s.slug} className={cx('bw-i', on === s.slug && 'on')}>
                <Link to={`/solutions/${s.slug}`} className="bw-a" onMouseEnter={() => setOn(s.slug)} onFocus={() => setOn(s.slug)} onBlur={() => setOn(null)}>
                  <span className="bw-w">{WORD[s.slug]}</span>
                  <span className="bw-proof">
                    {use.map((x) => <span key={x.v}><b>{x.v}</b> {x.l}{x.s && <small>{x.s}</small>}</span>)}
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
