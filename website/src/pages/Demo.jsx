import { Seo } from '../lib/head.jsx';
import ProductMark from '../components/ProductMark.jsx';
import { Breadcrumb, Reveal, TickList } from '../components/ui.jsx';
import { FormTrust, LogoMarquee } from '../components/blocks.jsx';
import { Field, Honeypot, SubmitRow, Sent, useLeadForm } from '../components/Form.jsx';
import { OPTIONS, MARK, validate, toPayload } from '../data/demo.js';

export default function Demo() {
  const { values, errors, status, bind, onSubmit } = useLeadForm({ name: '', company: '', product: '', email: '', mobile: '' }, validate, toPayload);
  const pick = OPTIONS.find((o) => o[0] === values.product) || OPTIONS[0];
  return (
    <>
      <Seo title="Book a Demo" path="/request-demo" crumbs={[{ name: 'Book a demo', path: '/request-demo' }]}
        description="See Deep Algorithms on your own environment. Book a 30-minute live demo of Zenstra AI, adapID AI or ICMS." />
      <section className="stage band-brand hero-under relative overflow-hidden">
        <div className="wrap relative grid grid-cols-1 gap-12 pb-20 pt-10 md:pt-14 lg:grid-cols-[1fr_1.05fr] lg:gap-20">
          <div>
            <Breadcrumb items={[{ name: 'Book a demo' }]} className="rise" />
            <p className="eyebrow rise mt-8">30 minutes · live · your environment</p>
            <h1 className="t-h1 rise mt-6" style={{ '--d': '80ms' }}>See it on your own identities.</h1>
            <p className="t-lead rise mt-5 max-w-[520px]" style={{ '--d': '160ms' }}>Tell us a little about your team and an engineer will set up a session around the risks you care about.</p>
            <div className="rise card mt-10 p-6 md:p-7" style={{ '--d': '240ms' }} aria-live="polite">
              <div className="flex items-center gap-3">
                {MARK[pick[0]] ? <ProductMark key={pick[0]} p={MARK[pick[0]]} size={40} className="fadein" /> : <span className="flex -space-x-2">{['zenstra', 'adapid', 'icms'].map((k) => <ProductMark key={k} p={k} size={30} />)}</span>}
                <span>
                  <span className="block text-[12.5px] font-semibold text-cyan-2">Your session will cover</span>
                  <span className="mt-0.5 block text-[16px] text-ink-3">{pick[1]}</span>
                </span>
              </div>
              <TickList key={pick[0]} items={pick[2]} delay={values.product ? 0 : 500} className="mt-5 space-y-3" />
            </div>
            {/* the 30 minutes, as three big numbered steps */}
            <ol className="rise dm-steps mt-10" style={{ '--d': '300ms' }} aria-label="The 30-minute agenda">
              {[['0–5 min', 'Your risks', 'What worries you most, in your words'], ['5–20 min', 'Live, on your stack', 'The product on identities like yours'], ['20–30 min', 'A plan', 'A first deployment, sized and scoped']].map(([t, h, p], i) => (
                <li key={t} className="dm-step">
                  <span className="dm-n num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                  <span className="dm-t">
                    <span className="mono dm-time">{t}</span>
                    <span className="dm-h">{h}</span>
                    <span className="dm-p">{p}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <Reveal className="tone-l glass relative self-start rounded-[28px] p-6 shadow-[0_40px_100px_-40px_rgba(0,0,0,.6)] md:p-10">
            {status === 'sent' ? <Sent title="Thank you" body="Your request is in. We will reply within one business day to confirm a time." /> : (
              <form noValidate onSubmit={onSubmit} className="space-y-5">
                <Honeypot />
                <div className="grid gap-5 md:grid-cols-2">
                  <Field label="Full name" name="name" autoComplete="name" required error={errors.name} {...bind('name')} />
                  <Field label="Company" name="company" autoComplete="organization" required error={errors.company} {...bind('company')} />
                </div>
                <Field label="Product of interest" name="product" as="select" required error={errors.product} {...bind('product')}>
                  <option value="" disabled>Select a product</option>
                  {OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </Field>
                <Field label="Work email" name="email" type="email" autoComplete="email" required error={errors.email} {...bind('email')} />
                <Field label="Mobile number" name="mobile" type="tel" autoComplete="tel" required error={errors.mobile} {...bind('mobile')} />
                <SubmitRow status={status} label="Book my demo" />
                <p className="text-[14px] text-ink-3">By submitting, you agree to our <a href="/privacy-policy" className="underline underline-offset-2 hover:text-ink">privacy policy</a>. We use your details only to arrange the demo.</p>
              </form>
            )}
            <FormTrust />
          </Reveal>
        </div>
      </section>
      <LogoMarquee />
      <div className="h-10" />
    </>
  );
}
