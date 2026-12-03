// The public website's editable content (Staff → Website). Stored as one JSON
// document in Supabase (site_content); js/live.js on the website merges it over
// js/data.js. A section that isn't in the document uses the website's built-in
// content (src/data/site-defaults.json, copied from js/data.js).
import defaults from '../data/site-defaults.json'

export type Hours = Record<string, [string, string] | null>

export interface SiteBrand {
  address?: string
  phone?: string
  whatsapp?: string
  instagram?: string
  /** Where this ordering app lives; the website footer links to it. */
  appUrl?: string
  /** Where the website lives; used for previews and a "View website" link. */
  siteUrl?: string
  hours?: Hours
}

export type SiteEntry = Record<string, string | number | string[]>

export interface SiteContent {
  brand?: SiteBrand
  signature?: SiteEntry[]
  offers?: SiteEntry[]
  combos?: SiteEntry[]
  reel?: SiteEntry[]
  moods?: SiteEntry[]
  strips?: SiteEntry[]
  zones?: SiteEntry[]
  ticker?: string[]
}

export type ListKey = 'signature' | 'offers' | 'combos' | 'reel' | 'moods' | 'strips' | 'zones'
export type SectionKey = ListKey | 'brand' | 'ticker'

export type FieldType = 'text' | 'textarea' | 'number' | 'image' | 'item' | 'items' | 'plate' | 'tags'

export interface FieldDef {
  key: string
  label: string
  type: FieldType
  max?: number
  hint?: string
  placeholder?: string
  optional?: boolean
}

export interface ListSection {
  key: ListKey
  title: string
  description: string
  /** Fixed number of entries (the seven days); otherwise min…max. */
  fixed?: boolean
  min: number
  max: number
  entryName: string
  title_of: (e: SiteEntry, i: number) => string
  fields: FieldDef[]
  blank: () => SiteEntry
}

export const SITE_DEFAULTS = defaults as unknown as Required<Omit<SiteContent, 'brand'>> & { brand: Required<SiteBrand>; dishPhotos: string[]; sitePhotos: string[] }

const PROPS = ['cinnamon', 'choc', 'almond', 'cinnamon', 'almond', 'choc']

export const LIST_SECTIONS: ListSection[] = [
  {
    key: 'signature', title: 'Hero dishes', entryName: 'dish',
    description: 'The plates on the rotating table at the very top of the website. The price comes from your menu.',
    min: 3, max: 8, title_of: (e, i) => `${i + 1}. ${[e.name, e.line2].filter(Boolean).join(' ') || 'New dish'}`,
    fields: [
      { key: 'item', label: 'Menu item', type: 'item', hint: 'Its price is shown, and “Add” puts it on the guest’s table.' },
      { key: 'name', label: 'Big title', type: 'text', max: 24, placeholder: 'Classic' },
      { key: 'line2', label: 'Second line (gold)', type: 'text', max: 24, placeholder: 'Cappuccino', optional: true },
      { key: 'cat', label: 'Small label', type: 'text', max: 40, placeholder: 'From the brew bar' },
      { key: 'desc', label: 'Description', type: 'textarea', max: 200 },
      { key: 'inside', label: 'What’s inside (up to 4, comma separated)', type: 'tags', max: 4, optional: true, placeholder: 'Espresso, Steamed milk' },
      { key: 'photo', label: 'Plate photo', type: 'plate', hint: 'A top-down photo works best. It is cropped round, like a plate.' },
    ],
    blank: () => ({ item: '', photo: 'cappuccino', name: '', line2: '', cat: '', desc: '', props: [...PROPS], inside: [] }),
  },
  {
    key: 'offers', title: 'Offers slider', entryName: 'offer',
    description: 'The big rotating offer cards. Keep them short — one idea each.',
    min: 1, max: 6, title_of: (e, i) => `${i + 1}. ${[e.title, e.accent].filter(Boolean).join(' ') || 'New offer'}`,
    fields: [
      { key: 'kicker', label: 'When', type: 'text', max: 60, placeholder: 'Every morning · 7 – 10 AM' },
      { key: 'title', label: 'Title', type: 'text', max: 30, placeholder: 'Breakfast' },
      { key: 'accent', label: 'Gold word', type: 'text', max: 30, placeholder: 'Ritual', optional: true },
      { key: 'text', label: 'Details', type: 'textarea', max: 200 },
      { key: 'cta', label: 'Button', type: 'text', max: 30, placeholder: 'See the shakes' },
      { key: 'img', label: 'Photo', type: 'image' },
    ],
    blank: () => ({ kicker: '', title: '', accent: '', text: '', cta: 'Add to my table', img: 'assets/img/latte.jpg' }),
  },
  {
    key: 'combos', title: 'Combos', entryName: 'combo',
    description: 'Ready-made pairings. “Add” puts every item on the guest’s table.',
    min: 1, max: 8, title_of: (e, i) => `${i + 1}. ${e.name || 'New combo'}`,
    fields: [
      { key: 'tag', label: 'Label', type: 'text', max: 30, placeholder: 'Morning ritual' },
      { key: 'name', label: 'Name', type: 'text', max: 80, placeholder: 'Masala Omelette + Ginger Tea' },
      { key: 'items', label: 'Items in the combo', type: 'items', max: 6 },
      { key: 'price', label: 'Combo price (₹)', type: 'number', max: 100000 },
      { key: 'img', label: 'Photo', type: 'image' },
    ],
    blank: () => ({ tag: '', name: '', items: [], price: 0, img: 'assets/img/bowls.jpg', rating: 4.8 }),
  },
  {
    key: 'reel', title: 'Shakes & coolers reel', entryName: 'drink',
    description: 'The sideways-scrolling drink cards.',
    min: 3, max: 12, title_of: (e, i) => `${i + 1}. ${e.name || 'New drink'}`,
    fields: [
      { key: 'name', label: 'Name', type: 'text', max: 40 },
      { key: 'note', label: 'One line', type: 'text', max: 60, placeholder: 'Cookies & cream, whipped' },
      { key: 'price', label: 'Price (₹)', type: 'number', max: 100000 },
      { key: 'img', label: 'Photo', type: 'image' },
    ],
    blank: () => ({ name: '', note: '', price: 0, img: 'assets/img/oreoshake.jpg' }),
  },
  {
    key: 'moods', title: 'Every day has a mood', entryName: 'day', fixed: true,
    description: 'One card for each day of the week.',
    min: 7, max: 7, title_of: (e) => `${e.day} · ${e.title || ''}`,
    fields: [
      { key: 'title', label: 'Title', type: 'text', max: 40 },
      { key: 'cat', label: 'Label', type: 'text', max: 30, placeholder: 'Live music' },
      { key: 'text', label: 'Details', type: 'textarea', max: 160 },
      { key: 'img', label: 'Photo', type: 'image' },
    ],
    blank: () => ({ day: '', title: '', cat: '', text: '', img: 'assets/img/interior.jpg' }),
  },
  {
    key: 'strips', title: 'Inside Neelaryan photos', entryName: 'photo',
    description: 'The tall photo strips that open on tap. Photos of your space and food.',
    min: 3, max: 12, title_of: (e, i) => `${i + 1}. ${e.name || 'New photo'}`,
    fields: [
      { key: 'name', label: 'Caption', type: 'text', max: 40 },
      { key: 'img', label: 'Photo', type: 'image' },
    ],
    blank: () => ({ name: '', img: 'assets/img/interior.jpg' }),
  },
  {
    key: 'zones', title: 'Seating areas (booking)', entryName: 'area',
    description: 'The places guests can pick when booking a table.',
    min: 1, max: 6, title_of: (e, i) => `${i + 1}. ${e.name || 'New area'}`,
    fields: [
      { key: 'name', label: 'Name', type: 'text', max: 30, placeholder: 'Window seats' },
      { key: 'img', label: 'Photo', type: 'image' },
    ],
    blank: () => ({ id: '', name: '', img: 'assets/img/hall.jpg' }),
  },
]

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** What the website currently shows for a section: the admin's version, or the built-in one. */
export function sectionOf<K extends keyof SiteContent>(content: SiteContent, key: K): NonNullable<SiteContent[K]> {
  const own = content[key]
  if (key === 'brand') return { ...SITE_DEFAULTS.brand, ...(own as SiteBrand | undefined) } as unknown as NonNullable<SiteContent[K]>
  return (own ?? SITE_DEFAULTS[key as Exclude<keyof SiteContent, 'brand'>]) as NonNullable<SiteContent[K]>
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
/** Same rule as the website: our own files under assets/, or an https address. */
export const isSiteImage = (v: unknown) => typeof v === 'string' && (/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/)[^\s"'<>]+$/.test(v) || /^assets\/[\w/.-]+$/.test(v) || /^data:image\/(webp|jpeg|png);base64,/.test(v))
const isLink = (v: string) => /^https?:\/\/[^\s"'<>]+$/.test(v)

/** Returns a sentence describing the first problem, or null when the content can be saved. */
export function checkSite(c: SiteContent): string | null {
  const b = c.brand
  if (b) {
    if ((b.address ?? '').length > 160) return 'Address: keep it under 160 characters.'
    if (b.phone && !/^\+?[\d ]{6,20}$/.test(b.phone)) return 'Phone: use digits only, like +91 98765 43210.'
    if (b.whatsapp && !/^\d{10,15}$/.test(b.whatsapp)) return 'WhatsApp: use the full number with country code and no spaces, like 919876543210.'
    for (const [label, v] of [['Instagram', b.instagram], ['Ordering app address', b.appUrl], ['Website address', b.siteUrl]] as const) {
      if (v && !isLink(v)) return `${label}: enter a full address starting with https://`
    }
    if (b.hours) {
      let open = 0
      for (let d = 0; d < 7; d++) {
        const h = b.hours[d]
        if (h === null || h === undefined) continue
        if (!TIME.test(h[0]) || !TIME.test(h[1])) return `${DAY_NAMES[d]}: enter opening and closing times.`
        if (h[0] >= h[1]) return `${DAY_NAMES[d]}: closing time must be after opening time.`
        open++
      }
      if (!open) return 'Opening hours: the café must be open at least one day.'
    }
  }
  if (c.ticker) {
    if (c.ticker.length < 1 || c.ticker.length > 12) return 'Ticker: add between 1 and 12 lines.'
    if (c.ticker.some((t) => !t.trim() || t.length > 60)) return 'Ticker: each line needs 1–60 characters.'
  }
  for (const s of LIST_SECTIONS) {
    const list = c[s.key]
    if (!list) continue
    if (list.length < s.min || list.length > s.max) return `${s.title}: keep between ${s.min} and ${s.max} entries.`
    for (let i = 0; i < list.length; i++) {
      const e = list[i]
      const where = `${s.title}, ${s.entryName} ${i + 1}`
      for (const f of s.fields) {
        const v = e[f.key]
        if (f.type === 'number') {
          if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > (f.max ?? 1e9)) return `${where}: enter a valid ${f.label.toLowerCase()}.`
        } else if (f.type === 'items' || f.type === 'tags') {
          if (!Array.isArray(v) || v.length > (f.max ?? 6) || v.some((x) => typeof x !== 'string' || !x.trim() || x.length > 80)) return `${where}: check “${f.label}”.`
          if (f.type === 'items' && v.length === 0) return `${where}: pick at least one item.`
        } else if (f.type === 'image') {
          if (!isSiteImage(v)) return `${where}: add a photo.`
        } else if (f.type === 'plate') {
          if (!(typeof v === 'string' && (/^[a-z0-9-]{1,40}$/.test(v) || isSiteImage(v)))) return `${where}: choose a plate photo.`
        } else {
          const t = typeof v === 'string' ? v : ''
          if (!f.optional && !t.trim()) return `${where}: fill in “${f.label}”.`
          if (t.length > (f.max ?? 200)) return `${where}: “${f.label}” is too long (max ${f.max}).`
        }
      }
    }
  }
  if (JSON.stringify(c).length > 100_000) return 'That’s more than the website can hold. Remove a few entries or photos.'
  return null
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Trims text before saving, and keeps only what differs from the website's
 * built-in content, so untouched sections keep following js/data.js and the
 * activity log lists only real changes.
 */
export function tidySite(c: SiteContent): SiteContent {
  const out = tidy(c)
  if (out.brand) {
    const b = out.brand as Record<string, unknown>
    for (const k of Object.keys(b)) if (same(b[k], (SITE_DEFAULTS.brand as Record<string, unknown>)[k])) delete b[k]
    if (!Object.keys(b).length) delete out.brand
  }
  for (const k of ['ticker', ...LIST_SECTIONS.map((s) => s.key)] as const) {
    if (out[k] && same(out[k], SITE_DEFAULTS[k])) delete out[k]
  }
  return out
}

function tidy(c: SiteContent): SiteContent {
  const out: SiteContent = {}
  if (c.brand) {
    const b = { ...c.brand }
    for (const k of ['address', 'phone', 'whatsapp', 'instagram', 'appUrl', 'siteUrl'] as const) if (typeof b[k] === 'string') b[k] = b[k]!.trim()
    if (b.whatsapp) b.whatsapp = b.whatsapp.replace(/\D/g, '')
    for (const k of ['appUrl', 'siteUrl'] as const) if (b[k]) b[k] = b[k]!.replace(/\/+$/, '')
    out.brand = b
  }
  if (c.ticker) out.ticker = c.ticker.map((t) => t.trim())
  for (const s of LIST_SECTIONS) {
    const list = c[s.key]
    if (!list) continue
    out[s.key] = list.map((e, i) => {
      const n: SiteEntry = { ...e }
      for (const f of s.fields) {
        const v = n[f.key]
        if (typeof v === 'string') n[f.key] = v.trim()
        if (Array.isArray(v)) n[f.key] = v.map((x) => x.trim()).filter(Boolean)
      }
      if (s.key === 'zones' && !(typeof n.id === 'string' && /^[\w-]{1,20}$/.test(n.id))) n.id = `z${i}`
      return n
    })
  }
  return out
}

/** Shows a website image in the app: uploads are full addresses; built-in ones live on the website. */
export function previewSrc(src: string, siteUrl?: string): string | null {
  if (/^(https?:|data:)/.test(src)) return src
  if (/^assets\//.test(src) && siteUrl) return `${siteUrl.replace(/\/+$/, '')}/${src}`
  return null
}

/** Built-in hero cut-outs live at assets/dish/<key>.webp on the website. */
export const plateSrc = (v: string) => (/^[a-z0-9-]+$/.test(v) ? `assets/dish/${v}.webp` : v)
