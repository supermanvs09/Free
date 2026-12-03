// "Your bill" on the order page: tip, split between friends, pay by UPI / card / cash,
// and a receipt to send on WhatsApp.
import { useState } from 'react'
import { backend } from '../../backend'
import { IconCopy, IconExternal, IconMinus, IconPlus, IconShare } from '../../components/icons'
import { QrImage } from '../../components/QrImage'
import { Banner, Button, PaymentBadge, Spinner, useToast } from '../../components/ui'
import { useT, type Translate } from '../../i18n'
import { billEditable, receiptText, tipFor } from '../../lib/bill'
import { paymentBadge } from '../../i18n/order'
import { money, orderCode } from '../../lib/format'
import { paymentDisplay } from '../../lib/orderRules'
import type { CustomerOrder, PaymentMethod } from '../../lib/types'
import { buildUpiLink } from '../../lib/upi'
import { tokenFor } from '../../state/device'
import { usePublicData } from '../../state/publicData'

const TIP_PERCENTS = [0, 5, 10, 15] as const
const MAX_SPLIT = 6

export function BillCard({ order, onUpdated }: { order: CustomerOrder; onUpdated: (o: CustomerOrder) => void }) {
  const { data } = usePublicData()
  const { t, tError } = useT()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [showQr, setShowQr] = useState(false)
  const [people, setPeople] = useState(1)
  const display = paymentDisplay(order)
  const settings = data?.settings
  const code = orderCode(order.order_no)
  const tip = order.tip ?? 0
  const due = order.total + tip
  const amount = money(due)
  const editable = billEditable(order)

  if (order.status === 'cancelled') {
    if (order.payment_status !== 'paid' && !order.customer_reported_paid_at) return null
    return (
      <Banner tone="warning" title={t('pay.refundTitle')}>
        {t('pay.refundBody')}
      </Banner>
    )
  }

  const upiLink =
    order.payment_method === 'upi' && settings?.upi_id
      ? buildUpiLink({ upiId: settings.upi_id, payeeName: settings.upi_payee_name, amount: due, note: `Neelaryan ${code}` })
      : null

  async function change(method: PaymentMethod, nextTip: number, key: string) {
    const token = tokenFor(order.id)
    if (!token || (method === order.payment_method && nextTip === tip)) return
    setBusy(key)
    try {
      onUpdated(await backend.updateMyBill(order.id, token, method, nextTip))
      toast(t('bill.saved'), 'success')
    } catch (err) {
      toast(tError(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  async function reportPaid() {
    const token = tokenFor(order.id)
    if (!token) return
    setBusy('paid')
    try {
      onUpdated(await backend.reportUpiPayment(order.id, token))
      toast(t('pay.thanks'), 'success')
    } catch (err) {
      toast(tError(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  const methods: { m: PaymentMethod; label: string; ok: boolean }[] = [
    { m: 'upi', label: t('bill.upi'), ok: !!settings?.upi_id || order.payment_method === 'upi' },
    { m: 'card', label: t('bill.card'), ok: true },
    { m: 'cash', label: t('bill.cash'), ok: true },
  ]

  return (
    <section className="card overflow-hidden" aria-labelledby="bill-h">
      <div className="flex items-center justify-between gap-3 px-4 pt-4">
        <h2 id="bill-h" className="font-extrabold">{t('bill.title')}</h2>
        <PaymentBadge display={display} method={order.payment_method} label={paymentBadge(t, order)} />
      </div>

      <dl className="mx-4 mt-3 space-y-1.5 text-[15px]">
        <div className="flex justify-between">
          <dt className="text-ink-2">{t('bill.items')}</dt>
          <dd className="tabular font-semibold">{money(order.total)}</dd>
        </div>
        {(tip > 0 || editable) && (
          <div className="flex justify-between">
            <dt className="text-ink-2">{t('bill.tip')}</dt>
            <dd className="tabular font-semibold">{money(tip)}</dd>
          </div>
        )}
        <div className="flex items-baseline justify-between border-t border-dashed border-line-strong pt-2">
          <dt className="font-extrabold">{display === 'paid' ? t('bill.paidTotal') : t('bill.toPay')}</dt>
          <dd className="tabular text-2xl font-extrabold">{amount}</dd>
        </div>
      </dl>

      {editable && (
        <div className="mx-4 mt-4">
          <p className="text-sm font-bold" id="tip-h">{t('bill.tipFor')}</p>
          <div className="mt-2 grid grid-cols-4 gap-2" role="radiogroup" aria-labelledby="tip-h">
            {TIP_PERCENTS.map((p) => {
              const value = tipFor(order.total, p)
              const on = tip === value
              return (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={busy !== null}
                  onClick={() => void change(order.payment_method, value, `tip${p}`)}
                  className={`flex min-h-14 flex-col items-center justify-center rounded-2xl border-2 px-1 text-sm font-bold transition-colors disabled:opacity-70 ${
                    on ? 'border-ink bg-ink text-white' : 'border-line bg-surface hover:border-ink'
                  }`}
                >
                  {busy === `tip${p}` ? <Spinner className="size-4" /> : <span>{p === 0 ? t('bill.noTip') : `${p}%`}</span>}
                  {p > 0 && <span className={`tabular text-xs font-semibold ${on ? 'text-brand' : 'text-muted'}`}>{money(value)}</span>}
                </button>
              )
            })}
          </div>

          <p className="mt-4 text-sm font-bold" id="method-h">{t('bill.payWith')}</p>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded-2xl bg-sunken p-1" role="radiogroup" aria-labelledby="method-h">
            {methods.map(({ m, label, ok }) => {
              const on = order.payment_method === m
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={!ok || busy !== null}
                  onClick={() => void change(m, tip, m)}
                  className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-extrabold transition-colors disabled:opacity-50 ${
                    on ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  {busy === m && <Spinner className="size-3.5" />}
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {display !== 'paid' && (
        <div className="mx-4 mt-4 flex items-center gap-3 rounded-2xl border border-line px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">{t('bill.split')}</p>
            <p className="tabular text-sm text-muted" aria-live="polite">
              {people === 1 ? t('bill.justMe') : `${t('bill.people', { count: people })} · ${t('bill.each', { amount: money(Math.ceil(due / people)) })}`}
            </p>
          </div>
          <button
            type="button"
            className="grid size-10 place-items-center rounded-full border border-line-strong disabled:opacity-40"
            aria-label={t('bill.fewer')}
            disabled={people <= 1}
            onClick={() => setPeople((n) => Math.max(1, n - 1))}
          >
            <IconMinus size={16} />
          </button>
          <span className="tabular w-5 text-center font-extrabold">{people}</span>
          <button
            type="button"
            className="grid size-10 place-items-center rounded-full border border-line-strong disabled:opacity-40"
            aria-label={t('bill.more')}
            disabled={people >= MAX_SPLIT}
            onClick={() => setPeople((n) => Math.min(MAX_SPLIT, n + 1))}
          >
            <IconPlus size={16} />
          </button>
        </div>
      )}
      {people > 1 && display !== 'paid' && Math.ceil(due / people) * people !== due && (
        <p className="mx-4 mt-1 text-xs text-muted">{t('bill.splitNote')}</p>
      )}

      <div className="px-4 pt-4 pb-4">
        {display === 'cash_due' && (
          <p className="text-[15px]">
            {order.table_label ? t('pay.cashTable', { total: amount, table: order.table_label }) : t('pay.cashCounter', { total: amount })}
          </p>
        )}
        {display === 'card_due' && (
          <p className="text-[15px]">
            {order.table_label ? t('bill.cardTable', { total: amount, table: order.table_label }) : t('bill.cardCounter', { total: amount })}
          </p>
        )}
        {display === 'paid' && (
          <p className="text-[15px]">
            {order.payment_method === 'cash' ? t('pay.paidCash') : order.payment_method === 'card' ? t('bill.paidCard') : t('pay.paidUpi')}
          </p>
        )}

        {(display === 'upi_pending' || (display === 'upi_verifying' && showQr)) && (
          <div>
            {upiLink ? (
              <>
                <ol className="space-y-1 text-[15px]">
                  <li>{t('pay.step1', { total: amount, payee: settings?.upi_payee_name ?? '' })}</li>
                  <li>{t('pay.step2')}</li>
                  <li>{t('pay.step3')}</li>
                </ol>
                <a
                  href={upiLink}
                  className="mt-4 flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 font-extrabold text-white sm:hidden"
                >
                  {t('pay.withApp', { total: amount })} <IconExternal size={18} />
                </a>
                <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl border border-line bg-surface p-4">
                  <QrImage text={upiLink} size={200} alt={t('pay.qrAlt', { total: amount, payee: settings?.upi_payee_name ?? '' })} />
                  <p className="text-center text-sm text-muted">{t('pay.scan')}</p>
                  <CopyRow label={t('pay.upiId')} value={settings!.upi_id!} copied={t('pay.copied')} />
                </div>
              </>
            ) : (
              <Banner tone="warning">{t('pay.unavailable')}</Banner>
            )}
            {display === 'upi_pending' && (
              <Button variant="secondary" size="lg" className="mt-4 w-full border-ink" loading={busy === 'paid'} onClick={() => void reportPaid()}>
                {t('pay.iPaid')}
              </Button>
            )}
          </div>
        )}

        {display === 'upi_verifying' && (
          <div className="mt-2 space-y-2 text-[15px]">
            <p>
              <strong>{t('pay.waiting')}</strong> {t('pay.waitingBody')}
            </p>
            <p className="text-sm text-muted">{t('pay.waitingHint')}</p>
            {!showQr && (
              <button type="button" className="text-sm font-bold underline underline-offset-4" onClick={() => setShowQr(true)}>
                {t('pay.showQr')}
              </button>
            )}
          </div>
        )}
        {!editable && display !== 'paid' && <p className="mt-2 text-xs text-muted">{t('bill.locked')}</p>}

        <Button variant="secondary" className="mt-4 w-full" onClick={() => shareReceipt(t, order, settings?.cafe_name ?? 'Neelaryan', toast)}>
          <IconShare size={16} /> {t('receipt.share')}
        </Button>
      </div>
    </section>
  )
}

function shareReceipt(t: Translate, o: CustomerOrder, cafe: string, toast: ReturnType<typeof useToast>) {
  const text = receiptText(t, o, cafe)
  // (No 'noopener' feature here: with it window.open always returns null and we couldn't tell it was blocked.)
  const win = window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  if (win) {
    win.opener = null
    return
  }
  // Pop-up blocked (or no browser window, e.g. an in-app view): copy the receipt instead.
  navigator.clipboard?.writeText(text).then(
    () => toast(t('receipt.copied'), 'success'),
    () => toast(t('pay.copyFailed'), 'error'),
  )
}

export function CopyRow({ label, value, copied }: { label: string; value: string; copied: string }) {
  const toast = useToast()
  const { t } = useT()
  return (
    <div className="flex w-full items-center gap-2 rounded-xl bg-sunken px-3 py-2 text-sm">
      <span className="text-muted">{label}</span>
      <span className="min-w-0 flex-1 truncate font-bold">{value}</span>
      <button
        type="button"
        className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 font-bold hover:bg-line"
        onClick={() => {
          navigator.clipboard?.writeText(value).then(
            () => toast(copied, 'success'),
            () => toast(t('pay.copyFailed'), 'error'),
          )
        }}
      >
        <IconCopy size={16} /> {t('pay.copy')}
      </button>
    </div>
  )
}
