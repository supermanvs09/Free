import { useId } from 'react';

/* A small line that falls and turns from red to green as it draws (giga),
   for a hero chip. It is an illustration of direction, labelled as such;
   reduced motion shows it already drawn. */
const D = 'M4 14 C 30 10, 46 22, 66 18 S 96 30, 112 40 S 146 62, 170 66 S 206 70, 236 72';

export function FallLine({ label, from, to, note = 'Illustrative' }) {
  const id = useId();
  return (
    <div className="fl" role="img" aria-label={`${label}: falling from ${from} to ${to}. ${note}.`}>
      <div className="fl-top"><span>{label}</span><em>{note}</em></div>
      <svg viewBox="0 0 240 80" className="fl-svg" aria-hidden="true">
        <defs><linearGradient id={`${id}g`} x1="0" x2="1"><stop offset="0" stopColor="#dc2626" /><stop offset=".45" stopColor="#f59e0b" /><stop offset="1" stopColor="#16a34a" /></linearGradient></defs>
        <path d={D} pathLength="1" className="fl-path" stroke={`url(#${id}g)`} />
        <circle cx="236" cy="72" r="4" className="fl-end" />
      </svg>
      <div className="fl-ends"><b className="bad">{from}</b><b className="ok">{to}</b></div>
    </div>
  );
}
