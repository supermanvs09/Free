import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/* The brand film in a lightbox, the way enterprise sites play their hero film:
   the page stays where it is, the film opens over it with its own controls,
   Escape or the close button returns focus to the button that opened it.
   Any button can open it, at any chapter: openFilm(seconds). */

export const FILM = { src: '/video/deep-algorithms-film.mp4', captions: '/video/deep-algorithms-film.vtt', poster: '/video/film-poster.webp', length: '1:20' };

/* One story, not a tour of products: the new workforce, how attackers get
   in, the questions we ask, one view across systems, where risk travels,
   and what the platform does about it. Ends on the logo, in white. */
export const CHAPTERS = [
  [0, '0:00', 'The new workforce'],
  [7, '0:07', 'Attackers log in'],
  [14, '0:14', 'Better questions'],
  [26, '0:26', 'Every system, one view'],
  [33, '0:33', 'Where risk travels'],
  [49, '0:49', 'Detect, decide, prove'],
  [64, '1:04', 'Secure every identity'],
];

/* The AI-SPM overview: the product explained in 2:55, illustrated (tools/explainer). */
export const OVERVIEW = { src: '/video/ai-spm-overview.mp4', captions: '/video/ai-spm-overview.vtt', poster: '/video/ai-spm-overview-poster.webp', length: '2:55', label: 'AI-SPM overview' };

/* Zenstra AI · Deep Govern: the product film (tools/zenstra-film), 3D world and star from Blender. */
export const ZENSTRA = { src: '/video/zenstra-deep-govern.mp4', captions: '/video/zenstra-deep-govern.vtt', poster: '/video/zenstra-deep-govern-poster.webp', length: '2:54', label: 'Zenstra AI · Deep Govern' };

const Play = () => <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg>;

/* A film as a card: a silent loop plays while it is on screen; a click opens the full film with sound and captions. */
export function FilmCard({ film, teaser, title, sub }) {
  const box = useRef(null), vid = useRef(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const v = vid.current; if (!v) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setPaused(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !v.dataset.user) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.25 });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);
  const toggle = (e) => {
    e.stopPropagation(); const v = vid.current;
    if (v.paused) { delete v.dataset.user; v.play().catch(() => {}); setPaused(false); } else { v.dataset.user = '1'; v.pause(); setPaused(true); }
  };
  return (
    <div className="ft" ref={box}>
      <button type="button" className="ft-open" onClick={() => openFilm(0, film)} aria-label={`Watch the ${film.label} film, ${film.length}, with sound and captions`}>
        <video ref={vid} className="ft-v" src={teaser} poster={film.poster} muted loop playsInline preload="metadata" aria-hidden="true" tabIndex={-1} />
        <span className="ft-shade" aria-hidden="true" />
        <span className="ft-cta" aria-hidden="true"><span className="ft-play"><Play /></span><span><b>{title}</b><small>{sub}</small></span></span>
      </button>
      <button type="button" className="ft-pause" onClick={toggle} aria-label={paused ? 'Play the preview' : 'Pause the preview'}>{paused ? <Play /> : <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" /></svg>}</button>
    </div>
  );
}

export function openFilm(at = 0, film = FILM) {
  window.dispatchEvent(new CustomEvent('da:open-film', { detail: { at, film } }));
}

export default function FilmModal() {
  const [open, setOpen] = useState(false);
  const video = useRef(null);
  const close = useRef(null);
  const opener = useRef(null);
  const start = useRef(0);
  const [film, setFilm] = useState(FILM);

  useEffect(() => {
    const on = (e) => {
      opener.current = document.activeElement;
      start.current = e.detail?.at || 0;
      setFilm(e.detail?.film || FILM);
      setOpen(true);
    };
    window.addEventListener('da:open-film', on);
    return () => window.removeEventListener('da:open-film', on);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const v = video.current;
    if (v) {
      const go = () => { try { v.currentTime = start.current; } catch { /* not seekable yet */ } v.play().catch(() => {}); };
      if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
    }
    close.current?.focus();
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = 'hidden';
    const key = (e) => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key === 'Tab') {
        // keep focus inside the dialog: the close button and the video controls
        const f = [close.current, video.current].filter(Boolean);
        const i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      html.style.overflow = prev;
      video.current?.pause();
      opener.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  // portalled to <body> so no page stacking context (header, sheets) can sit above it
  return createPortal(
    <div className="fm" role="dialog" aria-modal="true" aria-label={film === FILM ? 'Deep Algorithms brand film' : `Deep Algorithms ${film.label}`} onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="fm-box">
        <button ref={close} type="button" className="fm-x" onClick={() => setOpen(false)} aria-label="Close the film">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </button>
        <video key={film.src} ref={video} className="fm-v" src={film.src} poster={film.poster} controls playsInline preload="metadata">
          <track kind="captions" src={film.captions} srcLang="en" label="English" default={film !== FILM} />
        </video>
      </div>
    </div>,
    document.body,
  );
}
