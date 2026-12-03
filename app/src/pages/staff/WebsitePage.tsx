// Website editor (admin only). Everything visitors see on the public website
// that isn't the menu: café details, opening hours, hero dishes, offers,
// combos, drinks, daily moods, photos, seating areas and the ticker. The menu
// itself (names, prices, veg, descriptions, photos) comes from the Menu page.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { backend } from '../../backend'
import type { SiteDocument } from '../../backend/types'
import { PageBody, PageHeader } from '../../components/admin'
import { IconArrowDown, IconArrowUp, IconChevronDown, IconExternal, IconImage, IconPlus, IconTrash, IconX } from '../../components/icons'
import { Banner, Button, Spinner, Switch, useToast } from '../../components/ui'
import { friendlyError } from '../../lib/errors'
import { timeOfDay } from '../../lib/format'
import { prepareMenuPhoto } from '../../lib/image'
import {
  checkSite, DAY_NAMES, LIST_SECTIONS, plateSrc, previewSrc, sectionOf, SITE_DEFAULTS, tidySite,
  type FieldDef, type Hours, type ListSection, type SectionKey, type SiteBrand, type SiteContent, type SiteEntry,
} from '../../lib/site'
import { usePublicData } from '../../state/publicData'

export function WebsitePage() {
  const toast = useToast()
  const { data } = usePublicData()
  const [doc, setDoc] = useState<SiteDocument | null>(null)
  const [draft, setDraft] = useState<SiteContent>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    backend.getSiteContent().then(
      (d) => {
        setDoc(d)
        setDraft(d.content)
      },
      (e) => setLoadError(friendlyError(e)),
    )
  }, [])

  const dirty = !!doc && JSON.stringify(draft) !== JSON.stringify(doc.content)
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // Built-in values fill any field the admin hasn't set.
  const brand = sectionOf(draft, 'brand') as Required<SiteBrand>
  const siteUrl = brand.siteUrl || ''
  const menuNames = useMemo(() => (data?.menu.items ?? []).map((i) => i.name).sort((a, b) => a.localeCompare(b)), [data])

  const set = <K extends keyof SiteContent>(key: K, value: SiteContent[K]) => {
    setError(null)
    setDraft((d) => ({ ...d, [key]: value }))
  }
  const reset = (key: SectionKey) => {
    setError(null)
    setDraft((d) => {
      const n = { ...d }
      delete n[key]
      return n
    })
  }

  async function save() {
    const clean = tidySite(draft)
    const problem = checkSite(clean)
    if (problem) {
      setError(problem)
      return
    }
    setSaving(true)
    try {
      const saved = await backend.saveSiteContent(clean)
      setDoc(saved)
      setDraft(saved.content)
      setError(null)
      toast('Website updated. Visitors see it the next time they open it.', 'success')
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <PageBody>
      <PageHeader
        title="Website"
        subtitle="Change what visitors see on your website. Tap a section to open it, edit, then Save."
        actions={siteUrl ? (
          <a href={siteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-field bg-surface px-3 text-sm font-bold hover:bg-sunken">
            View website <IconExternal size={15} />
          </a>
        ) : undefined}
      />

      {loadError ? (
        <Banner tone="danger">{loadError}</Banner>
      ) : !doc || !data ? (
        <div className="grid place-items-center py-20"><Spinner label="Loading the website" /></div>
      ) : (
        <div className="space-y-3 pb-28">
          <Banner tone="info">
            The website’s <b>menu, prices and dish photos</b> come from the <Link to="/staff/menu" className="font-bold underline underline-offset-2">Menu</Link> page,
            so a price you change there shows on the website too.
            {doc.updated_at && <> Last saved {timeOfDay(doc.updated_at)}, {new Date(doc.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.</>}
          </Banner>

          <Fold title="Café details & opening hours" summary={brand.address} changed={!!draft.brand} onReset={() => reset('brand')} defaultOpen>
            <BrandEditor brand={brand} onChange={(b) => set('brand', b)} />
          </Fold>

          {LIST_SECTIONS.map((s) => (
            <Fold key={s.key} title={s.title} summary={s.description} changed={!!draft[s.key]} onReset={() => reset(s.key)}>
              <ListEditor section={s} list={sectionOf(draft, s.key)} onChange={(l) => set(s.key, l)} menuNames={menuNames} siteUrl={siteUrl} />
            </Fold>
          ))}

          <Fold title="Ticker" summary="The gold line of short messages that scrolls under the top of the page." changed={!!draft.ticker} onReset={() => reset('ticker')}>
            <TickerEditor lines={sectionOf(draft, 'ticker')} onChange={(t) => set('ticker', t)} />
          </Fold>
        </div>
      )}

      {doc && (dirty || error) && (
        <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface/95 px-4 py-3 shadow-[0_-8px_24px_-12px_rgba(7,19,48,.25)] backdrop-blur md:bottom-0 md:left-16 xl:left-60" role="region" aria-label="Unsaved changes">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-sm font-bold" role={error ? 'alert' : undefined}>
              {error ? <span className="text-danger">{error}</span> : 'You have unsaved changes.'}
            </p>
            <Button variant="ghost" onClick={() => { setDraft(doc.content); setError(null) }} disabled={saving}>Discard</Button>
            <Button onClick={() => void save()} loading={saving}>Save website</Button>
          </div>
        </div>
      )}
    </PageBody>
  )
}

/** A collapsible section card. */
function Fold({
  title, summary, changed, onReset, defaultOpen = false, children,
}: { title: string; summary?: string; changed: boolean; onReset: () => void; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <details className="card group overflow-hidden" open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 sm:px-5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="text-[15px] font-extrabold">{title}</span>
            {changed && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-ink">Edited</span>}
          </span>
          {summary && <span className="mt-0.5 block truncate text-[13px] text-muted">{summary}</span>}
        </span>
        <IconChevronDown size={18} className="shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-line p-4 sm:p-5">
        {children}
        {changed && (
          <button type="button" onClick={onReset} className="mt-4 text-sm font-bold text-muted underline underline-offset-4 hover:text-ink">
            Go back to the original {title.toLowerCase()}
          </button>
        )}
      </div>
    </details>
  )
}

// ---- Café details ----------------------------------------------------------
function BrandEditor({ brand, onChange }: { brand: Required<SiteBrand>; onChange: (b: SiteBrand) => void }) {
  const ids = { address: useId(), phone: useId(), wa: useId(), ig: useId(), app: useId(), site: useId() }
  const put = (patch: Partial<SiteBrand>) => onChange({ ...brand, ...patch })
  const hours: Hours = brand.hours
  const here = typeof window !== 'undefined' ? window.location.origin : ''
  return (
    <div className="space-y-5">
      <div>
        <label htmlFor={ids.address} className="label">Address</label>
        <textarea id={ids.address} className="field-input min-h-20" maxLength={160} value={brand.address} onChange={(e) => put({ address: e.target.value })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={ids.phone} className="label">Phone <span className="font-normal text-muted">(shows a call link)</span></label>
          <input id={ids.phone} className="field-input" inputMode="tel" maxLength={20} placeholder="+91 98765 43210" value={brand.phone} onChange={(e) => put({ phone: e.target.value })} />
        </div>
        <div>
          <label htmlFor={ids.wa} className="label">WhatsApp for bookings</label>
          <input id={ids.wa} className="field-input" inputMode="numeric" maxLength={15} placeholder="919876543210" value={brand.whatsapp} onChange={(e) => put({ whatsapp: e.target.value })} />
          <p className="mt-1 text-xs text-muted">Country code + number, no spaces. Table bookings from the website arrive here.</p>
        </div>
        <div>
          <label htmlFor={ids.ig} className="label">Instagram</label>
          <input id={ids.ig} className="field-input" inputMode="url" placeholder="https://instagram.com/neelaryan" value={brand.instagram} onChange={(e) => put({ instagram: e.target.value })} />
        </div>
        <div>
          <label htmlFor={ids.site} className="label">Website address</label>
          <input id={ids.site} className="field-input" inputMode="url" placeholder="https://neelaryan.in" value={brand.siteUrl} onChange={(e) => put({ siteUrl: e.target.value })} />
          <p className="mt-1 text-xs text-muted">Used here to preview the website’s own photos.</p>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={ids.app} className="label">Ordering app address</label>
          <div className="flex gap-2">
            <input id={ids.app} className="field-input" inputMode="url" placeholder={here} value={brand.appUrl} onChange={(e) => put({ appUrl: e.target.value })} />
            {here && brand.appUrl !== here && <Button variant="secondary" className="shrink-0 whitespace-nowrap" onClick={() => put({ appUrl: here })}>Use this app</Button>}
          </div>
          <p className="mt-1 text-xs text-muted">The website footer links here for “Order from your table” and “Staff & admin login”.</p>
        </div>
      </div>

      <fieldset>
        <legend className="label">Opening hours</legend>
        <p className="-mt-1 mb-2 text-xs text-muted">Drives the “Open now” pill and the booking times on the website.</p>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const h = hours[d]
            const open = !!h
            return (
              <li key={d} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                <span className="w-24 text-sm font-bold">{DAY_NAMES[d]}</span>
                <Switch checked={open} onChange={(on) => put({ hours: { ...hours, [d]: on ? ['07:00', '23:00'] : null } })} label={`${DAY_NAMES[d]} open`} />
                {open ? (
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-sm sm:flex-none">
                    <input type="time" className="field-input h-9 min-w-0 flex-1 basis-0 py-0 sm:w-36 sm:flex-none sm:basis-auto" aria-label={`${DAY_NAMES[d]} opens at`} value={h![0]} onChange={(e) => put({ hours: { ...hours, [d]: [e.target.value, h![1]] } })} />
                    to
                    <input type="time" className="field-input h-9 min-w-0 flex-1 basis-0 py-0 sm:w-36 sm:flex-none sm:basis-auto" aria-label={`${DAY_NAMES[d]} closes at`} value={h![1]} onChange={(e) => put({ hours: { ...hours, [d]: [h![0], e.target.value] } })} />
                  </span>
                ) : (
                  <span className="text-sm text-muted">Closed</span>
                )}
              </li>
            )
          })}
        </ul>
      </fieldset>
    </div>
  )
}

// ---- Lists (offers, combos, …) ---------------------------------------------
function ListEditor({
  section, list, onChange, menuNames, siteUrl,
}: { section: ListSection; list: SiteEntry[]; onChange: (l: SiteEntry[]) => void; menuNames: string[]; siteUrl: string }) {
  const update = (i: number, patch: SiteEntry) => onChange(list.map((e, k) => (k === i ? { ...e, ...patch } : e)))
  const move = (i: number, by: number) => {
    const n = [...list]
    const [e] = n.splice(i, 1)
    n.splice(i + by, 0, e)
    onChange(n)
  }
  return (
    <div className="space-y-3">
      <ol className="space-y-3">
        {list.map((e, i) => (
          <li key={i} className="rounded-xl border border-line">
            <div className="flex items-center gap-2 border-b border-line bg-sunken/60 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm font-extrabold">{section.title_of(e, i)}</span>
              {!section.fixed && (
                <>
                  <IconButton label={`Move ${section.entryName} ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><IconArrowUp size={16} /></IconButton>
                  <IconButton label={`Move ${section.entryName} ${i + 1} down`} disabled={i === list.length - 1} onClick={() => move(i, 1)}><IconArrowDown size={16} /></IconButton>
                  <IconButton label={`Remove ${section.entryName} ${i + 1}`} disabled={list.length <= section.min} onClick={() => onChange(list.filter((_, k) => k !== i))}><IconTrash size={16} /></IconButton>
                </>
              )}
            </div>
            <div className="grid gap-4 p-3 sm:grid-cols-2 sm:p-4">
              {section.fields.map((f) => (
                <FieldEditor key={f.key} field={f} value={e[f.key]} onChange={(v) => update(i, { [f.key]: v })} menuNames={menuNames} siteUrl={siteUrl} />
              ))}
            </div>
          </li>
        ))}
      </ol>
      {!section.fixed && list.length < section.max && (
        <Button variant="secondary" onClick={() => onChange([...list, section.blank()])}>
          <IconPlus size={16} /> Add {section.entryName}
        </Button>
      )}
      {!section.fixed && <p className="text-xs text-muted">{section.min}–{section.max} {section.entryName}s.</p>}
    </div>
  )
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
      className="grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-surface disabled:opacity-30">
      {children}
    </button>
  )
}

function FieldEditor({
  field, value, onChange, menuNames, siteUrl,
}: { field: FieldDef; value: SiteEntry[string] | undefined; onChange: (v: SiteEntry[string]) => void; menuNames: string[]; siteUrl: string }) {
  const id = useId()
  const wide = field.type === 'textarea' || field.type === 'image' || field.type === 'plate' || field.type === 'items'
  const hint = field.hint && <p className="mt-1 text-xs text-muted">{field.hint}</p>
  const label = (
    <label htmlFor={id} className="label">
      {field.label} {field.optional && <span className="font-normal text-muted">(optional)</span>}
    </label>
  )
  let control: ReactNode
  switch (field.type) {
    case 'textarea':
      control = <textarea id={id} className="field-input min-h-20" maxLength={field.max} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
      break
    case 'number':
      control = <input id={id} type="number" inputMode="numeric" min={0} max={field.max} className="field-input" value={Number(value ?? 0)} onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))} />
      break
    case 'item': {
      const v = String(value ?? '')
      control = (
        <select id={id} className="field-input" value={v} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose a menu item…</option>
          {v && !menuNames.includes(v) && <option value={v}>{v} (not on the menu)</option>}
          {menuNames.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      )
      break
    }
    case 'items':
      control = <ItemsPicker id={id} value={Array.isArray(value) ? value : []} max={field.max ?? 6} onChange={onChange} menuNames={menuNames} />
      break
    case 'tags':
      control = <TagsInput id={id} placeholder={field.placeholder} value={Array.isArray(value) ? value : []} max={field.max ?? 4} onChange={onChange} />
      break
    case 'image':
    case 'plate':
      return (
        <div className="sm:col-span-2">
          <PhotoPicker id={id} label={field.label} plate={field.type === 'plate'} value={String(value ?? '')} onChange={onChange} siteUrl={siteUrl} />
          {hint}
        </div>
      )
    default:
      control = <input id={id} className="field-input" maxLength={field.max} placeholder={field.placeholder} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
  }
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      {label}
      {control}
      {hint}
    </div>
  )
}

/** Comma-separated words; keeps what's typed (trailing commas too) while editing. */
function TagsInput({ id, placeholder, value, max, onChange }: { id: string; placeholder?: string; value: string[]; max: number; onChange: (v: string[]) => void }) {
  const parse = (t: string) => t.split(',').map((x) => x.trim()).filter(Boolean).slice(0, max)
  const [text, setText] = useState(value.join(', '))
  // Follow outside changes (e.g. "Go back to the original").
  useEffect(() => {
    setText((t) => (JSON.stringify(parse(t)) === JSON.stringify(value) ? t : value.join(', ')))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input id={id} className="field-input" placeholder={placeholder} value={text}
      onChange={(e) => { setText(e.target.value); onChange(parse(e.target.value)) }} />
  )
}

function ItemsPicker({ id, value, max, onChange, menuNames }: { id: string; value: string[]; max: number; onChange: (v: string[]) => void; menuNames: string[] }) {
  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label="Items in this combo">
          {value.map((n) => (
            <li key={n} className={`inline-flex items-center gap-1 rounded-full py-1 pr-1 pl-3 text-sm font-bold ${menuNames.includes(n) ? 'bg-brand-soft' : 'bg-danger/10 text-danger'}`}>
              {n}{!menuNames.includes(n) && ' (not on the menu)'}
              <button type="button" aria-label={`Remove ${n}`} className="grid size-6 place-items-center rounded-full hover:bg-white/70" onClick={() => onChange(value.filter((x) => x !== n))}>
                <IconX size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.length < max && (
        <select id={id} className="field-input" value="" onChange={(e) => e.target.value && onChange([...value, e.target.value])}>
          <option value="">Add an item…</option>
          {menuNames.filter((n) => !value.includes(n)).map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      )}
    </div>
  )
}

/** A website photo: upload one (resized on this device), or pick one the website already has. */
function PhotoPicker({ id, label, plate, value, onChange, siteUrl }: { id: string; label: string; plate: boolean; value: string; onChange: (v: string) => void; siteUrl: string }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const builtIn = plate ? SITE_DEFAULTS.dishPhotos : SITE_DEFAULTS.sitePhotos
  const isBuiltIn = builtIn.includes(value)
  const src = previewSrc(plate ? plateSrc(value) : value, siteUrl)

  async function pick(file: File | undefined) {
    if (!file) return
    setBusy(true)
    try {
      const blob = await prepareMenuPhoto(file, plate ? 900 : 1400)
      const path = await backend.uploadImage(blob, 'site')
      const url = backend.imageUrl(path)
      if (!url) throw new Error('upload')
      onChange(url)
    } catch (e) {
      toast(friendlyError(e), 'error')
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className={`relative grid size-24 shrink-0 place-items-center overflow-hidden bg-sunken ring-1 ring-line ${plate ? 'rounded-full' : 'rounded-xl'}`}>
        {src ? <img src={src} alt="" className={`size-full ${plate && isBuiltIn ? 'object-contain' : 'object-cover'}`} /> : <IconImage size={26} className="text-muted" />}
        {busy && <div className="absolute inset-0 grid place-items-center bg-white/70"><Spinner label="Uploading photo" /></div>}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <span className="label" id={`${id}-l`}>{label}</span>
        <input ref={fileRef} id={`${id}-file`} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
        <label htmlFor={`${id}-file`} className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-field bg-surface px-3 text-sm font-bold hover:bg-sunken">
          <IconImage size={16} /> Upload a photo
        </label>
        <select id={id} aria-labelledby={`${id}-l`} className="field-input" value={isBuiltIn ? value : ''} onChange={(e) => e.target.value && onChange(e.target.value)}>
          <option value="">{value && !isBuiltIn ? 'Using your uploaded photo — or pick a built-in one' : plate ? 'Or pick a built-in plate…' : 'Or pick one of the website’s photos…'}</option>
          {builtIn.map((p) => <option key={p} value={p}>{photoName(p)}</option>)}
        </select>
      </div>
    </div>
  )
}

const photoName = (p: string) => p.replace(/^assets\/img\//, '').replace(/\.\w+$/, '').replace(/[-_]/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

// ---- Ticker ----------------------------------------------------------------
function TickerEditor({ lines, onChange }: { lines: string[]; onChange: (t: string[]) => void }) {
  return (
    <div className="space-y-2">
      <ol className="space-y-2">
        {lines.map((t, i) => (
          <li key={i} className="flex items-center gap-2">
            <input className="field-input" aria-label={`Ticker line ${i + 1}`} maxLength={60} value={t} onChange={(e) => onChange(lines.map((x, k) => (k === i ? e.target.value : x)))} />
            <IconButton label={`Remove ticker line ${i + 1}`} disabled={lines.length <= 1} onClick={() => onChange(lines.filter((_, k) => k !== i))}><IconTrash size={16} /></IconButton>
          </li>
        ))}
      </ol>
      {lines.length < 12 && <Button variant="secondary" onClick={() => onChange([...lines, ''])}><IconPlus size={16} /> Add a line</Button>}
    </div>
  )
}
