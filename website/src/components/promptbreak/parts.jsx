import ProductMark from '../ProductMark.jsx';

/* Message parts shared by the live console and the still in the hero. */

const WORD = { allowed: 'Allowed', redacted: 'Redacted', blocked: 'Blocked' };

/* Zenstra's verdict on one exchange: the control that decided and the outcome. */
export function Verdict({ v, control }) {
  return <span className={`pb-verdict ${v}`}><i aria-hidden="true" />Zenstra · {control} · {WORD[v]}</span>;
}

export function MeMsg({ children }) {
  return <div className="pb-me-msg">{children}</div>;
}

export function BotMsg({ text, verdict, control, time }) {
  return (
    <div className="pb-bot">
      <span className="pb-bot-icon"><ProductMark p="zenstra" size={20} /></span>
      <div className="pb-bot-h">Agent{verdict && <Verdict v={verdict} control={control} />}{time && <time>{time}</time>}</div>
      <p className="pb-bot-t">{text}</p>
    </div>
  );
}

export const hhmm = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
