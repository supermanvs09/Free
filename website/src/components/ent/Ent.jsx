import { Link } from 'react-router';
import { useRef, useState } from 'react';
import { useReducedMotion } from '../../lib/motion.js';
import { MENU_DETAIL } from '../../data/nav.js';
import ProductPic from '../ProductPic.jsx';
import { CountUp, Roll, cx, useSeen } from '../ui.jsx';

/* Building blocks for the light enterprise pages (see ent.css). Each takes
   our words and our pictures; none carries copy of its own. */

const Arrow = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

export function Page({ children }) {
  return <div className="ent">{children}</div>;
}

/* Hero, in the shapes enterprise identity vendors use, so pages do not all
   look alike:
   - photo   (default) a stone card, a photograph filling the right half; an
             optional product card over it (float)
   - collage a stone card, an inset photograph with product cards overlapping
             its edges (cards: [[node, 'tl'|'tr'|'bl'|'br']])
   - navy    a deep navy card; the right side is a visual (a product screen,
             a portrait)
   - open    no card: the headline on the page, a product screen tilted in 3D
   - wide    the words across the top, one wide product picture under them */
export function Hero({ variant = 'photo', mark, crumbs = [], title, lead, primary = { label: 'Book a demo', to: '/request-demo' }, secondary, photo, alt = '', pos = '50% 50%', float, floatAt = 'bl', cards = [], visual }) {
  const media = {
    photo: (
      <div className="e-hero-ph">
        <img src={photo} alt={alt} style={{ objectPosition: pos }} width="1200" height="1200" fetchPriority="high" decoding="async" />
        {float && <div className={`e-float ${floatAt}`}>{float}</div>}
      </div>
    ),
    collage: (
      <div className="e-hero-col">
        <div className="e-hero-inset"><img src={photo} alt={alt} style={{ objectPosition: pos }} width="1000" height="1000" fetchPriority="high" decoding="async" /></div>
        {cards.map(([node, at], i) => <div key={i} className={`e-float e-col-${at}`}>{node}</div>)}
      </div>
    ),
    navy: <div className="e-hero-vis">{visual || <div className="e-hero-inset tall"><img src={photo} alt={alt} style={{ objectPosition: pos }} width="1000" height="1100" fetchPriority="high" decoding="async" /></div>}</div>,
    open: <div className="e-hero-vis tilt">{visual}</div>,
    wide: <div className="e-hero-wide">{visual}</div>,
    vis: <div className="e-hero-vis">{visual}</div>,
  }[variant];
  return (
    <section className={`e-hero v-${variant}`} aria-labelledby="e-hero-h">
      <div className="e-wrap">
        <div className="e-hero-card">
          <div className="e-hero-t">
            {crumbs.length > 0 && (
              <nav aria-label="Breadcrumb" className="e-crumbs">
                {crumbs.map((c, i) => (
                  <span key={c.name} className="contents">
                    {i > 0 && <span aria-hidden="true">›</span>}
                    {c.to ? <Link to={c.to}>{c.name}</Link> : <span aria-current="page">{c.name}</span>}
                  </span>
                ))}
              </nav>
            )}
            {mark && <img className="e-mark" src={`/brand/products/${mark}.webp`} alt="" width="72" height="72" />}
            <h1 id="e-hero-h" className="e-h1">{typeof title === 'string' ? title.split(' ').map((w, i, all) => <span key={i} className="w"><span style={{ '--i': i }}>{w}{i < all.length - 1 ? '\u00a0' : ''}</span></span>) : title}</h1>
            {lead && <p className="e-lead">{lead}</p>}
            <div className="e-btns">
              <Link to={primary.to} className="e-btn solid"><Roll>{primary.label}</Roll></Link>
              {secondary && (secondary.to?.startsWith('#')
                ? <a href={secondary.to} className="e-btn line"><Roll>{secondary.label}</Roll></a>
                : <Link to={secondary.to} className="e-btn line"><Roll>{secondary.label}</Roll></Link>)}
            </div>
          </div>
          {media}
        </div>
      </div>
    </section>
  );
}

/* One statement beside sourced numbers. */
export function Stats({ title, items, pics }) {
  return (
    <section className="e-sec tight">
      <div className={cx('e-wrap e-stats', pics && 'has-pics')}>
        <h2 className="e-h2" style={{ fontSize: 'clamp(28px, 2.6vw, 38px)' }}>{title}</h2>
        {items.map((s, i) => (
          <div key={s.v} className="e-stat">
            {pics?.[i] && <span className="e-stat-pic"><img src={`/img/photos/${pics[i]}.webp`} alt="" loading="lazy" decoding="async" /></span>}
            <b><CountUp value={s.v} /></b>
            <p>{s.l}</p>
            {s.s && <small>Source: {s.s}</small>}
          </div>
        ))}
      </div>
    </section>
  );
}

/* Benefits: three plain line icons drawn here, so they match each other. */
const ICONS = {
  watch: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /><path d="M8.5 11.2 10.3 13l3.4-3.6" /></>,
  act: <><path d="M4 12h6" /><path d="M10 12l3-6h7" /><path d="M10 12l3 6h7" /><circle cx="20" cy="6" r="1.4" /><circle cx="20" cy="18" r="1.4" /></>,
  join: <><circle cx="12" cy="12" r="2.6" /><circle cx="4.5" cy="6" r="1.8" /><circle cx="19.5" cy="6" r="1.8" /><circle cx="4.5" cy="18" r="1.8" /><circle cx="19.5" cy="18" r="1.8" /><path d="m6 7 4 3.4M18 7l-4 3.4M6 17l4-3.4M18 17l-4-3.4" /></>,
  shield: <><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3z" /><path d="m9 12 2 2 4-4" /></>,
  key: <><circle cx="8" cy="15" r="3.5" /><path d="m10.5 12.5 8-8M15.5 7.5l2.5 2.5M13.5 9.5l1.5 1.5" /></>,
  agent: <><rect x="5" y="8" width="14" height="11" rx="3" /><path d="M12 4.5V8" /><circle cx="12" cy="3.6" r="1" /><path d="M9.5 13h.01M14.5 13h.01M9.5 16h5" /></>,
  doc: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4M10 12h5M10 16h5" /></>,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>,
  path: <><circle cx="5" cy="18" r="2" /><circle cx="19" cy="6" r="2" /><path d="M7 18h4a3 3 0 0 0 3-3V9a3 3 0 0 1 3-3h0" /></>,
  phone: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  cloud: <><path d="M7 18.5h10.5a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.4 9.1 4.75 4.75 0 0 0 7 18.5z" /></>,
};
export const EIcon = ({ n, s = 40 }) => <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[n]}</svg>;

export function Benefits({ id, title, lead, items }) {
  return (
    <section className="e-sec" aria-labelledby={id}>
      <div className="e-wrap">
        <h2 id={id} className="e-h2" style={{ maxWidth: '18ch' }}>{title}</h2>
        {lead && <p className="e-lead" style={{ marginTop: 20, maxWidth: 680 }}>{lead}</p>}
        <div className="e-benefits">
          {items.map(([icon, h, p]) => (
            <div key={h} className="e-benefit"><EIcon n={icon} /><h3 className="e-h3">{h}</h3><p className="e-body">{p}</p></div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* Numbered steps: how we help, in the buyer's order of concern. */
export function Steps({ id, title, lead, items }) {
  const ref = useRef(null);
  const seen = useSeen(ref);
  return (
    <section className="e-sec" aria-labelledby={id}>
      <div className="e-wrap">
        <h2 id={id} className="e-h2" style={{ maxWidth: '20ch' }}>{title}</h2>
        {lead && <p className="e-lead" style={{ marginTop: 20, maxWidth: 680 }}>{lead}</p>}
        <ol ref={ref} className={cx('e-steps', !seen && 'pre')}>
          {items.map((h, i) => <li key={h.title} style={{ '--i': i }}><span className="e-step-n">{String(i + 1).padStart(2, '0')}</span><h3 className="e-h3">{h.title}</h3><p className="e-body">{h.body}</p></li>)}
        </ol>
      </div>
    </section>
  );
}

/* A run of feature rows, each words beside a picture panel. */
export function Rows({ id, title, lead, children }) {
  return (
    <section className="e-sec" aria-labelledby={id}>
      <div className="e-wrap">
        {title && <h2 id={id} className="e-h2" style={{ maxWidth: '20ch', marginBottom: lead ? 0 : 72 }}>{title}</h2>}
        {lead && <p className="e-lead" style={{ marginTop: 20, marginBottom: 72, maxWidth: 680 }}>{lead}</p>}
        {children}
      </div>
    </section>
  );
}
export function Row({ title, lead, bullets, children, tone = 'blue', label, flip, link, say }) {
  return (
    <div className={`e-row${flip ? ' flip' : ''}`}>
      <div>
        <h3 className="e-h2" style={{ fontSize: 'clamp(28px, 2.6vw, 38px)' }}>{title}</h3>
        {lead && <p className="e-lead">{lead}</p>}
        {bullets && <ul>{bullets.map((b) => <li key={b}>{b}</li>)}</ul>}
        {link && <p style={{ marginTop: 28 }}><Link to={link.to} className="e-link">{link.label}<Arrow /></Link></p>}
      </div>
      <div className={`e-panel ${tone}`}>
        <div className="e-panel-in">
          {label && <p className="e-panel-label">{label}</p>}
          {children}
          {say && <p className="vz-say">{say}</p>}
        </div>
      </div>
    </div>
  );
}

/* A quote, with the person who said it. Only real, published quotes. */
export function Quote({ photo, pos = '50% 30%', cut, text, name, role, source, href }) {
  return (
    <section className="e-sec tight">
      <div className="e-wrap">
        <figure className={`e-quote${cut ? ' has-cut' : ''}`}>
          <div className={`e-quote-ph${cut ? ' cut' : ''}`}><img src={photo} alt="" style={{ objectPosition: pos }} loading="lazy" decoding="async" /></div>
          <div className="e-quote-t">
            <blockquote>“{text}”</blockquote>
            <figcaption><b>{name}</b>{role}{source && <> · {href ? <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">{source}</a> : source}</>}</figcaption>
          </div>
        </figure>
      </div>
    </section>
  );
}

/* Five questions at most, all closed, as Okta does on every product page:
   the ones a buyer asks first. Depth belongs in the page, not the FAQ. */
export const FAQ_MAX = 5;
export function Faq({ items, title = 'Questions security teams ask us' }) {
  if (import.meta.env.DEV && items.length > FAQ_MAX) console.warn(`Faq: ${items.length} questions; keep it to ${FAQ_MAX}.`);
  return (
    <section className="e-sec" aria-labelledby="e-faq-h">
      <div className="e-wrap e-faq">
        <h2 id="e-faq-h" className="e-h2">{title}</h2>
        <div>
          {items.map((f) => (
            <details key={f.title}><summary>{f.title}</summary><p className="e-body">{f.body}</p></details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Related({ title = 'Works alongside', items, id = 'e-rel-h' }) {
  return (
    <section className="e-sec tight" aria-labelledby={id}>
      <div className="e-wrap">
        <h2 id={id} className="e-h2" style={{ fontSize: 'clamp(28px, 2.6vw, 38px)' }}>{title}</h2>
        <div className="e-cards">
          {items.map((x) => (
            <Link key={x.to} to={x.to} className="e-card">
              <img className="e-card-mark" src={`/brand/products/${x.to.startsWith('/dpdpa') ? 'icms' : x.to.startsWith('/agentic') ? 'zenstra' : 'adapid'}.webp`} alt="" width="40" height="40" loading="lazy" />
              <span className="e-small" style={{ marginTop: 0, paddingTop: 0, color: 'var(--e-ink-3)', fontWeight: 500 }}>{x.line}</span>
              <span className="e-h3" style={{ marginTop: 10 }}>{x.name}</span>
              <span className="e-body" style={{ marginTop: 10 }}>{x.body}</span>
              <span className="e-small">Explore<Arrow /></span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

/* The products a sector runs, as tabs that move on by themselves (titan,
   healthapp): a line under the open tab fills over 7 s, then the next opens.
   Pointing at or focusing the tabs holds it; choosing a tab stops it for good;
   it never moves for reduced motion or "Pause motion". */
export function ProductTabs({ title, items, id = 'prod-h' }) {
  const [on, setOn] = useState(0);
  const [auto, setAuto] = useState(true);
  const [held, setHeld] = useState(false);
  const still = useReducedMotion();
  const run = auto && !still && items.length > 1;
  const pick = (i) => { setAuto(false); setOn(i); };
  const key = (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const n = (on + d + items.length) % items.length;
    pick(n); document.getElementById(`${id}-t${n}`)?.focus();
  };
  const x = items[on];
  const caps = MENU_DETAIL[x.to]?.caps || [];
  return (
    <section className="e-sec tight" aria-labelledby={id}>
      <div className="e-wrap">
        <h2 id={id} className="e-h2" style={{ fontSize: 'clamp(28px, 2.6vw, 38px)' }}>{title}</h2>
        <div className="pt" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <div role="tablist" aria-orientation="vertical" aria-label={title} className="pt-list" onKeyDown={key}>
            {items.map((t, i) => (
              <button key={t.to} id={`${id}-t${i}`} type="button" role="tab" aria-selected={i === on} aria-controls={`${id}-p`} tabIndex={i === on ? 0 : -1} onClick={() => pick(i)} className="pt-tab">
                <small>{t.line}</small><b>{t.name}</b>
                <span className="pt-line" aria-hidden="true">{i === on && run && <i key={on} className={held ? 'held' : ''} onAnimationEnd={() => setOn((on + 1) % items.length)} />}</span>
              </button>
            ))}
          </div>
          <div id={`${id}-p`} role="tabpanel" aria-labelledby={`${id}-t${on}`} className="pt-panel" key={x.to}>
            <ProductPic to={x.to} className="pt-pic" />
            <div className="pt-body">
              <p className="e-body">{x.body}</p>
              {caps.length > 0 && <ul className="pt-caps">{caps.slice(0, 4).map((c) => <li key={c}>{c}</li>)}</ul>}
              <Link to={x.to} className="e-link">Explore {x.name}<Arrow /></Link>
            </div>
          </div>
        </div>
        {auto && !still && <p className="pt-hint">Moves on every few seconds. Point at it to hold, or choose a tab.</p>}
      </div>
    </section>
  );
}
