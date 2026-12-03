// Website editor rules, the copy of the website's built-in content, and the
// website's live loader (js/live.js) run against hostile and broken data.
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs script without types
import { readSiteDefaults } from '../../scripts/site-defaults.mjs'
import defaults from '../data/site-defaults.json'
import { checkSite, sectionOf, SITE_DEFAULTS, tidySite, type SiteContent } from './site'

const ROOT = process.cwd() + '/../' // tests run from app/

describe('website defaults', () => {
  it('match js/data.js (run `npm run site:defaults` after editing it)', () => {
    expect(defaults).toEqual(readSiteDefaults())
  })

  it('pass the editor’s own checks', () => {
    const all = Object.fromEntries(Object.entries(SITE_DEFAULTS).filter(([k]) => !['dishPhotos', 'sitePhotos'].includes(k))) as SiteContent
    expect(checkSite(all)).toBeNull()
  })
})

describe('checkSite', () => {
  it('accepts an empty document (the website uses its built-in content)', () => {
    expect(checkSite({})).toBeNull()
  })

  it('explains what is wrong, in plain words', () => {
    expect(checkSite({ brand: { whatsapp: '98765 43210' } })).toMatch(/WhatsApp/)
    expect(checkSite({ brand: { instagram: 'javascript:alert(1)' } })).toMatch(/Instagram/)
    expect(checkSite({ brand: { hours: { 0: ['10:00', '09:00'], 1: null, 2: null, 3: null, 4: null, 5: null, 6: null } } })).toMatch(/Sunday: closing time/)
    expect(checkSite({ brand: { hours: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null } } })).toMatch(/at least one day/)
    expect(checkSite({ ticker: [] })).toMatch(/Ticker/)
    const offer = { ...SITE_DEFAULTS.offers[0] }
    expect(checkSite({ offers: [{ ...offer, title: '' }] })).toBe('Offers slider, offer 1: fill in “Title”.')
    expect(checkSite({ offers: [{ ...offer, img: 'javascript:alert(1)' }] })).toMatch(/add a photo/)
    expect(checkSite({ offers: [{ ...offer, img: 'https://x.supabase.co/storage/v1/object/public/menu-images/site/a.webp' }] })).toBeNull()
    expect(checkSite({ combos: [{ ...SITE_DEFAULTS.combos[0], items: [] }] })).toMatch(/pick at least one item/)
    expect(checkSite({ reel: SITE_DEFAULTS.reel.slice(0, 2) })).toMatch(/between 3 and 12/)
  })
})

describe('tidySite', () => {
  it('keeps only what differs from the built-in website', () => {
    const draft: SiteContent = {
      brand: { ...sectionOf({}, 'brand'), phone: ' +91 98765 43210 ', appUrl: 'https://order.example.com/' },
      offers: SITE_DEFAULTS.offers,
      ticker: ['  New line  '],
    }
    expect(tidySite(draft)).toEqual({ brand: { phone: '+91 98765 43210', appUrl: 'https://order.example.com' }, ticker: ['New line'] })
  })
})

/** Runs the website's data.js + live.js against a fake Supabase and returns window.DATA. */
async function runLive(responses: Record<string, unknown>, config = { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon' }) {
  const win: Record<string, unknown> = { SITE_CONFIG: config }
  const ctx = vm.createContext({
    window: win,
    performance: { now: () => 0 },
    document: { getElementById: () => null },
    requestAnimationFrame: () => 0,
    setTimeout: (fn: () => void, ms: number) => (ms > 1000 ? 0 : setTimeout(fn, ms)),
    localStorage: { getItem: () => null, setItem: () => undefined },
    fetch: async (url: string) => {
      const key = Object.keys(responses).find((k) => url.includes(k))
      const body = key ? responses[key] : null
      return { ok: body !== null, status: body === null ? 500 : 200, json: async () => body }
    },
  })
  vm.runInContext(readFileSync(ROOT + 'js/data.js', 'utf8'), ctx)
  vm.runInContext(readFileSync(ROOT + 'js/live.js', 'utf8'), ctx)
  await (win.SITE_READY as Promise<void>)
  return win.DATA as { brand: Record<string, string>; ticker: string[]; offers: { title: string; img: string }[]; menu: { short: string; items: [string, number, { photo: string; veg: boolean }?][] }[] }
}

describe('website live loader (js/live.js)', () => {
  const cats = [{ id: 'c1', name: 'Hot Brews' }]
  const items = [
    { name: 'Masala Chai', description: 'New!', price: 25, is_veg: true, image_path: 'items/a.webp', category_id: 'c1' },
    { name: 'Classic Tea', description: null, price: 22, is_veg: true, image_path: '/menu/tea.webp', category_id: 'c1' },
  ]

  it('merges the admin’s edits and the live menu', async () => {
    const D = await runLive({
      site_content: [{ content: { brand: { phone: '+91 98765 43210' }, ticker: ['Hello'], offers: [{ title: 'Live', kicker: 'k', text: 't', cta: 'c', img: 'https://x.supabase.co/storage/v1/object/public/menu-images/site/o.webp' }] } }],
      categories: cats, menu_items: items,
    })
    expect(D.brand.phone).toBe('+91 98765 43210')
    expect(D.ticker).toEqual(['Hello'])
    expect(D.offers[0].title).toBe('Live')
    const brews = D.menu.find((c) => c.short === 'Hot Brews')!
    expect(brews.items.map((i) => [i[0], i[1]])).toEqual([['Masala Chai', 25], ['Classic Tea', 22]])
    expect(brews.items[0][2]!.photo).toBe('https://x.supabase.co/storage/v1/object/public/menu-images/items/a.webp')
    expect(brews.items[1][2]!.photo).toBe('') // app's bundled photo → website keeps its own cut-out
    // Chapters with no matching app category keep data.js.
    expect(D.menu.find((c) => c.short === 'Desserts')!.items.length).toBeGreaterThan(0)
  })

  it('never lets saved text become markup, and drops unsafe links and images', async () => {
    const D = await runLive({
      site_content: [{ content: {
        brand: { address: '<img src=x onerror=alert(1)>', instagram: 'javascript:alert(1)', whatsapp: '+91 98-765 43210' },
        offers: [{ title: '"><script>alert(1)</script>', kicker: 'k', text: 't', cta: 'c', img: 'javascript:alert(1)' }],
      } }],
      categories: cats, menu_items: [{ ...items[0], name: '<b>x</b>', image_path: '../../evil"' }],
    })
    expect(D.brand.address).not.toMatch(/[<>]/)
    expect(D.brand.instagram).toBe('')
    expect(D.brand.whatsapp).toBe('919876543210')
    expect(D.offers[0].title).not.toMatch(/[<>"]/)
    expect(D.offers[0].img).toBe('assets/img/latte.jpg')
    const item = D.menu.find((c) => c.short === 'Hot Brews')!.items[0]
    expect(item[0]).toBe('‹b›x‹/b›')
    expect(item[2]!.photo).toBe('')
  })

  it('keeps data.js when Supabase fails or isn’t configured', async () => {
    const before = await runLive({}, { supabaseUrl: '', supabaseAnonKey: '' })
    const failed = await runLive({})
    expect(failed.ticker).toEqual(before.ticker)
    expect(failed.menu).toEqual(before.menu)
  })
})
