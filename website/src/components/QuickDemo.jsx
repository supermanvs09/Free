import { useEffect, useRef, useState } from 'react';
import { Field, Honeypot, SubmitRow, Sent, useLeadForm } from './Form.jsx';
import { OPTIONS, validate, toPayload } from '../data/demo.js';
import { cx } from './ui.jsx';

/* "Book a demo" opened where the reader already is: two short steps
   (who you are, then what to show you) instead of a trip to another page.
   Only on wide screens; on a phone the button goes to the Demo page, where
   the form has the whole screen. Same endpoint and checks as the Demo page. */
const FIRST = ['name', 'email', 'company'];

export function QuickDemo({ onClose }) {
  const [step, setStep] = useState(1);
  const form = useLeadForm({ name: '', company: '', product: '', email: '', mobile: '' }, (v) => {
    const e = validate(v);
    if (step === 1) Object.keys(e).forEach((k) => { if (!FIRST.includes(k)) delete e[k]; });
    return e;
  }, toPayload);
  const { errors, status, bind, onSubmit } = form;
  const box = useRef(null);
  useEffect(() => { box.current?.querySelector('input')?.focus(); }, [step]);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const submit = (e) => {
    if (step === 2) return onSubmit(e);
    e.preventDefault();
    const errs = validate(form.values);
    const first = FIRST.find((k) => errs[k]);
    if (first) { onSubmit(e); return undefined; } // shows the step-one errors and focuses the first
    setStep(2);
    return undefined;
  };

  return (
    <div ref={box} className="qd tone-l" role="region" aria-label="Book a demo">
      {status === 'sent' ? <Sent title="Thank you" body="Your request is in. We will reply within one business day to confirm a time." /> : (
        <form noValidate onSubmit={submit} className="qd-form">
          <Honeypot />
          <div className="qd-top">
            <ol className="qd-steps" aria-label="Steps">
              <li className={cx(step === 1 && 'on', step > 1 && 'done')} aria-current={step === 1 ? 'step' : undefined}><span className="num">01</span>About you</li>
              <li className={cx(step === 2 && 'on')} aria-current={step === 2 ? 'step' : undefined}><span className="num">02</span>What to show you</li>
            </ol>
            <button type="button" className="qd-x" onClick={onClose} aria-label="Close the form">×</button>
          </div>
          {step === 1 ? (
            <div className="qd-grid" key="s1">
              <Field label="Full name" name="name" autoComplete="name" required error={errors.name} {...bind('name')} />
              <Field label="Work email" name="email" type="email" autoComplete="email" required error={errors.email} {...bind('email')} />
              <Field label="Company" name="company" autoComplete="organization" required error={errors.company} {...bind('company')} />
            </div>
          ) : (
            <div className="qd-grid two" key="s2">
              <Field label="Product of interest" name="product" as="select" required error={errors.product} {...bind('product')}>
                <option value="" disabled>Select a product</option>
                {OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Field>
              <Field label="Mobile number" name="mobile" type="tel" autoComplete="tel" required error={errors.mobile} {...bind('mobile')} />
            </div>
          )}
          <div className="qd-act">
            {step === 2 && <button type="button" className="qd-back" onClick={() => setStep(1)}>← Back</button>}
            {step === 1 ? <button type="submit" className="dx-btn solid">Next</button> : <div className="qd-send"><SubmitRow status={status} label="Book my demo" /></div>}
          </div>
          <p className="qd-note">30 minutes, live, on your own environment. We use your details only to arrange the demo. <a href="/privacy-policy">Privacy policy</a></p>
        </form>
      )}
    </div>
  );
}
