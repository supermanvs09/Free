import { useId, useState } from 'react';
import { cx } from './ui.jsx';

/* Feature cards that work (ruul): instead of three paragraphs, three small
   controls a buyer can try — a switch, a threshold slider and an alert with
   its actions — each showing what our product would do. */
export function ControlCards({ id, title, lead, toggle, slider, alert, className }) {
  const uid = useId();
  const [on, setOn] = useState(true);
  const [v, setV] = useState(slider.init);
  const [act, setAct] = useState(null);
  return (
    <section className={cx('e-sec', className)} aria-labelledby={id}>
      <div className="e-wrap">
        <h2 id={id} className="e-h2" style={{ maxWidth: '20ch' }}>{title}</h2>
        {lead && <p className="e-lead" style={{ marginTop: 20, maxWidth: 680 }}>{lead}</p>}
        <div className="cc">
          <div className="cc-card">
            <h3 className="cc-h">{toggle.h}</h3>
            <p className="cc-p">{toggle.p}</p>
            <div className="cc-ctl">
              <span id={`${uid}-t`}>{toggle.label}</span>
              <button type="button" role="switch" aria-checked={on} aria-labelledby={`${uid}-t`} className="cc-sw" onClick={() => setOn(!on)}><i /></button>
            </div>
            <p className={cx('cc-out', on ? 'ok' : 'bad')} aria-live="polite">{on ? toggle.on : toggle.off}</p>
          </div>
          <div className="cc-card">
            <h3 className="cc-h">{slider.h}</h3>
            <p className="cc-p">{slider.p}</p>
            <div className="cc-ctl col">
              <label htmlFor={`${uid}-s`}>{slider.label}<b className="num">{v}{slider.unit || ''}</b></label>
              <input id={`${uid}-s`} type="range" min={slider.min} max={slider.max} step={slider.step || 1} value={v} onChange={(e) => setV(+e.target.value)} className="cc-range" style={{ '--p': `${((v - slider.min) / (slider.max - slider.min)) * 100}%` }} />
            </div>
            <p className="cc-out" aria-live="polite">{slider.read(v)}</p>
          </div>
          <div className="cc-card">
            <h3 className="cc-h">{alert.h}</h3>
            <p className="cc-p">{alert.p}</p>
            <div className={cx('cc-alert', act != null && 'done')}>
              <span className="cc-dot" aria-hidden="true" />
              <span><b>{alert.who}</b><small>{alert.what}</small></span>
            </div>
            <div className="cc-acts" role="group" aria-label={`Actions for ${alert.who}`}>
              {alert.actions.map(([l], i) => <button key={l} type="button" aria-pressed={act === i} onClick={() => setAct(i)} className={cx('cc-btn', i === 0 && 'pri')}>{l}</button>)}
            </div>
            <p className="cc-out" aria-live="polite">{act == null ? 'Choose an action to see what happens.' : alert.actions[act][1]}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
