// Floor map rules: what each table needs right now.
import { paymentDisplay } from './orderRules'
import type { ServiceRequest, StaffOrder } from './types'

export type TableState = 'help' | 'ready' | 'bill' | 'cooking' | 'ordered' | 'eating' | 'free'

/** A table counts as "eating" for this long after its food was served. */
const EATING_MINUTES = 45

/** Works out what a table needs right now from its orders and open calls. */
export function tableState(orders: StaffOrder[], calls: ServiceRequest[], now: number): TableState {
  if (calls.some((c) => c.kind !== 'bill')) return 'help'
  const live = orders.filter((o) => o.status !== 'cancelled')
  if (live.some((o) => o.status === 'ready')) return 'ready'
  const unpaidDone = live.some((o) => o.status === 'completed' && o.payment_status === 'unpaid')
  const verifying = live.some((o) => paymentDisplay(o) === 'upi_verifying')
  if (calls.some((c) => c.kind === 'bill') || unpaidDone || verifying) return 'bill'
  if (live.some((o) => o.status === 'preparing')) return 'cooking'
  if (live.some((o) => o.status === 'placed')) return 'ordered'
  if (live.some((o) => o.status === 'completed' && o.completed_at && now - Date.parse(o.completed_at) < EATING_MINUTES * 60000)) return 'eating'
  return 'free'
}
