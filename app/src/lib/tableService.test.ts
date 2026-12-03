import { describe, expect, it } from 'vitest'
import { translate } from '../i18n'
import { billEditable, receiptText, tipFor } from './bill'
import { tableState } from './floor'
import { summarize } from './reports'
import type { CustomerOrder, ServiceRequest, StaffOrder } from './types'

const base = {
  id: 'o1', order_no: 1042, customer_name: 'Riya', table_label: 'T5', status: 'placed', payment_method: 'cash', payment_status: 'unpaid',
  customer_reported_paid_at: null, total: 218, tip: 0, item_count: 2, cancel_reason: null, cancelled_by: null, scheduled_for: null,
  created_at: '2026-10-10T06:00:00Z', updated_at: '2026-10-10T06:00:00Z', preparing_at: null, ready_at: null, completed_at: null,
  cancelled_at: null, paid_at: null,
  items: [{ name: 'Iced Latte', base_price: 109, addons: [], unit_price: 109, quantity: 2, line_total: 218, note: null }],
} as const

const staffOrder = (p: Partial<StaffOrder>): StaffOrder => ({ ...base, customer_phone: '9876543210', payment_reference: null, ...p } as StaffOrder)
const call = (kind: ServiceRequest['kind']): ServiceRequest => ({ id: kind, table_label: 'T5', kind, created_at: '2026-10-10T06:00:00Z', resolved_at: null })

describe('your bill', () => {
  it('rounds tips to whole rupees', () => {
    expect([0, 5, 10, 15].map((p) => tipFor(218, p))).toEqual([0, 11, 22, 33])
  })
  it('can be changed only while unpaid and not claimed', () => {
    expect(billEditable({ status: 'ready', payment_status: 'unpaid', customer_reported_paid_at: null })).toBe(true)
    expect(billEditable({ status: 'ready', payment_status: 'paid', customer_reported_paid_at: null })).toBe(false)
    expect(billEditable({ status: 'placed', payment_status: 'unpaid', customer_reported_paid_at: 'x' })).toBe(false)
    expect(billEditable({ status: 'cancelled', payment_status: 'unpaid', customer_reported_paid_at: null })).toBe(false)
  })
  it('writes a WhatsApp receipt with the tip and how it was paid', () => {
    const t = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate('en', k, v)
    const text = receiptText(t, { ...base, tip: 22, payment_method: 'card', payment_status: 'paid', phone_last4: '3210', track_key: 'k', feedback: null } as unknown as CustomerOrder, 'Neelaryan')
    expect(text).toContain('*Neelaryan · Receipt NL-1042*')
    expect(text).toContain('2× Iced Latte — ₹218')
    expect(text).toContain('Tip: ₹22')
    expect(text).toContain('*Total: ₹240*')
    expect(text).toContain('Paid by Card')
  })
})

describe('floor map', () => {
  const now = Date.parse('2026-10-10T06:20:00Z')
  it('puts help first, then food to serve, then the bill', () => {
    expect(tableState([staffOrder({ status: 'preparing' })], [call('water')], now)).toBe('help')
    expect(tableState([staffOrder({ status: 'ready' })], [call('bill')], now)).toBe('ready')
    expect(tableState([staffOrder({ status: 'preparing' })], [call('bill')], now)).toBe('bill')
    expect(tableState([staffOrder({ status: 'completed', completed_at: '2026-10-10T06:10:00Z' })], [], now)).toBe('bill') // served, not paid
  })
  it('follows the order through cooking and eating, then frees the table', () => {
    expect(tableState([staffOrder({ status: 'placed' })], [], now)).toBe('ordered')
    expect(tableState([staffOrder({ status: 'preparing' })], [], now)).toBe('cooking')
    const served = staffOrder({ status: 'completed', payment_status: 'paid', completed_at: '2026-10-10T06:10:00Z' })
    expect(tableState([served], [], now)).toBe('eating')
    expect(tableState([served], [], now + 60 * 60000)).toBe('free')
    expect(tableState([staffOrder({ status: 'cancelled' })], [], now)).toBe('free')
  })
})

describe('reports with card and tips', () => {
  it('keeps tips out of sales and reconciles card', () => {
    const s = summarize(
      [
        staffOrder({ status: 'completed', payment_method: 'card', payment_status: 'paid', total: 100, tip: 10 }),
        staffOrder({ status: 'ready', payment_method: 'card', total: 50 }),
        staffOrder({ status: 'completed', payment_method: 'cash', payment_status: 'paid', total: 40, tip: 5 }),
      ],
      '2026-10-10',
      '2026-10-10',
    )
    expect(s.sales).toBe(190)
    expect([s.card_collected, s.outstanding_card, s.cash_collected, s.tips_collected]).toEqual([100, 50, 40, 15])
    expect(s.cash_collected + s.upi_confirmed + s.card_collected + s.outstanding_cash + s.outstanding_upi + s.outstanding_card).toBe(s.sales)
  })
})
