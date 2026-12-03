// Floor map: every table at a glance (free, ordered, cooking, ready, eating, wants the
// bill, needs help) with live waiter alerts and their timers. Open to all staff.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageBody, PageHeader } from '../../components/admin'
import { IconBell, IconCheck } from '../../components/icons'
import { Button, Dialog, PaymentBadge, Spinner, StatusBadge, useToast } from '../../components/ui'
import { HELP_LABEL, useServiceRequests } from '../../hooks/useServiceRequests'
import { Chime, useStaffOrders } from '../../hooks/useStaffOrders'
import { money, orderCode, timeOfDay } from '../../lib/format'
import { tableState, type TableState } from '../../lib/floor'
import { paymentDisplay } from '../../lib/orderRules'
import type { ServiceRequest, StaffOrder } from '../../lib/types'
import { prefersReducedMotion } from '../../lib/motion'
import { usePublicData } from '../../state/publicData'
import { useStaffSession } from '../../state/staffSession'

const STATE: Record<TableState, { label: string; ring: string; dot: string; text: string }> = {
  help: { label: 'Needs help', ring: 'border-danger bg-danger text-white', dot: 'bg-danger', text: 'text-danger' },
  ready: { label: 'Food ready', ring: 'border-ready bg-ready text-white', dot: 'bg-ready', text: 'text-ready' },
  bill: { label: 'Bill', ring: 'border-brand-strong bg-brand text-ink', dot: 'bg-brand', text: 'text-brand-ink' },
  cooking: { label: 'Cooking', ring: 'border-ink bg-ink text-white', dot: 'bg-ink', text: 'text-ink' },
  ordered: { label: 'Ordered', ring: 'border-ink bg-brand-soft text-ink', dot: 'bg-brand-soft ring-1 ring-ink', text: 'text-ink' },
  eating: { label: 'Eating', ring: 'border-line-strong bg-sunken text-ink', dot: 'bg-sunken ring-1 ring-line-strong', text: 'text-ink-2' },
  free: { label: 'Free', ring: 'border-dashed border-line-strong bg-surface text-muted', dot: 'bg-surface ring-1 ring-line-strong', text: 'text-muted' },
}
const ORDER: TableState[] = ['help', 'ready', 'bill', 'cooking', 'ordered', 'eating', 'free']

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function FloorPage() {
  const toast = useToast()
  const { profile } = useStaffSession()
  const { data } = usePublicData()
  const chime = useRef(new Chime())
  const [now, setNow] = useState(() => Date.now())
  const [picked, setPicked] = useState<string | null>(null)
  const [resolving, setResolving] = useState<string | null>(null)
  const { orders } = useStaffOrders()
  const { requests, resolve } = useServiceRequests((fresh) => {
    chime.current.play()
    try {
      if (!prefersReducedMotion()) navigator.vibrate?.([120, 80, 120])
    } catch {
      /* not supported */
    }
    toast(fresh.map((r) => `Waiter alert · ${r.table_label} · ${HELP_LABEL[r.kind]}`).join(' · '), 'success')
  })

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const tables = useMemo(() => (data?.tables ?? []).filter((t) => t.is_active).map((t) => t.label), [data])
  const byTable = useMemo(() => {
    const map = new Map<string, StaffOrder[]>()
    for (const o of orders ?? []) {
      if (!o.table_label) continue
      map.set(o.table_label, [...(map.get(o.table_label) ?? []), o])
    }
    return map
  }, [orders])
  const callsFor = (label: string) => requests.filter((r) => r.table_label === label)
  const states = new Map(tables.map((label) => [label, tableState(byTable.get(label) ?? [], callsFor(label), now)]))
  const busy = [...states.values()].filter((s) => s !== 'free').length
  const live = (orders ?? []).filter((o) => o.status !== 'cancelled')
  const owner = profile?.role === 'owner'
  const alerts = [...requests].sort((a, b) => a.created_at.localeCompare(b.created_at))
  const counts = ORDER.map((s) => [s, [...states.values()].filter((x) => x === s).length] as const)

  async function done(id: string) {
    setResolving(id)
    try {
      await resolve(id)
    } catch {
      toast('Couldn’t mark it done. Try again.', 'error')
    } finally {
      setResolving(null)
    }
  }

  return (
    <PageBody wide>
      <PageHeader title="Floor" subtitle="Every table at a glance. Tap a table to see its orders." />

      <dl className="mb-5 grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-line bg-line">
        <Kpi label="Tables busy" value={`${busy}/${tables.length}`} />
        <Kpi label="Orders today" value={String(live.length)} />
        {owner ? (
          <Kpi label="Sales today" value={money(live.reduce((n, o) => n + o.total, 0))} />
        ) : (
          <Kpi label="Waiter alerts" value={String(requests.length)} />
        )}
      </dl>

      {alerts.length > 0 && (
        <section aria-label="Waiter alerts" className="mb-5 space-y-2">
          {alerts.map((r) => {
            const age = now - Date.parse(r.created_at)
            const late = age > 3 * 60000
            return (
              <div
                key={r.id}
                role="alert"
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-white ${late ? 'bg-danger' : 'bg-ink'} ${age < 8000 ? 'animate-pop' : ''}`}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/15"><IconBell size={18} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold tracking-[0.14em] text-white/70 uppercase">Waiter alert</p>
                  <p className="truncate font-extrabold">
                    {r.table_label} · {HELP_LABEL[r.kind]}
                  </p>
                </div>
                <span className="tabular rounded-full bg-white/15 px-3 py-1 text-lg font-extrabold" aria-label={`Waiting ${clock(age)}`}>{clock(age)}</span>
                <Button size="sm" variant="secondary" loading={resolving === r.id} onClick={() => void done(r.id)}>
                  <IconCheck size={15} strokeWidth={3} /> Done
                </Button>
              </div>
            )
          })}
        </section>
      )}

      {!orders || !data ? (
        <div className="grid place-items-center py-20"><Spinner label="Loading the floor" /></div>
      ) : tables.length === 0 ? (
        <p className="card p-6 text-center text-muted">No tables yet. The admin can add them in Settings.</p>
      ) : (
        <section aria-label="Tables" className="card p-4 sm:p-6">
          <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-6">
            {tables.map((label) => {
              const st = states.get(label)!
              const s = STATE[st]
              const open = (byTable.get(label) ?? []).filter((o) => o.status !== 'cancelled' && (o.status !== 'completed' || o.payment_status === 'unpaid'))
              const due = open.reduce((n, o) => n + o.total + (o.tip ?? 0), 0)
              return (
                <li key={label} className="flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => setPicked(label)}
                    aria-label={`Table ${label}: ${s.label}`}
                    className={`relative grid aspect-square w-full max-w-24 place-items-center rounded-full border-[3px] font-extrabold transition-transform active:scale-95 ${s.ring}`}
                  >
                    {st === 'help' && !prefersReducedMotion() && <span className="absolute inset-0 animate-ping rounded-full bg-danger/40" aria-hidden="true" />}
                    <span className="relative text-xl">{label}</span>
                  </button>
                  <span className={`mt-1.5 text-xs font-extrabold ${s.text}`}>{s.label}</span>
                  {due > 0 && st !== 'free' && <span className="tabular text-[11px] text-muted">{money(due)}</span>}
                </li>
              )
            })}
          </ul>
          <ul className="mt-6 flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-4 text-xs font-bold text-ink-2" aria-label="Legend">
            {counts.map(([st, n]) => (
              <li key={st} className="inline-flex items-center gap-1.5">
                <span className={`size-3 rounded-full ${STATE[st].dot}`} aria-hidden="true" />
                {STATE[st].label} <span className="tabular text-muted">{n}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <TableDialog
        label={picked}
        orders={picked ? (byTable.get(picked) ?? []).filter((o) => o.status !== 'cancelled') : []}
        calls={picked ? callsFor(picked) : []}
        onClose={() => setPicked(null)}
        onDone={(id) => void done(id)}
      />
    </PageBody>
  )
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-surface px-4 py-3">
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className="tabular mt-0.5 text-2xl font-extrabold tracking-tight">{value}</dd>
    </div>
  )
}

function TableDialog({
  label, orders, calls, onClose, onDone,
}: { label: string | null; orders: StaffOrder[]; calls: ServiceRequest[]; onClose: () => void; onDone: (id: string) => void }) {
  const recent = [...orders].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6)
  return (
    <Dialog open={!!label} onClose={onClose} title={label ? `Table ${label}` : ''} size="sm">
      <div className="space-y-3 px-5 py-4">
        {calls.map((c) => (
          <div key={c.id} className="flex items-center gap-3 rounded-xl bg-brand-soft px-3 py-2">
            <IconBell size={16} />
            <span className="flex-1 text-sm font-bold">{HELP_LABEL[c.kind]} · since {timeOfDay(c.created_at)}</span>
            <Button size="sm" variant="secondary" onClick={() => onDone(c.id)}>Done</Button>
          </div>
        ))}
        {recent.length === 0 ? (
          <p className="text-sm text-muted">No orders from this table today.</p>
        ) : (
          <ul className="divide-y divide-line">
            {recent.map((o) => (
              <li key={o.id} className="py-2.5">
                <div className="flex items-center gap-2">
                  <span className="font-extrabold">{orderCode(o.order_no)}</span>
                  <StatusBadge status={o.status} />
                  <span className="tabular ml-auto font-bold">{money(o.total + (o.tip ?? 0))}</span>
                </div>
                <p className="mt-0.5 truncate text-sm text-ink-2">
                  {o.customer_name} · {o.items.map((l) => `${l.quantity}× ${l.name}`).join(', ')}
                </p>
                <div className="mt-1"><PaymentBadge display={paymentDisplay(o)} method={o.payment_method} /></div>
              </li>
            ))}
          </ul>
        )}
        <Link to="/staff" className="block text-center text-sm font-bold underline underline-offset-4">Open the orders board</Link>
      </div>
    </Dialog>
  )
}
