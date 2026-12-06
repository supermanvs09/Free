import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { POSTS, formatDate } from '../data/posts.js';
import Cover from './Cover.jsx';
import { Icon, cx } from './ui.jsx';
import { reducedMotion } from '../lib/reduced.js';

/* A row of posts you move through with two arrows (terminal, offforum): three
   cards in view on a desktop, a swipe rail on a phone, a thin position bar
   under it (App.jsx railBar). The arrows grey out at either end. */
export function PostRail({ posts, title, eyebrow = 'Blogs', id, card, className, dark, allLabel = 'All blogs' }) {
  const ref = useRef(null);
  const [ends, setEnds] = useState([true, false]);
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const on = () => setEnds([el.scrollLeft < 4, el.scrollLeft > el.scrollWidth - el.clientWidth - 4]);
    on(); el.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on);
    return () => { el.removeEventListener('scroll', on); window.removeEventListener('resize', on); };
  }, []);
  const go = (d) => {
    const el = ref.current; const li = el.querySelector('li');
    const step = li ? li.offsetWidth + parseFloat(getComputedStyle(el).columnGap || 0) : el.clientWidth;
    el.scrollBy({ left: d * step, behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  return (
    <section data-rr className={cx('pr-sec', className)} aria-labelledby={id}>
      <div className={dark ? 'dx-wrap' : 'wrap'}>
        <div className="pr-head">
          <div>{eyebrow && <p className={dark ? 'dx-k' : 'eyebrow mb-5'}>{eyebrow}</p>}<h2 id={id} className={dark ? 'dx-h2' : 't-h2'}>{title}</h2></div>
          <div className="pr-ctl">
            <Link to="/blogs" className={dark ? 'dx-link' : 'link'}>{allLabel}<Icon name="ArrowRight" size={14} weight="bold" /></Link>
            <span className="pr-arrows">
              <button type="button" onClick={() => go(-1)} disabled={ends[0]} aria-label="Previous posts" aria-controls={`${id}-list`}><Icon name="ArrowLeft" size={18} /></button>
              <button type="button" onClick={() => go(1)} disabled={ends[1]} aria-label="Next posts" aria-controls={`${id}-list`}><Icon name="ArrowRight" size={18} /></button>
            </span>
          </div>
        </div>
        <ul ref={ref} id={`${id}-list`} className="rail-x pr-rail" aria-label={title}>
          {posts.map((p) => <li key={p.slug}>{card ? card(p) : <PostTile post={p} />}</li>)}
        </ul>
      </div>
    </section>
  );
}

export function PostTile({ post }) {
  return (
    <Link to={`/blogs/${post.slug}`} className="pr-card group">
      <Cover post={post} className="aspect-[16/10] rounded-[20px] border border-line" />
      <span className="mt-5 block text-[13px] font-semibold text-cyan-2">{post.category}</span>
      <span className="mt-2 block text-[19px] font-semibold leading-snug tracking-[-0.02em] text-ink">{post.title}</span>
      <span className="mt-3 block text-[14px] text-ink-3">{formatDate(post)} · {post.read} min read</span>
    </Link>
  );
}

/* The posts on attacks we are following, as a numbered list. Point at a row
   and its cover and summary show in one fixed place beside the list
   (unitedcarriers), so the list never moves. On a phone: the plain list. */
const WATCH = ['Threat Intelligence', 'Financial Crime', 'Field Notes', 'Identity Security'];
export function ThreatWatch({ posts = POSTS.filter((p) => WATCH.includes(p.category)) }) {
  const [on, setOn] = useState(0);
  return (
    <section className="sec-tight tw-sec" aria-labelledby="tw-h">
      <div className="wrap">
        <p className="kicker">Threat watch</p>
        <h2 id="tw-h" className="t-h2 mt-4">The attacks we are following</h2>
        <div className="tw-grid">
          <ol className="tw-list">
            {posts.map((p, i) => (
              <li key={p.slug}>
                <Link to={`/blogs/${p.slug}`} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} data-on={i === on || undefined}>
                  <span className="tw-n num">{String(i + 1).padStart(2, '0')}</span>
                  <span className="tw-t">{p.title}</span>
                  <span className="tw-m">{p.category} · {formatDate(p)}</span>
                  <Icon name="ArrowUpRight" size={18} className="tw-ar" />
                </Link>
              </li>
            ))}
          </ol>
          <div className="tw-slot" aria-hidden="true">
            {posts.map((p, i) => (
              <div key={p.slug} className={cx('tw-pv', i === on && 'on')}>
                <Cover post={p} className="aspect-[16/10] rounded-[20px] border border-line" />
                <p>{p.excerpt}</p>
                <span>{p.read} min read · {p.product.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
