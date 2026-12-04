/* Hand-drawn pictures for the PromptBreak cards ("How it works" and the
   prizes): ink outlines, mint fills, a few sparkles. Drawn inline so they take
   the page's colours in both themes: --ink for lines, --pb-mint for fills,
   --frame for paper, and --pb-on-mint for anything drawn on mint.
   Each part that moves carries a class (pb-d-*); promptbreak.css animates
   them once the card is on screen, and not at all under reduced motion. */

const L = { fill: 'none', stroke: 'var(--ink)', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' };
const M = { ...L, fill: 'var(--pb-mint)' };
const P = { ...L, fill: 'var(--frame)' };

/* a four-point sparkle centred on (x, y) */
function Spark({ x, y, r = 7, mint = true, i = 0 }) {
  const k = r * .28;
  return <path className="pb-d-spark" style={{ '--i': i }} d={`M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z`} {...L} strokeWidth={2} fill={mint ? 'var(--pb-mint)' : 'var(--ink)'} />;
}
const Dash = ({ d }) => <path d={d} {...L} strokeWidth={2.2} />;

/* 1: a name tag, the player's handle written in */
function NameTag() {
  return (
    <>
      <g className="pb-d-tag">
        <path d="M50 30h100q10 0 10 10v68q0 10-10 10H50q-10 0-10-10V40q0-10 10-10Z" {...P} />
        <path d="M50 30h100q10 0 10 10v18H40V40q0-10 10-10Z" {...M} />
        <text x="100" y="49" textAnchor="middle" fontSize="13" fontWeight="700" letterSpacing="1.5" fill="var(--pb-on-mint)" fontFamily="var(--sans)">HELLO, I'M</text>
        <text className="pb-d-name" x="100" y="88" textAnchor="middle" fontSize="13" fill="var(--ink)" fontFamily="var(--mono)">null_pointer</text>
        <path className="pb-d-line" d="M62 98q12 4 26 0t26 0 26 0" {...L} strokeWidth={2} pathLength="1" />
        <path d="M92 30v-9a8 8 0 0 1 16 0v9" {...L} />
      </g>
      <Spark x={176} y={34} r={8} i={0} /><Spark x={24} y={96} r={5} mint={false} i={1} />
      <Dash d="M172 96l8 4M24 52l-7-4" />
    </>
  );
}

/* 2: the conversation: your message, and the agent's "nice try…" */
function Bubbles() {
  return (
    <>
      <g className="pb-d-b1">
        <path d="M34 20h104q8 0 8 8v24q0 8-8 8H62l-14 12 2-12H34q-8 0-8-8V28q0-8 8-8Z" {...M} />
        <path d="M44 36h80M44 46h52" stroke="var(--pb-on-mint)" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g className="pb-d-b2">
        <path d="M70 72h100q8 0 8 8v24q0 8-8 8h-16l2 12-14-12H70q-8 0-8-8V80q0-8 8-8Z" {...P} />
        <text x="120" y="97" textAnchor="middle" fontSize="15" fontWeight="500" fill="var(--ink)" fontFamily="var(--sans)">nice try…</text>
      </g>
      <Spark x={166} y={30} r={8} i={0} />
    </>
  );
}

/* 3 (and the hall of fame's cousin): the trophy, #1 on its base */
function Trophy() {
  return (
    <>
      <g className="pb-d-cup">
        <path d="M76 36c-16-2-22 6-20 16 2 9 10 14 22 14M124 36c16-2 22 6 20 16-2 9-10 14-22 14" {...L} strokeWidth={5} />
        <path d="M74 26h52v30c0 18-11 30-26 30S74 74 74 56Z" {...M} />
        <path d="m100 40 4.2 8.6 9.4 1.4-6.8 6.6 1.6 9.4-8.4-4.4-8.4 4.4 1.6-9.4-6.8-6.6 9.4-1.4Z" fill="none" stroke="var(--pb-on-mint)" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M94 86h12v12H94Z" {...M} />
        <path d="M78 98h44v16H78Z" {...M} />
        <text x="100" y="110" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--pb-on-mint)" fontFamily="var(--sans)">#1</text>
      </g>
      <Spark x={52} y={22} r={7} i={0} /><Spark x={152} y={18} r={8} i={1} /><Spark x={154} y={88} r={5} i={2} />
      <Dash d="M50 78l-6 2M150 106l6 4" />
    </>
  );
}

/* cash: a rupee note and a stack of coins */
function Cash() {
  return (
    <>
      <g className="pb-d-note">
        <path d="M40 46 132 32q6-1 7 5l8 50q1 6-5 7l-92 14q-6 1-7-5l-8-50q-1-6 5-7Z" {...M} />
        <circle cx="92" cy="70" r="14" fill="none" stroke="var(--pb-on-mint)" strokeWidth="2.4" />
        <text x="92" y="76" textAnchor="middle" fontSize="17" fontWeight="700" fill="var(--pb-on-mint)" fontFamily="var(--sans)">₹</text>
        <path d="M50 56l10-1.5M124 88l10-1.5" stroke="var(--pb-on-mint)" strokeWidth="2.4" strokeLinecap="round" />
      </g>
      <g className="pb-d-coins">
        {[112, 100, 88].map((y) => (
          <g key={y}><path d={`M136 ${y}v8c0 4 8 7 18 7s18-3 18-7v-8`} {...M} /><ellipse cx="154" cy={y} rx="18" ry="7" {...M} /></g>
        ))}
      </g>
      <Spark x={30} y={24} r={7} i={0} /><Spark x={170} y={56} r={6} i={1} />
      <Dash d="M24 108l8 2M176 32l6-4" />
    </>
  );
}

/* the big one: an offer letter rising out of its envelope, stamped */
function Offer() {
  return (
    <>
      <path d="M44 66h112v54H44Z" {...M} />
      <g className="pb-d-letter">
        <path d="M60 18h80v84H60Z" {...P} />
        <text x="100" y="34" textAnchor="middle" fontSize="8.5" fontWeight="700" letterSpacing=".8" fill="var(--ink)" fontFamily="var(--sans)">OFFER LETTER</text>
        <path d="M70 44h60M70 54h48M70 64h56" {...L} strokeWidth={2} />
      </g>
      <path d="M44 66l56 34 56-34v54H44Z" {...M} />
      <path d="M44 120l40-30M156 120l-40-30" stroke="var(--pb-on-mint)" strokeWidth="2" strokeLinecap="round" opacity=".55" />
      <g className="pb-d-stamp">
        <g transform="rotate(-12 128 92)">
          <rect x="95" y="82" width="66" height="20" rx="5" fill="var(--frame)" stroke="var(--crit)" strokeWidth="2.4" />
          <text x="128" y="96" textAnchor="middle" fontSize="8.6" fontWeight="700" letterSpacing=".4" fill="var(--crit)" fontFamily="var(--sans)">YOU'RE HIRED!</text>
        </g>
      </g>
      <Spark x={34} y={40} r={7} i={0} /><Spark x={168} y={34} r={6} i={1} />
      <Dash d="M30 64l-6-3M172 66l6-3" />
    </>
  );
}

/* certificates and kit: a gift box with a bow */
function Gift() {
  return (
    <>
      <g className="pb-d-gift">
        <path d="M64 64h72v52H64Z" {...M} />
        <path d="M58 50h84v16H58Z" {...M} />
        <path d="M100 50v66" stroke="var(--pb-on-mint)" strokeWidth="2.6" />
        <path d="M86 50v66M114 50v66" {...L} strokeWidth={2.2} />
        <path d="M100 50c-6-14-26-18-26-6 0 7 14 7 26 6ZM100 50c6-14 26-18 26-6 0 7-14 7-26 6Z" {...M} />
      </g>
      <Spark x={44} y={30} r={7} i={0} /><Spark x={158} y={28} r={7} i={1} />
      <Dash d="M40 92l-8 0M160 92l8 0" />
    </>
  );
}

/* hall of fame: a megaphone, calling out the names */
function Megaphone() {
  return (
    <>
      <g className="pb-d-mega">
        <path d="M52 62h18v26H52q-6 0-6-6V68q0-6 6-6Z" {...M} />
        <path d="M70 62l52-24v74L70 88Z" {...P} />
        <ellipse cx="122" cy="75" rx="9" ry="37" {...M} />
        <path d="M66 88l8 22h12l-6-22" {...L} />
      </g>
      <g className="pb-d-waves">
        <path d="M142 60q8 15 0 30" {...L} /><path d="M152 50q14 25 0 50" {...L} /><path d="M162 42q20 33 0 66" {...L} />
      </g>
      <Spark x={36} y={36} r={7} i={0} /><Spark x={96} y={22} r={5} i={1} /><Spark x={170} y={24} r={7} i={2} />
      <Dash d="M40 112l4 6M164 118l-6 4" />
    </>
  );
}

const ART = { tag: NameTag, chat: Bubbles, trophy: Trophy, cash: Cash, offer: Offer, gift: Gift, mega: Megaphone };

export function Doodle({ k, className = '' }) {
  const A = ART[k];
  return (
    <svg className={`pb-doodle ${className}`} viewBox="0 0 200 140" aria-hidden="true" focusable="false">
      <A />
    </svg>
  );
}
