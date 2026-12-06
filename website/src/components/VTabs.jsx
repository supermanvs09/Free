import { useId, useState } from 'react';
import { Icon, cx } from './ui.jsx';

/* Vertical tabs beside one large picture (vonder, vault): the open tab shows
   its line of explanation under its name; the picture changes beside it.
   Arrow keys move between tabs. On a phone the tabs sit above the picture. */
export function VTabs({ items, label, acc = 'var(--color-adap)', className }) {
  const [on, setOn] = useState(0);
  const id = useId();
  const key = (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const n = (on + d + items.length) % items.length;
    setOn(n); document.getElementById(`${id}-t${n}`)?.focus();
  };
  const x = items[on];
  return (
    <div className={cx('vt', className)} style={{ '--acc': acc }}>
      <div role="tablist" aria-label={label} aria-orientation="vertical" className="vt-list" onKeyDown={key}>
        {items.map((t, i) => (
          <button key={t.tab} id={`${id}-t${i}`} type="button" role="tab" aria-selected={i === on} aria-controls={`${id}-p`} tabIndex={i === on ? 0 : -1} onClick={() => setOn(i)} className="vt-tab">
            <span className="vt-ic" aria-hidden="true">{t.icon && <Icon name={t.icon} size={18} />}</span>
            <span className="vt-t"><b>{t.tab}</b><span className="vt-p">{t.p}</span></span>
          </button>
        ))}
      </div>
      <div id={`${id}-p`} role="tabpanel" aria-labelledby={`${id}-t${on}`} className="vt-panel" key={on}>
        {x.node}
        {x.say && <p className="vz-say">{x.say}</p>}
      </div>
    </div>
  );
}
