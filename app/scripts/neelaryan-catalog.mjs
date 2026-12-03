// Builds src/data/catalog.json from the café website's menu (../js/data.js), so the
// ordering app, the demo backend and the database seed all use the real Neelaryan menu.
//   node scripts/neelaryan-catalog.mjs && npm run seed:generate
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sandbox = { window: {} }
vm.runInNewContext(readFileSync(resolve(root, '../js/data.js'), 'utf8'), sandbox)
const D = sandbox.window.DATA

const DESC = {
  'Classic Tea': 'Strong, milky and just sweet enough.', 'Ginger Tea': 'Fresh ginger crushed into the brew.', 'Elaichi Tea': 'Green cardamom, simmered slow.',
  'Mint Tea': 'Milk tea with torn garden mint.', 'Black Tea': 'No milk, a slice of lemon.', 'Green Tea': 'Light, grassy, caffeine-gentle.',
  'Ragi Java': 'Malted finger millet, warm and nourishing.', 'Classic Hot Coffee': 'Frothy filter-style coffee.', 'Espresso - Double Shot': 'Two shots, thick crema.',
  'Cappuccino': 'Espresso under velvet foam.', 'Café Latte': 'Long, silky, rosetta on top.', 'Café Mocha': 'Espresso, cocoa and steamed milk.',
  'Blue Lagoon Mocktail': 'Blue curaçao syrup, lime and soda.', 'Sprite Mint Mojito': 'Lime, mint and Sprite over ice.', 'Masala Soda': 'Chatpata masala fizz.',
  'Classic Cold Coffee': 'Blended thick and frothy.', 'Iced Latte': 'Espresso poured over cold milk.', 'Iced Mocha': 'Chocolate, espresso, ice.',
  'Oreo Milkshake': 'Cookies & cream, blended thick.', 'KitKat Shake': 'Wafer crunch in every sip.', 'Kesar Badam Shake': 'Saffron, almonds, chilled milk.',
  'Banana Whey Protein Shake': 'Banana and a scoop of whey.', 'Paneer Sandwich': 'Spiced paneer, mint chutney.', 'Chicken Sandwich': 'Pulled chicken, crunchy veg.',
  'Chicken Shawarma-Style Wrap': 'Garlic sauce, pickled onions.', 'Whey Protein Oats': 'High-protein, fruit-topped.', 'Banana Peanut Butter Oats': 'Banana coins, peanut butter ribbon.',
  'Chocolate Overload': 'Fudge, brownie bits, nuts.', 'Royal Dry Fruit': 'Kaju, badam, pista, kishmish.', 'Masala Omelette': 'Onion, chilli, coriander.',
  'Vegetable Sandwich': 'Cucumber, tomato, onion and green chutney, toasted.', 'Paneer Wrap': 'Tikka paneer, onions and mint mayo, rolled warm.',
  'Lemon Soda': 'Fresh lemon, sweet or salted.', 'Egg Rice Bowl': 'Egg fried rice with spring onion.', 'Paneer Rice Bowl': 'Paneer tikka over masala rice.',
  'Chocolate Milkshake': 'Rich cocoa, blended thick.', 'Roasted Flavoured Makhana': 'Crunchy fox nuts, lightly spiced. Packed fresh daily.',
}

function photoFor(name, cat) {
  const n = name.toLowerCase()
  switch (cat) {
    case 'brews': return /cappuccino|mocha/.test(n) ? 'cappuccino' : /latte|coffee|espresso|java/.test(n) ? 'latte' : 'tea'
    case 'soda': return 'strawsoda'
    case 'iced': return 'oreoshake'
    case 'chaat': return /vegetable/.test(n) ? 'salad' : /salad/.test(n) ? 'chanasalad' : 'chana'
    case 'phata': return 'chana'
    case 'eggs': return /omelette/.test(n) ? 'omelette' : 'eggs'
    case 'sandwich': case 'wraps': return 'sandwich'
    case 'rice': return 'ricebowl'
    case 'oats': return /banana/.test(n) ? 'oatsberry' : /apple|light/.test(n) ? 'fruitbowl' : /pomegranate|dry fruit/.test(n) ? 'oatsbowl' : 'oatsacai'
    case 'shakes': return /choc|oreo|kitkat|coffee|dates|peanut|butterscotch/.test(n) ? 'oreoshake' : 'pinkshake'
    case 'desserts': return 'icecream'
  }
  return 'cappuccino'
}

const hex = (n) => n.toString(16).padStart(12, '0')
const catId = (n) => `6c1f0d4e-0001-4a7e-9a10-${hex(n)}`
const itemId = (n) => `8a2b0c11-0002-4b1e-8c20-${hex(n)}`
const addonId = (n) => `b3c4d5e6-0003-4c2f-9d30-${hex(n)}`

// One dish starts sold out so the demo and the tests show the sold-out state; switch it back on in Menu.
const DEMO_SOLD_OUT = new Set(['Paneer Wrap'])
const popular = new Set([...D.signature.map((s) => s.item), 'Ginger Tea', 'Classic Cold Coffee', 'Oreo Milkshake'])
const nonVeg = (n) => /egg|chicken|omelette/i.test(n)

let aid = 0
function addonsFor(name, cat) {
  const list = []
  if ((cat === 'shakes' && /milkshake|shake/i.test(name) && !/protein|smoothie/i.test(name)) || name === 'Classic Cold Coffee') list.push(['Ice cream scoop', 30])
  if (cat === 'sandwich' && !/chocolate/i.test(name)) list.push(name === 'Vegetable Sandwich' ? ['Cheese slice', 20] : ['Extra Cheese', 25])
  if (/^Paneer (Wrap|Rice Bowl)$/.test(name)) list.push(['Extra Paneer', 40])
  return list.map(([n, price], i) => ({ id: addonId(++aid), name: n, price, sort_order: i + 1 }))
}

const categories = []
const items = []
let iid = 0
D.menu.forEach((c, ci) => {
  categories.push({ id: catId(ci + 1), name: c.short, sort_order: ci + 1 })
  c.items.forEach(([name, price], i) => {
    items.push({
      id: itemId(++iid), category_id: catId(ci + 1), name,
      description: DESC[name] || c.blurb.split('·')[0].trim() + '.',
      price, is_veg: !nonVeg(name), is_available: !DEMO_SOLD_OUT.has(name), is_popular: popular.has(name), sort_order: i + 1,
      addons: addonsFor(name, c.id), image_path: `/menu/${photoFor(name, c.id)}.webp`,
    })
  })
})
// Combos from the website, as their own category.
const comboCat = catId(D.menu.length + 1)
categories.push({ id: comboCat, name: 'Combos', sort_order: D.menu.length + 1 })
const comboSlug = { 'Morning ritual': 'combo-morning', 'Gym fuel': 'combo-gym', 'Study break': 'combo-study', 'Sweet tooth': 'combo-sweet' }
D.combos.forEach((c, i) => {
  items.push({
    id: itemId(++iid), category_id: comboCat, name: c.name, description: `${c.tag} — ${c.items.join(' and ')}, together for less.`,
    price: c.price, is_veg: !c.items.some(nonVeg), is_available: true, is_popular: false, sort_order: i + 1, addons: [],
    image_path: `/menu/${comboSlug[c.tag] || 'combo-morning'}.webp`,
  })
})

const catalog = {
  settings: { cafe_name: 'Neelaryan', is_open: true, closed_message: "We're closed right now. Please check back soon.", upi_id: 'demo.neelaryan@exampleupi', upi_payee_name: 'Neelaryan' },
  tables: Array.from({ length: 12 }, (_, i) => `T${i + 1}`),
  categories,
  items,
}
writeFileSync(resolve(root, 'src/data/catalog.json'), JSON.stringify(catalog, null, 2) + '\n')
console.log(`Wrote src/data/catalog.json — ${categories.length} categories, ${items.length} items, ${aid} add-ons`)
console.log('Photos needed:', [...new Set(items.map((i) => i.image_path))].join(' '))
