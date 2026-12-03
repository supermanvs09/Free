// Copies the website's built-in content (../js/data.js) into the app, so the
// Website editor can show what the site uses until the admin changes it.
// Run after editing js/data.js:  npm run site:defaults
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import vm from 'node:vm'

// Paths are relative to app/, where npm scripts and the tests run.
const app = process.cwd() + '/'
const root = app + '../'
const out = app + 'src/data/site-defaults.json'

export function readSiteDefaults() {
  const ctx = { window: {} }
  vm.runInNewContext(readFileSync(root + 'js/data.js', 'utf8'), ctx)
  const D = ctx.window.DATA
  const { address, phone, whatsapp, instagram, appUrl, hours } = D.brand
  return JSON.parse(JSON.stringify({
    brand: { address, phone, whatsapp, instagram, appUrl, siteUrl: '', hours },
    signature: D.signature, offers: D.offers, combos: D.combos, reel: D.reel,
    moods: D.moods, strips: D.strips, zones: D.zones, ticker: D.ticker,
    sitePhotos: readdirSync(root + 'assets/img').filter((f) => /\.(jpe?g|webp|png)$/.test(f)).map((f) => 'assets/img/' + f).sort(),
    dishPhotos: readdirSync(root + 'assets/dish').filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5)).sort(),
  }))
}

if (process.argv[1]?.endsWith('site-defaults.mjs')) {
  writeFileSync(out, JSON.stringify(readSiteDefaults(), null, 2) + '\n')
  console.log('Wrote', out)
}
