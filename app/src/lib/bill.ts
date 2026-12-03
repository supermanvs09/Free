// "Your bill" rules shared by the guest order page (and tests).
import type { Translate } from '../i18n'
import { money, orderCode } from './format'
import type { CustomerOrder } from './types'

export const tipFor = (total: number, percent: number) => Math.round((total * percent) / 100)

/** Whether the guest can still change the tip and how they pay (same rule as the database). */
export function billEditable(o: Pick<CustomerOrder, 'status' | 'payment_status' | 'customer_reported_paid_at'>) {
  return o.status !== 'cancelled' && o.payment_status === 'unpaid' && !o.customer_reported_paid_at
}

export function receiptText(t: Translate, o: CustomerOrder, cafe: string) {
  const method = t(o.payment_method === 'upi' ? 'bill.upi' : o.payment_method === 'card' ? 'bill.card' : 'bill.cash')
  const tip = o.tip ?? 0
  const lines = [
    `*${t('receipt.heading', { cafe, code: orderCode(o.order_no) })}*`,
    o.table_label ? t('receipt.table', { table: o.table_label }) : null,
    new Date(o.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }),
    '',
    ...o.items.map((l) => `${l.quantity}× ${l.name}${l.addons.length ? ` (+ ${l.addons.map((a) => a.name).join(', ')})` : ''} — ${money(l.line_total)}`),
    '',
    `${t('receipt.items')}: ${money(o.total)}`,
    tip ? `${t('receipt.tip')}: ${money(tip)}` : null,
    `*${t('receipt.total')}: ${money(o.total + tip)}*`,
    o.payment_status === 'paid' ? t('receipt.paid', { method }) : t('receipt.due', { method }),
    '',
    t('receipt.thanks'),
  ]
  return lines.filter((l) => l !== null).join('\n')
}
