// Neelaryan table service: "Your bill" (UPI / card / cash, tip), Wi-Fi details,
// and how tips and card payments show up in reports and the day's closing — against local Supabase.
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cafeDate } from '../../src/lib/format'
import { ITEM, admin, anonClient, placeOrder, setSettings, staffClient } from './helpers'

const LATTE = ITEM['Iced Latte'] // ₹109, priced by no other test file
const today = () => cafeDate(new Date())

let anon: SupabaseClient
let owner: SupabaseClient
let kitchen: SupabaseClient

beforeAll(async () => {
  anon = anonClient()
  owner = await staffClient('owner', 'Bill Owner')
  kitchen = await staffClient('kitchen', 'Bill Staff')
  await setSettings({ is_open: true, upi_id: 'demo.neelaryan@exampleupi', wifi_name: null, wifi_password: null })
})

afterAll(async () => {
  await setSettings({ wifi_name: null, wifi_password: null })
})

async function latteOrder(method: 'cash' | 'upi' | 'card' = 'cash') {
  const res = await placeOrder(anon, { p_items: [{ menu_item_id: LATTE.id, quantity: 1 }], p_payment_method: method })
  if (res.error) throw new Error(res.error.message)
  return { order: res.data as Record<string, any>, token: res.token }
}

const bill = (id: string, token: string, method: string, tip: number) =>
  anon.rpc('update_my_bill', { p_order_id: id, p_access_token: token, p_payment_method: method, p_tip: tip })

describe('your bill', () => {
  it('lets the guest switch to card and add a tip; the order total never changes', async () => {
    const { order, token } = await latteOrder('cash')
    expect(order.tip).toBe(0)
    const res = await bill(order.id, token, 'card', 11)
    expect(res.error).toBeNull()
    expect(res.data).toMatchObject({ payment_method: 'card', tip: 11, total: 109 })
    const staffView = await kitchen.from('orders').select('payment_method, tip, total').eq('id', order.id).single()
    expect(staffView.data).toEqual({ payment_method: 'card', tip: 11, total: 109 })
  })

  it('places card orders directly', async () => {
    const { order } = await latteOrder('card')
    expect(order.payment_method).toBe('card')
  })

  it('refuses bad tips and wrong tokens', async () => {
    const { order, token } = await latteOrder()
    expect((await bill(order.id, token, 'cash', -1)).error?.message).toBe('invalid_tip')
    expect((await bill(order.id, token, 'cash', 110)).error?.message).toBe('invalid_tip') // more than the total
    expect((await bill(order.id, token, 'cash', 10.5 as number)).error).not.toBeNull()
    expect((await bill(order.id, 'f'.repeat(64), 'cash', 10)).error?.message).toBe('order_not_found')
  })

  it('locks the bill once it is paid, and the payment method once UPI is claimed', async () => {
    const paid = await latteOrder()
    expect((await owner.from('orders').update({ payment_status: 'paid' }).eq('id', paid.order.id)).error).toBeNull()
    expect((await bill(paid.order.id, paid.token, 'card', 5)).error?.message).toBe('payment_locked')

    const upi = await latteOrder('upi')
    expect((await anon.rpc('report_upi_payment', { p_order_id: upi.order.id, p_access_token: upi.token })).error).toBeNull()
    expect((await bill(upi.order.id, upi.token, 'cash', 0)).error?.message).toBe('payment_locked')
    // The tip alone may still change before staff confirm the UPI payment.
    expect((await bill(upi.order.id, upi.token, 'upi', 10)).error).toBeNull()
  })

  it('refuses after cancellation', async () => {
    const { order, token } = await latteOrder()
    expect((await anon.rpc('cancel_my_order', { p_order_id: order.id, p_access_token: token })).error).toBeNull()
    expect((await bill(order.id, token, 'card', 0)).error?.message).toBe('payment_locked')
  })

  it('staff cannot edit the tip or payment method directly', async () => {
    const { order } = await latteOrder()
    expect((await owner.from('orders').update({ tip: 500 }).eq('id', order.id)).error?.code).toBe('42501')
    expect((await kitchen.from('orders').update({ payment_method: 'card' }).eq('id', order.id)).error?.code).toBe('42501')
  })
})

describe('Wi-Fi details', () => {
  it('are public to read and only the owner can change them', async () => {
    expect((await owner.from('cafe_settings').update({ wifi_name: 'Neelaryan Guest', wifi_password: 'crave-the-goodness' }).eq('id', true)).error).toBeNull()
    const s = await anon.from('cafe_settings').select('wifi_name, wifi_password').single()
    expect(s.data).toEqual({ wifi_name: 'Neelaryan Guest', wifi_password: 'crave-the-goodness' })
    const k = await kitchen.from('cafe_settings').update({ wifi_password: 'hacked' }).eq('id', true).select('id')
    expect(k.error !== null || (k.data ?? []).length === 0).toBe(true)
    expect((await anon.from('cafe_settings').select('wifi_password').single()).data?.wifi_password).toBe('crave-the-goodness')
  })
})

describe('reports with card and tips', () => {
  it('keeps tips out of sales and keeps sales = cash + UPI + card + outstanding', async () => {
    const before = (await owner.rpc('sales_summary', { p_from: today(), p_to: today() })).data as Record<string, number>
    const card = await latteOrder()
    await bill(card.order.id, card.token, 'card', 20)
    for (const status of ['preparing', 'ready']) await owner.from('orders').update({ status }).eq('id', card.order.id)
    expect((await owner.from('orders').update({ status: 'completed', payment_status: 'paid' }).eq('id', card.order.id)).error).toBeNull()
    const cash = await latteOrder()
    await bill(cash.order.id, cash.token, 'cash', 9)
    expect((await owner.from('orders').update({ payment_status: 'paid' }).eq('id', cash.order.id)).error).toBeNull()

    const s = (await owner.rpc('sales_summary', { p_from: today(), p_to: today() })).data as Record<string, number>
    expect(s.sales - before.sales).toBe(218)
    expect(s.card_collected - before.card_collected).toBe(109)
    expect(s.tips_collected - before.tips_collected).toBe(29)
    expect(s.sales).toBe(s.cash_collected + s.upi_confirmed + s.card_collected + s.outstanding_cash + s.outstanding_upi + s.outstanding_card)

    const d = (await owner.rpc('day_close_summary', { p_day: today() })).data as Record<string, number>
    expect(d.card_received).toBeGreaterThanOrEqual(129) // ₹109 + ₹20 tip, on the card machine
    expect(d.cash_tips).toBeGreaterThanOrEqual(9)
    expect(d.tips_received).toBeGreaterThanOrEqual(29)
    expect((await kitchen.rpc('sales_summary', { p_from: today(), p_to: today() })).error).not.toBeNull()
  })

  it('the audit log names card payments', async () => {
    const { order } = await latteOrder('card')
    await owner.from('orders').update({ payment_status: 'paid' }).eq('id', order.id)
    const log = await admin.from('audit_log').select('label').eq('entity', 'order').eq('entity_id', order.id)
    expect(log.data?.some((r) => /CARD/.test(r.label))).toBe(true)
  })
})
