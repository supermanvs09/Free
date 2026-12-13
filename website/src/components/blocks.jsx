import { QuickDemo } from './QuickDemo.jsx';
import { useReducedMotion } from '../lib/motion.js';
import { reducedMotion as reducedMotionNow } from '../lib/reduced.js';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CUSTOMERS, CERTS } from '../data/site.js';
import { POSTS, formatDate } from '../data/posts.js';
import { Button, Icon, Reveal, Roll, cx } from './ui.jsx';
import Cover from './Cover.jsx';
import ProductMark from './ProductMark.jsx';
import CertSeal from './CertSeal.jsx';
import { PostRail } from './PostRail.jsx';

/* Customer logos as a still grid where one cell at a time swaps to another
   customer (pensatori): every customer is seen, nothing scrolls past. Stops on
   hover, off screen, for reduced motion and with "Pause motion". */
const SWAP_ORDER = [3, 7, 1, 9, 5, 0, 8, 2, 6, 4, 11, 10];
export function LogoGrid({ keys = CUSTOMERS.map(([k]) => k), show = 10, tone = 'dark', className, every = 2400, label = 'Customers' }) {
  const names = Object.fromEntries(CUSTOMERS);
  const [cells, setCells] = useState(() => keys.slice(0, show));
  const ref = useRef(null), held = useRef(false), seen = useRef(false), tick = useRef(0);
  useEffect(() => {
    if (keys.length <= show) return undefined;
    const io = new IntersectionObserver(([e]) => { seen.current = e.isIntersecting; }, { threshold: 0.3 });
    io.observe(ref.current);
    const id = setInterval(() => {
      if (!seen.current || held.current || document.hidden || reducedMotionNow()) return;
      const t = tick.current++;
      setCells((c) => {
        const spare = keys.filter((k) => !c.includes(k));
        const slot = SWAP_ORDER.filter((n) => n < show)[t % Math.min(show, SWAP_ORDER.length)] ?? t % show;
        const n = [...c]; n[slot] = spare[t % spare.length]; return n;
      });
    }, every);
    return () => { clearInterval(id); io.disconnect(); };
  }, [keys, show, every]);
  return (
    <ul ref={ref} className={cx('lg-grid', className)} aria-label={label} onMouseEnter={() => { held.current = true; }} onMouseLeave={() => { held.current = false; }}>
      {cells.map((k, i) => (
        <li key={i}>
          <span key={k} className="lg-cell">
            {tone === 'dark'
              ? <img src={`/img/logos/${k}-white.webp`} alt={names[k] || k} loading="lazy" decoding="async" />
              : <><img className="lg-l" src={`/img/logos/${k}.webp`} alt={names[k] || k} loading="lazy" decoding="async" /><img className="lg-d" src={`/img/logos/${k}-white.webp`} alt="" loading="lazy" decoding="async" /></>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* Customer logos on a slow marquee that pauses on hover/focus: white on dark,
   one quiet ink tone on a light sheet (.logo-mono). */
export function LogoMarquee({ title = 'Trusted by banks, government and enterprises across India', className }) {
  const [paused, setPaused] = useState(false);
  const items = [...CUSTOMERS, ...CUSTOMERS];
  return (
    <section aria-label="Customers" className={cx('py-10', className)}>
      <div className="wrap">
        <div className="flex items-center justify-center gap-3">
          <p className="text-center text-[14px] text-ink-3">{title}</p>
          <button type="button" onClick={() => setPaused(!paused)} className="mq-pause inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-3 hover:text-ink" aria-label={paused ? 'Play logo row' : 'Pause logo row'}>
            <Icon name={paused ? 'Play' : 'Pause'} size={13} weight="fill" />
          </button>
        </div>
        <div className={cx('marquee-wrap relative mt-7 overflow-hidden', paused && 'paused')} style={{ maskImage: 'linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent)', WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent)' }}>
          <ul className="marquee flex w-max items-center gap-16 pr-16">
            {items.map(([k, n], i) => (
              <li key={i} aria-hidden={i >= CUSTOMERS.length} className="shrink-0">
                <img src={`/img/logos/${k}-white.webp`} alt={i < CUSTOMERS.length ? n : ''} loading="eager" decoding="async" className="logo-mono h-8 w-auto max-w-[140px] object-contain md:h-9" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* "Trusted by" under a hero: every customer rolling past at a reading pace,
   with a pause control (WCAG 2.2.2). Stops for reduced motion (global rule). */
export function TrustedRow({ keys = CUSTOMERS.map(([k]) => k), label = 'Trusted by banks, government and enterprises across India' }) {
  const [paused, setPaused] = useState(false);
  return (
    <div className="border-t border-line">
      <div className="wrap flex flex-col gap-4 py-6 lg:flex-row lg:items-center lg:gap-10">
        <p className="shrink-0 text-[14px] leading-snug text-ink-3 max-lg:text-center lg:w-[210px]">{label}</p>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <LogoRoll keys={keys} paused={paused} className="min-w-0 flex-1" />
          <button type="button" onClick={() => setPaused(!paused)} className="mq-pause inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line-2 text-ink-3 transition-colors hover:text-ink" aria-label={paused ? 'Play customer logos' : 'Pause customer logos'}>
            <Icon name={paused ? 'Play' : 'Pause'} size={12} weight="fill" />
          </button>
        </div>
      </div>
    </div>
  );
}

/* Customer logos rolling past; the pace is set by the count so every row reads
   at the same speed. Hover or focus pauses it. */
export function LogoRoll({ keys, className, paused }) {
  const names = Object.fromEntries(CUSTOMERS);
  const items = [...keys, ...keys];
  return (
    <div className={cx('marquee-wrap relative overflow-hidden', paused && 'paused', className)} style={{ maskImage: 'linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)', WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)' }}>
      <ul className="marquee flex w-max items-center gap-14 pr-14" style={{ animationDuration: `${keys.length * 3.4}s` }}>
        {items.map((k, i) => <li key={i} aria-hidden={i >= keys.length || undefined} className="shrink-0"><img src={`/img/logos/${k}.webp`} alt={i < keys.length ? names[k] : ''} loading="eager" decoding="async" className="h-8 w-auto max-w-[124px] object-contain opacity-70 grayscale transition hover:opacity-100 hover:grayscale-0 md:h-9" /></li>)}
      </ul>
    </div>
  );
}

/* The closing call on every page: one statement on the left, the reason and
   the next step on the right, on the page's own dark canvas with a hairline
   above. No ornaments: the step is the point (Okta, Wiz, details.so cta). */
/* The closing call to action on every page, as a colour field (cta.gallery's
   Aya, Lockerland): brand blue with the logo's cyan slash crossing it, the
   statement set huge, our three products as die-cut stickers that peel on
   hover, and a primary button that leans toward the pointer. */
function useMagnet() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotionNow() || !window.matchMedia('(hover: hover)').matches) return undefined;
    const move = (e) => { const r = el.getBoundingClientRect(); el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .25}px, ${(e.clientY - r.top - r.height / 2) * .35}px)`; };
    const leave = () => { el.style.transform = ''; };
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  }, []);
  return ref;
}
const STICKERS = [['adapid', 'adapID AI', -9], ['zenstra', 'Zenstra AI', 7], ['icms', 'ICMS', -3]];
export function CtaBand({ title = 'Find your riskiest identity before attackers do.', body = 'A 30-minute session with a Deep Algorithms engineer, on your own environment, with your own questions.', primary = { label: 'Book a demo', to: '/request-demo' }, secondary = { label: 'Why Deep Algorithms', to: '/why-deep-algorithms' }, id }) {
  const [open, setOpen] = useState(false);
  const mag = useMagnet();
  const inPlace = primary.to === '/request-demo';
  const go = (e) => { // wide screens open the form here; phones go to the Demo page
    if (!inPlace || !window.matchMedia('(min-width: 1024px) and (hover: hover)').matches) return;
    e.preventDefault();
    setOpen(true);
  };
  return (
    <div className="dx noprint" data-cta>
      <section className="cf" aria-labelledby={id || undefined} aria-label={id ? undefined : title}>
        <span className="cf-slash" aria-hidden="true" />
        <div className="dx-wrap"><div className={cx('cf-grid', open && 'qd-open')}>
          <div className="cf-main">
            <h2 id={id} className="cf-h">{title}</h2>
            <div className="cf-act">
              <span className="cf-mag" ref={mag}><Link to={primary.to} className="cf-btn" onClick={go} data-inplace={inPlace ? "1" : undefined} aria-expanded={inPlace ? open : undefined}><Roll>{primary.label}</Roll><span className="cf-arr" aria-hidden="true">→</span></Link></span>
              {secondary && <Link to={secondary.to} className="cf-link">{secondary.label}<span aria-hidden="true">→</span></Link>}
            </div>
          </div>
          <div className="cf-side">
            <ul className="cf-stk" aria-hidden="true">
              {STICKERS.map(([k, n, r], i) => <li key={k} style={{ '--r': `${r}deg`, '--i': i }}><img src={`/brand/products/${k}.webp`} alt="" loading="lazy" decoding="async" /><span>{n}</span></li>)}
            </ul>
            {body && <p className="cf-lead">{body}</p>}
            <p className="cf-proof">{CERTS.map((c) => c.name).join('  ·  ')}</p>
          </div>
        </div>
        {open && <QuickDemo onClose={() => setOpen(false)} />}
        </div>
      </section>
    </div>
  );
}

/* The product film: poster first, the real player only once asked for. */
export function FilmPlayer({ src = '/video/deep-algorithms-film', poster = '/video/film-poster.webp', captions = '/video/deep-algorithms-film.vtt', title = 'Every identity, verified before it acts.', duration = '1:26', teaser, compact }) {
  const [play, setPlay] = useState(false);
  const v = useRef(null);
  const reduce = useReducedMotion();
  useEffect(() => { // the home hero's "Watch the film" starts it
    const on = () => setPlay(true);
    window.addEventListener('da:play-film', on);
    return () => window.removeEventListener('da:play-film', on);
  }, []);
  const meta = <span className="inline-flex items-center gap-2 rounded-full bg-black/40 px-3 py-1.5 text-[14px] font-medium text-white/90 backdrop-blur"><Icon name="ClosedCaptioning" size={16} />Captions · {duration}</span>;
  return (
    <div>
      <div className={cx('relative aspect-video w-full overflow-hidden rounded-[20px] border border-line-2 bg-black md:rounded-[28px]', compact ? 'shadow-[0_40px_80px_-40px_rgb(11_42_82/.45)] md:rounded-[20px]' : 'shadow-[0_60px_120px_-50px_rgba(0,0,0,.85)]')}>
        {play ? (
          <video ref={v} className="absolute inset-0 h-full w-full" poster={poster} controls autoPlay playsInline preload="auto">
            <source src={`${src}.webm`} type="video/webm" />
            <source src={`${src}.mp4`} type="video/mp4" />
            <track kind="captions" src={captions} srcLang="en" label="English" />
          </video>
        ) : (
          <button type="button" onClick={() => setPlay(true)} className="group absolute inset-0 block h-full w-full text-left" aria-label={`Play the film: ${title}, ${duration}`}>
            {teaser && !reduce
              ? <video className="absolute inset-0 h-full w-full object-cover" poster={teaser.poster} autoPlay muted loop playsInline preload="metadata" aria-hidden="true" tabIndex={-1}>
                <source src={`${teaser.src}.webm`} type="video/webm" /><source src={`${teaser.src}.mp4`} type="video/mp4" />
              </video>
              : <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.2s] group-hover:scale-[1.02]" loading="lazy" decoding="async" />}
            <span aria-hidden="true" className="absolute inset-0" style={{ background: 'radial-gradient(60% 60% at 50% 50%, rgb(8 12 18 / .1), rgb(8 12 18 / .45)), linear-gradient(180deg, transparent 50%, rgb(8 12 18 / .85))' }} />
            <span className={cx('absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#12171f] shadow-[0_0_0_10px_rgba(255,255,255,.12),0_30px_60px_-20px_rgba(0,0,0,.8)] transition-transform duration-500 group-hover:scale-[1.07]', compact ? 'md:h-[76px] md:w-[76px]' : 'md:h-[104px] md:w-[104px]')}>
              <svg viewBox="0 0 24 24" className="ml-1 h-6 w-6 md:h-9 md:w-9" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg>
            </span>
            {!compact && <span className="absolute inset-x-9 bottom-8 hidden items-end justify-between gap-2 md:flex">
              <span className="text-[26px] font-medium tracking-[-0.02em] text-white">{title}</span>{meta}
            </span>}
          </button>
        )}
      </div>
      <div className={cx('mt-4 flex flex-wrap items-center justify-between gap-3', !compact && 'md:hidden')} data-film-meta><span className="text-[17px] font-semibold tracking-[-0.015em]">{title}</span>{compact ? <span className="inline-flex items-center gap-2 text-[14px] text-ink-3"><Icon name="ClosedCaptioning" size={16} />Captions · {duration}</span> : meta}</div>
    </div>
  );
}

export function PostCard({ post, big }) {
  return (
    <Link to={`/blogs/${post.slug}`} className="group block">
      <Cover post={post} className={cx('aspect-[16/10] rounded-[20px] border border-line transition-[color,background-color,border-color,box-shadow,opacity,transform] duration-500 group-hover:border-line-2', big && 'md:aspect-[16/9]')} />
      <p className="mt-5 text-[13px] font-semibold text-cyan-2">{post.category}</p>
      <h3 className={cx('mt-2 font-semibold tracking-[-0.02em] text-ink transition-colors group-hover:text-fg', big ? 'text-[26px] leading-[1.2] md:text-[32px]' : 'text-[19px] leading-snug')}>{post.title}</h3>
      <p className="mt-2 line-clamp-2 text-[16px] leading-relaxed text-ink-3">{post.excerpt}</p>
      <p className="mt-3 text-[14px] text-ink-3">{formatDate(post)} · {post.read} min read</p>
    </Link>
  );
}

/* Related posts on product, solution and article pages: the chosen posts
   first, then the newest others, in a row with arrows (PostRail.jsx). */
export function ResearchRow({ slugs, title = 'Related blogs' }) {
  const first = slugs.map((s) => POSTS.find((p) => p.slug === s)).filter(Boolean);
  if (!first.length) return null;
  const posts = [...first, ...POSTS.filter((p) => !first.includes(p))].slice(0, 7);
  return <PostRail posts={posts} title={title} id="rr-h" />;
}

export function CertStrip({ className }) {
  return (
    <ul className={cx('grid grid-cols-2 gap-3 md:grid-cols-4', className)}>
      {CERTS.map((c) => (
        <li key={c.code} className="card flex items-center gap-4 p-4">
          <CertSeal code={c.code} size={48} />
          <span><span className="block text-[16px] font-semibold">{c.name}</span><span className="block text-[14px] text-ink-3">{c.desc}</span></span>
        </li>
      ))}
    </ul>
  );
}

/* Under a lead form: what the reader gets back, and why their details are safe. */
export function FormTrust({ reply = 'A reply within one business day' }) {
  return (
    <div className="mt-7 border-t border-line pt-6">
      <p className="flex items-center gap-2 text-[14px] font-medium text-ink"><span className="relative flex h-2 w-2"><span className="relative h-2 w-2 rounded-full bg-[#1f9d63]" /></span>{reply}, from an engineer, not a bot</p>
      <ul className="mt-4 flex flex-wrap items-center gap-3" aria-label="Certifications">
        {CERTS.map((c) => <li key={c.code} title={`${c.name}: ${c.desc}`}><CertSeal code={c.code} size={40} /></li>)}
        <li className="text-[14px] leading-snug text-ink-3">Certified for information security,<br />privacy and AI management</li>
      </ul>
    </div>
  );
}

/* News cards. Each kind gets its own small drawing (no stock photos, no logos
   we do not own): a granted patent, a newspaper column, an agent stopped at a
   bank, an event badge, three towns on a map. */
const NEWS_ART = {
  Patent: (n) => (
    <div className="relative mx-auto w-[78%] rounded-[12px] border border-[#c9a54a]/40 bg-[#fffdf6] p-4 shadow-[0_16px_30px_-18px_rgb(120_90_20/.5)]">
      <p className="text-center text-[12px] text-[#8a6a1c]">Patent granted</p>
      <div className="mx-auto mt-2 h-px w-2/3 bg-[#c9a54a]/40" />
      <div className="mt-3 space-y-1.5">{[90, 76, 84, 60].map((w, i) => <div key={i} className="mx-auto h-1.5 rounded-full bg-[#e8dcb8]" style={{ width: `${w}%` }} />)}</div>
      <p className="mono mt-3 text-center text-[12px] font-semibold text-[#5c4510]">{n.meta}</p>
      <span className="absolute -bottom-3 -right-3 grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-[#e8c766] to-[#b8902f] text-white shadow-md ring-4 ring-white"><Icon name="SealCheck" size={24} weight="fill" /></span>
    </div>
  ),
  Press: () => (
    <div className="mx-auto w-[80%] rounded-[12px] bg-white p-4 shadow-[0_16px_30px_-18px_rgb(11_42_82/.4)]">
      <p className="border-b-2 border-[#0e1116] pb-1 text-[22px] font-bold leading-none tracking-[-0.02em] text-[#0e1116]">Mint</p>
      <p className="mt-2 text-[14px] font-semibold leading-snug text-[#0e1116]">Proving, not just promising</p>
      <div className="mt-2 grid grid-cols-2 gap-2">{[0, 1].map((c) => <div key={c} className="space-y-1">{[100, 92, 96, 70, 88].map((w, i) => <div key={i} className="h-1 rounded-full bg-[#dfe3e8]" style={{ width: `${w}%` }} />)}</div>)}</div>
    </div>
  ),
  Perspective: () => (
    <div className="mx-auto flex w-[86%] items-center justify-between gap-2">
      <span className="grid h-14 w-14 place-items-center rounded-[12px] bg-white text-[#4050c8] shadow-[0_12px_24px_-12px_rgb(64_80_200/.6)]"><Icon name="Robot" size={28} /></span>
      <span className="relative h-0.5 flex-1 bg-gradient-to-r from-[#4050c8] to-[#e5484d]"><span className="absolute left-1/2 top-1/2 grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#e5484d] text-white ring-4 ring-white"><Icon name="Prohibit" size={14} weight="bold" /></span></span>
      <span className="grid h-14 w-14 place-items-center rounded-[12px] bg-white text-[#1a58d0] shadow-[0_12px_24px_-12px_rgb(10_109_187/.6)]"><Icon name="Bank" size={28} /></span>
    </div>
  ),
  Event: (n) => (
    <div className="mx-auto w-[64%] rounded-[12px] bg-white p-3 text-center shadow-[0_16px_30px_-16px_rgb(10_94_163/.5)]">
      <span className="mx-auto block h-2 w-10 rounded-full bg-[#dbe6f3]" />
      <span className="mt-2 block rounded-[12px] bg-gradient-to-br from-[#1a4cb4] to-[#2a68e0] px-2 py-3 text-white"><span className="block text-[12px] text-white/75">{n.kind === 'Event' && n.title.includes('Partner') ? 'Silver Partner' : 'Participant'}</span><span className="mt-1 block text-[14px] font-semibold leading-tight">{n.title.replace('Silver Partner, ', '')}</span></span>
      <span className="mt-2 block text-[12px] font-medium text-[#5b6472]">{n.meta}</span>
    </div>
  ),
  Interview: (n) => (
    <div className="mx-auto flex w-[82%] items-center gap-3 rounded-[12px] bg-white p-3.5 shadow-[0_16px_30px_-16px_rgb(10_94_163/.5)]">
      <img src="/img/people/jp-mishra.webp" alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" loading="lazy" decoding="async" />
      <span className="min-w-0"><span className="block text-[26px] font-bold leading-[.6] text-[#1a58d0]">“</span><span className="block text-[14px] font-semibold text-[#0e1116]">JP Mishra</span><span className="block text-[12px] text-[#5b6472]">Interview · {n.meta}</span></span>
    </div>
  ),
  Funding: () => (
    <div className="mx-auto w-[78%] rounded-[12px] bg-white p-4 shadow-[0_16px_30px_-16px_rgb(10_94_163/.5)]">
      <div className="flex items-baseline justify-between"><span className="text-[12px] font-semibold text-[#5b6472]">Pre-Series A</span><span className="text-[20px] font-bold tracking-[-0.02em] text-[#1a58d0]">₹16 Cr</span></div>
      <div className="mt-3 flex h-12 items-end gap-1.5">{[22, 30, 28, 40, 46, 58, 72, 100].map((h, i) => <span key={i} className="flex-1 rounded-t-[3px]" style={{ height: `${h}%`, background: i === 7 ? 'linear-gradient(#2a68e0,#1a4cb4)' : '#dbe7f4' }} />)}</div>
      <p className="mt-2 text-[12px] text-[#5b6472]">Led by Unicorn India Ventures</p>
    </div>
  ),
  Field: () => (
    <svg viewBox="0 0 200 110" className="mx-auto w-[86%]" aria-hidden="true">
      <path d="M20 90 C50 40, 90 70, 120 30 S180 40, 190 20" fill="none" stroke="#c9d8ea" strokeWidth="1.5" strokeDasharray="4 4" />
      {[[45, 62, 'Kolhapur'], [112, 38, 'Sangli'], [170, 26, 'Karad']].map(([x, y, t]) => (
        <g key={t}><circle cx={x} cy={y} r="11" fill="#1a58d0" fillOpacity=".12" /><circle cx={x} cy={y} r="5" fill="#1a58d0" /><text x={x} y={y + 22} textAnchor="middle" fontSize="10" fontWeight="600" fill="#2b313b">{t}</text></g>
      ))}
    </svg>
  ),
};
export function NewsCards({ items, cols = 3 }) {
  return (
    <div className={cx('m-rail grid gap-5', cols === 3 ? 'md:grid-cols-2 lg:grid-cols-3' : 'md:grid-cols-2')}>
      {items.map((n, i) => (
        <Reveal key={n.title} delay={(i % 3) * 70} className="h-full">
          <a href={n.href} target="_blank" rel="noreferrer" className="card card-hover group flex h-full flex-col overflow-hidden">
            <span className="relative grid h-[176px] place-items-center overflow-hidden bg-[radial-gradient(70%_90%_at_50%_100%,rgb(30_136_216/.16),transparent_70%),linear-gradient(180deg,#f6f9fd,#eaf2fb)] px-4 transition-transform">
              {n.img ? <img src={`/img/events/${n.img}.webp`} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" loading="lazy" decoding="async" />
                : <span className="w-full transition-transform duration-500 group-hover:-translate-y-1">{NEWS_ART[n.kind](n)}</span>}
            </span>
            <span className="flex flex-1 flex-col p-6">
              <span className="flex items-center gap-2 text-[12px] font-semibold text-[#1a58d0]">{n.kind === 'Field' ? 'In the field' : n.kind}<span className="font-normal normal-case tracking-normal text-ink-3">· {n.date}</span></span>
              <span className="mt-2 text-[18px] font-semibold leading-snug tracking-[-0.015em]">{n.title}</span>
              <span className="mt-2 flex-1 text-[14px] leading-relaxed text-ink-2">{n.body}</span>
              <span className="link mt-5 text-[14px]">{n.cta}<Icon name="ArrowUpRight" size={13} weight="bold" /></span>
            </span>
          </a>
        </Reveal>
      ))}
    </div>
  );
}
