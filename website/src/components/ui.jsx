import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight, ArrowUpRight, ArrowLeft, ArrowDown, CaretDown, CaretRight, CaretLeft, Bank, FirstAidKit, Buildings, Browsers, Sparkle, Fingerprint, ShieldCheck,
  Scales, Robot, Key, User, Eye, Lightning, ClipboardText, Graph, Plug, Clock, LockKey, Database, Globe, Target, Crosshair,
  MagnifyingGlass, Gauge, TreeStructure, Wallet, Broadcast, Handshake, FileText, Warning, CheckCircle, EnvelopeSimple, Phone,
  MapPin, LinkedinLogo, List, X, Cloud, HardDrives, Detective, Path, Users, Siren, CloudCheck, Certificate, Stack, Play, LinkSimple, Pause,
  PlugsConnected, Pulse, SpeakerHigh, SpeakerSlash, ClosedCaptioning, CornersOut, Funnel, BookOpen, Newspaper, Briefcase, Medal, Buildings as Office,
  ArrowsClockwise, FlowArrow, Lock, ShieldWarning, Code, Laptop, ChatCircleText, Calendar, Check, Circle, Hourglass, Infinity as Loop,
  UserCircle, IdentificationCard, CreditCard, DeviceMobile, Bug, Cpu, WebhooksLogo, TreeView, Export, SealCheck, Barcode, CursorClick, ListChecks,
  Copy, TerminalWindow, Prohibit, ArrowsLeftRight, EyeSlash, ChartBar, Desktop, Sliders, Tag, Trash, Gift, Trophy, LockOpen, PaperPlaneTilt, Timer, Flag, ArrowUp, Sun, Moon,
  ClockCounterClockwise, NotePencil, DotsThree, ArrowElbowDownLeft, CaretUp, SignOut, Lightbulb, Info, Megaphone,
} from '@phosphor-icons/react/dist/ssr';
import { cx, useIsoLayoutEffect } from '../lib/motion.js';
import { MaskWords } from '../lib/nullmotion.jsx';
import { reducedMotion, setMotionOff } from '../lib/reduced.js';

export { cx };

const ICONS = {
  ArrowRight, ArrowUpRight, ArrowLeft, ArrowDown, CaretDown, CaretRight, CaretLeft, Bank, FirstAidKit, Buildings, Browsers, Sparkle, Fingerprint, ShieldCheck,
  Scales, Robot, Key, User, Eye, Lightning, ClipboardText, Graph, Plug, Clock, LockKey, Database, Globe, Target, Crosshair,
  MagnifyingGlass, Gauge, TreeStructure, Wallet, Broadcast, Handshake, FileText, Warning, CheckCircle, EnvelopeSimple, Phone,
  MapPin, LinkedinLogo, List, X, Cloud, HardDrives, Detective, Path, Users, Siren, CloudCheck, Certificate, Stack, Play, LinkSimple, Pause,
  PlugsConnected, Pulse, SpeakerHigh, SpeakerSlash, ClosedCaptioning, CornersOut, Funnel, BookOpen, Newspaper, Briefcase, Medal, Office,
  ArrowsClockwise, FlowArrow, Lock, ShieldWarning, Code, Laptop, ChatCircleText, Calendar, Check, Circle, Hourglass, Loop,
  UserCircle, IdentificationCard, CreditCard, DeviceMobile, Bug, Cpu, WebhooksLogo, TreeView, Export, SealCheck, Barcode, CursorClick, ListChecks,
  Copy, TerminalWindow, Prohibit, ArrowsLeftRight, EyeSlash, ChartBar, Desktop, Sliders, Tag, Trash, Gift, Trophy, LockOpen, PaperPlaneTilt, Timer, Flag, ArrowUp, Sun, Moon,
  ClockCounterClockwise, NotePencil, DotsThree, ArrowElbowDownLeft, CaretUp, SignOut, Lightbulb, Info, Megaphone,
};
export function Icon({ name, size = 20, weight = 'regular', className, style }) {
  const C = ICONS[name];
  return C ? <C size={size} weight={weight} className={className} style={style} aria-hidden="true" /> : null;
}

/* Copies a value (an email, a phone number, a link) and says so, to sighted and screen-reader users alike. */
export function CopyButton({ value, label, className }) {
  const [done, setDone] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1800); }).catch(() => {});
  };
  return (
    <button type="button" onClick={copy} aria-label={label} title={done ? 'Copied' : label}
      className={cx('inline-flex h-8 w-8 items-center justify-center rounded-full border border-line text-ink-3 transition-colors hover:border-line-2 hover:text-ink', done && '!text-[#3fd98f]', className)}>
      {done ? <Check size={14} weight="bold" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      <span role="status" className="sr-only">{done ? 'Copied' : ''}</span>
    </button>
  );
}

const VARIANT = { primary: 'btn-primary', ghost: 'btn-ghost', white: 'btn-white' };
/* details.so "cute button": on hover the label rolls up and the same label rolls
   in from below; the arrow leaves to the right and a copy slides in from the left.
   The second label is a CSS pseudo-element, so text and accessible name stay single. */
export function Button({ to, href, variant = 'primary', size, className, children, arrow, ...rest }) {
  const cls = cx('btn group', VARIANT[variant], size && `btn-${size}`, arrow && 'btn-arrow', className);
  const label = typeof children === 'string' ? <span className="roll" data-l={children}><span className="roll-i">{children}</span></span> : children;
  const inner = <>{label}{arrow && <span className="btn-ar" aria-hidden="true"><ArrowRight size={16} weight="bold" /><ArrowRight size={16} weight="bold" /></span>}</>;
  if (to) return <Link to={to} className={cls} {...rest}>{inner}</Link>;
  if (href) return <a href={href} className={cls} {...rest}>{inner}</a>;
  return <button className={cls} {...rest}>{inner}</button>;
}

/* the rolling label on its own, for buttons styled outside `Button` */
export function Roll({ children }) {
  if (typeof children !== 'string') return children;
  return <span className="roll" data-l={children}><span className="roll-i">{children}</span></span>;
}

/* 60fps "Search Suggestion Scroll Into Field": while a search box is empty,
   real example searches rise into it one after another. Decorative only: the
   input keeps its own placeholder for screen readers and reduced motion. */
export function SearchHint({ words, every = 2400 }) {
  const [i, setI] = useState(-1);
  useEffect(() => {
    if (reducedMotion()) return undefined;
    setI(0);
    const id = setInterval(() => setI((n) => (n + 1) % words.length), every);
    return () => clearInterval(id);
  }, [words.length, every]);
  if (i < 0) return null;
  return <span aria-hidden="true" className="s-hint"><span key={i}>{words[i]}…</span></span>;
}

/* true once `ref` has been well inside the viewport (or straight away if it starts there) */
export function useSeen(ref, margin = '0px 0px -12% 0px') {
  const [seen, setSeen] = useState(true); // the server HTML shows the finished state
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || el.getBoundingClientRect().top < window.innerHeight * 0.88) return undefined;
    setSeen(false);
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return seen;
}

/* A figure that rolls in like an odometer the first time it comes into view
   (60fps "Comma Jump", details.so stats): every digit is a column of 0-9 that
   rolls to its value, the last digit first. Server HTML and reduced motion show
   the final value; screen readers always get the final value. Values whose
   prefix is a word ("L3 to L7") stay as they are. */
const DIGITS = '0123456789'.split('');
export function CountUp({ value, className, style }) {
  const ref = useRef(null);
  const [state, setState] = useState('done'); // done | pre | go
  const m = /^([^\dA-Za-z]*)([\d,]*\.?\d+)(.*)$/.exec(value);
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!m || !el || reducedMotion()) return undefined;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.9 && el.getBoundingClientRect().bottom > 0) { setState('pre'); requestAnimationFrame(() => requestAnimationFrame(() => setState('go'))); return undefined; }
    setState('pre');
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); setState('go'); } }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!m) return <span className={cx('num', className)} style={style}>{value}</span>;
  const chars = m[2].split('');
  const nd = chars.filter((c) => c >= '0' && c <= '9').length;
  let k = 0;
  return (
    <span ref={ref} className={cx('num odo', state === 'pre' && 'odo-pre', className)} style={style}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">{m[1]}{chars.map((c, i) => {
        if (c < '0' || c > '9') return <span key={i}>{c}</span>;
        const d = +c; const from = nd - 1 - k++;
        return <span key={i} className="odo-d"><span className="odo-c" style={{ '--n': d, '--od': `${from * 70}ms` }}>{DIGITS.map((x) => <span key={x}>{x}</span>)}</span></span>;
      })}{m[3]}</span>
    </span>
  );
}

/* details.so text reveal: a statement whose words go from faint to full ink as
   it scrolls through the screen. Server HTML and reduced motion: all full ink. */
export function ScrollWords({ text, as: As = 'p', className, id }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return undefined;
    let raf = 0;
    const set = () => {
      raf = 0;
      const r = el.getBoundingClientRect(), vh = window.innerHeight;
      const p = Math.min(1, Math.max(0, (vh * 0.86 - r.top) / (vh * 0.86 - vh * 0.36 + r.height * 0.4)));
      el.style.setProperty('--p', p.toFixed(3));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(set); };
    set();
    window.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, []);
  const words = String(text).split(' ');
  return (
    <As ref={ref} id={id} className={cx('sws', className)} style={{ '--sn': words.length }}>
      {words.map((w, k) => <span key={k} style={{ '--si': k }}>{w}{k < words.length - 1 ? ' ' : ''}</span>)}
    </As>
  );
}

/* Fade-up on scroll. Reveal state lives in React so server HTML never changes
   class before it hydrates; content is visible without JavaScript. */
export function Reveal({ as: As = 'div', delay = 0, up, className, children, style, ...rest }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useIsoLayoutEffect(() => {
    const el = ref.current;
    document.documentElement.classList.add('io');
    if (!el || el.getBoundingClientRect().top < window.innerHeight * 0.92) { setSeen(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <As ref={ref} className={cx(up ? 'reveal-up' : 'reveal', seen && 'in', className)} style={{ '--d': `${delay}ms`, ...style }} {...rest}>{children}</As>;
}

export function Eyebrow({ children, className, acc }) {
  return <p className={cx('eyebrow', className)} style={acc ? { '--acc': acc } : undefined}>{children}</p>;
}

/* Section heading: status pill, headline, supporting line. */
export function SectionHead({ eyebrow, title, lead, align = 'center', as: H = 'h2', className, acc, id, children }) {
  const center = align === 'center';
  return (
    <Reveal className={cx(center ? 'mx-auto max-w-[880px] text-center' : 'max-w-[760px] max-md:mx-auto max-md:text-center', className)}>
      {eyebrow && <Eyebrow acc={acc} className="mb-6">{eyebrow}</Eyebrow>}
      <H id={id} className="t-h2">{typeof title === 'string' ? <MaskWords text={title} /> : title}</H>
      {lead && <p className={cx('t-lead mt-5', center ? 'mx-auto max-w-[660px]' : 'max-md:mx-auto max-md:max-w-[560px]')}>{lead}</p>}
      {children}
    </Reveal>
  );
}

export function Breadcrumb({ items, className }) {
  return (
    <nav aria-label="Breadcrumb" className={cx('text-[14px] text-ink-3', className)}>
      <ol className="flex flex-wrap items-center gap-1.5">
        <li><Link to="/" className="hover:text-ink">Home</Link></li>
        {items.map((it) => (
          <li key={it.name} className="flex items-center gap-1.5">
            <CaretRight size={11} aria-hidden="true" />
            {it.path ? <Link to={it.path} className="hover:text-ink">{it.name}</Link> : <span aria-current="page" className="text-ink-2">{it.name}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* details.so FAQ: the open row gets a soft fill, the answer grows with its
   height (grid rows 0fr to 1fr) and the plus turns into a cross. */
export function Accordion({ items, defaultOpen = 0 }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <ul className="acc divide-y divide-line border-y border-line">
      {items.map((it, k) => (
        <li key={it.title} className={cx('acc-row', open === k && 'is-open')}>
          <h3>
            <button type="button" aria-expanded={open === k} aria-controls={`${id}-${k}`} onClick={() => setOpen(open === k ? -1 : k)}
              className="acc-btn flex w-full items-center justify-between gap-6 py-5 text-left text-[18px] font-semibold tracking-[-0.015em] text-ink md:text-[20px]">
              {it.title}
              <span className="acc-ic inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line-2">
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              </span>
            </button>
          </h3>
          <div id={`${id}-${k}`} className="acc-body" aria-hidden={open !== k} inert={open !== k ? '' : undefined}>
            <div><div className="max-w-[760px] pb-6 text-[16px] leading-relaxed text-ink-2">{it.body}</div></div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* Segmented tabs (accessible tablist). One pill slides to the chosen tab
   (details.so tabs, 60fps "Icon Tabs Label Morph") instead of jumping. */
export function Tabs({ items, value, onChange, className, acc, label = 'Views' }) {
  const id = useId();
  const box = useRef(null);
  const [pill, setPill] = useState(null);
  useIsoLayoutEffect(() => {
    const el = box.current?.children[value + 1];
    if (!el) return undefined;
    const put = () => setPill({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
    put();
    const ro = new ResizeObserver(put); ro.observe(box.current);
    return () => ro.disconnect();
  }, [value, items.length]);
  return (
    <div ref={box} role="tablist" aria-label={label} className={cx('tabs no-scrollbar relative inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-fg/[.03] p-1 max-sm:flex-wrap max-sm:rounded-[28px]', className)}>
      <span aria-hidden="true" className={cx('tabs-pill', !pill && 'opacity-0')} style={{ ...(pill ? { transform: `translate(${pill.x}px, ${pill.y}px)`, width: pill.w, height: pill.h } : null), ...(acc ? { background: acc } : null) }} />
      {items.map((t, k) => (
        <button key={t} id={`${id}-${k}`} role="tab" type="button" aria-selected={value === k} onClick={() => onChange(k)}
          onKeyDown={(e) => { if (e.key === 'ArrowRight') onChange((value + 1) % items.length); if (e.key === 'ArrowLeft') onChange((value - 1 + items.length) % items.length); }}
          className={cx('relative z-[1] h-10 shrink-0 rounded-full px-4 text-[14px] font-medium transition-colors duration-300', value === k ? (acc ? '' : 'text-bg') : 'text-ink-2 hover:text-ink')}
          style={value === k && acc ? { color: 'var(--color-on-acc)' } : undefined}>
          {t}
        </button>
      ))}
    </div>
  );
}

/* 60fps "Step Number To Check Strike": each line's number shrinks away and a
   tick draws in its place, one line after another, once the list is in view. */
export function TickList({ items, className, color, delay = 0 }) {
  const ref = useRef(null);
  const seen = useSeen(ref);
  const [go, setGo] = useState(true);
  useIsoLayoutEffect(() => { if (!reducedMotion()) setGo(false); }, []);
  useEffect(() => { if (!seen || go) return undefined; const t = setTimeout(() => setGo(true), 120); return () => clearTimeout(t); }, [seen, go]);
  return (
    <ul ref={ref} className={cx('tickl', go && 'go', className)}>
      {items.map((t, k) => (
        <li key={t} className="flex gap-3 text-[16px] text-ink" style={{ '--td': `${delay + k * 260}ms` }}>
          <span className="tk mt-[1px]" style={{ color: color || 'var(--color-cyan-2)' }} aria-hidden="true">
            <b>{k + 1}</b>
            <svg viewBox="0 0 22 22"><circle cx="11" cy="11" r="11" /><path d="M6.5 11.3l3 3 6-6.4" /></svg>
          </span>{t}
        </li>
      ))}
    </ul>
  );
}

export function Check3({ children, acc }) {
  return (
    <li className="flex gap-3 text-[16px] leading-relaxed text-ink-2">
      <span className="mt-[5px] inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full" style={{ background: `color-mix(in oklab, ${acc || 'var(--color-cyan)'} 22%, transparent)`, color: acc || 'var(--color-cyan)' }}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5.2 4.1 7.2 8 3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
      <span>{children}</span>
    </li>
  );
}

/* "Pause motion" (WCAG 2.2.2): stops every moving picture, rolling row and
   self-advancing tab on the site, for this browser. Shown in the footer and the
   phone menu. The system setting (reduced motion) does the same without it. */
export function MotionToggle({ className }) {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const on = () => setOff(document.documentElement.classList.contains('motion-off'));
    on(); window.addEventListener('da:motion', on);
    return () => window.removeEventListener('da:motion', on);
  }, []);
  return (
    <button type="button" className={cx('mo-tog', className)} aria-pressed={off} onClick={() => setMotionOff(!off)}>
      <Icon name={off ? 'Play' : 'Pause'} size={13} weight="fill" />{off ? 'Play motion' : 'Pause motion'}
    </button>
  );
}
