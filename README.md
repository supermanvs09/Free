# Neelaryan — café website

A one-page website for **Neelaryan · Crave the goodness**. Plain HTML, CSS and JavaScript — no framework, no build step. Open `index.html` in a browser, or put the folder on any static host (GitHub Pages, Netlify, Vercel, cPanel).


## Live

- Website: https://neelaryan-cafe-nine.vercel.app (Vercel project `neelaryan-cafe`, repo root, no build)
- Ordering app: https://neelaryan-cafe-app-xi.vercel.app (Vercel project `neelaryan-cafe-app`, Root Directory `app`); staff and admin sign in at `/staff/login`
- Database: Supabase project `neelaryan-cafe` (Mumbai). Both Vercel projects redeploy on every push to `main`.

## What's on the page

| Section | Interaction |
|---|---|
| Intro | Gold swash draws under the wordmark, letters rise, steam curls, then the table arrives |
| Rotating table (hero) | 8 signature plates on a round table. Arrows, dashes, drag or tap to turn. **View the dish** zooms the plate and throws its ingredients out around it. `+` adds it to your order |
| Set your own table | Tabs per category, tap `+` and the plate drops onto the table (×2 badge on repeats). Live ticket with total; **Order with my booking** carries the order into the booking form |
| Brew bar | Parallax photo, word-by-word headline, combo cards with savings |
| Inside Neelaryan | Expanding photo strips (hover on laptop, tap/scroll on phone) |
| Shake reel | Pinned section: vertical scroll moves the cards sideways, cards tilt with speed, typing headline, jelly ribbon that ripples and reacts to the pointer |
| Offers | Auto-playing promo slider (arrows, dots, swipe) |
| Menu book | The full printed menu as a 3D book whose pages turn as you scroll, with chapter chips. One page at a time on phones |
| Hot & Cold | Drag handle wipes between a hot and an iced coffee |
| Every day has a mood | Endless strip of tilted cards; hover/tap lifts a card and opens its details |
| Book a table | Day and time chips (from opening hours), seat zones with photos, guests, live reservation ticket with a "Requested" stamp |

## Editing content

Everything lives in **`js/data.js`**: menu (all 12 chapters and prices from the printed menu), signature plates, combos, offers, weekly moods, seat zones, and opening hours.

**Please fill in** in `js/data.js → brand`:
- `address`, `phone`, `instagram`
- `whatsapp` (e.g. `"9198xxxxxxxx"`): when set, a booking request opens WhatsApp with the full reservation and pre-order filled in. Without it the form only shows the confirmation on screen.
- `hours` — currently 7 AM – 11 PM (till 11:30 PM Fri/Sat) as a placeholder.
- `appUrl` — where the ordering app is deployed (see below). When set, the footer gets an "At the café" column: Order from your table, My orders, and Staff & admin login.

The combos, offers and weekly events are sample content — edit or remove them freely.

### Editing from the app (no code)

Once the app is deployed, the owner can change all of this from **Admin → Website** in the app: café details and opening hours, hero dishes, offers, combos, moods, gallery, seating areas and photos. Menu items, prices and dish photos come from **Admin → Menu**. The site reads these from Supabase when it loads (`js/live.js`), and falls back to `js/data.js` if Supabase is not set or can't be reached.

To connect the site, fill in **`js/config.js`** with the Supabase project URL and the **publishable / anon** key (the same values as the app's `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`). Never put the secret / `service_role` key there.

A walkthrough PDF of every feature for the café team is in [`docs/Neelaryan-Guide.pdf`](docs/Neelaryan-Guide.pdf).

## Ordering app (`app/`)

`app/` holds the café's table-ordering and management app (React + Supabase): QR menu at each table, live order tracking, "Your bill" with tip, split and UPI / card / cash, WhatsApp receipts, waiting games, guest Wi-Fi, call a waiter, the kitchen board, the floor map with waiter alerts, inventory and raw materials, sales, profit & loss, and separate **Admin** and **Staff** logins. It uses the same logo, colours and menu as this site. See [`app/README.md`](app/README.md) to run the demo in one command or deploy it (Vercel with Root Directory `app`).

## Files

```
index.html        page structure
css/style.css     theme (navy, gold, ivory), layout, animation states
js/data.js        all content (defaults)
js/config.js      Supabase URL + publishable key for live content
js/live.js        loads live content from Supabase, sanitises it, merges over data.js
assets/dish/      top-down dish cut-outs (transparent WebP, baked shadow)
assets/prop/      ingredient cut-outs that burst out on "View the dish"
js/main.js        interactions
assets/img/       photos + logo
```

The plates on the tables are real top-down photos, cut out with transparent backgrounds and given one shared shadow so they sit on the table like the reference video. Each menu item is mapped to a plate photo by `photoFor()` in `js/main.js`; the eight hero dishes pick theirs with the `photo` key in `js/data.js`. To use your own food photos, shoot them from directly above, remove the background, and save them as square WebPs in `assets/dish/` under the same names. These photos and the atmosphere photos are from Unsplash (free to use under the Unsplash License); swap in your own café photos in `assets/img/` with the same file names when you have them.

## Intro, logo and interactions

- **Intro**: a light cream screen with soft light rays. Your logo (`assets/brand/logo-mark.webp`) wipes in from blur, then a gold shine passes over it. The line beneath rolls through "Crave the coffee / shakes / bowls" and lands on your real tagline (`assets/brand/logo-tag.webp`). The logo then flies into the menu bar and the cream screen lifts to show the spinning table. To change the rolling words, edit the `#lmRoll` spans in `index.html`.
- **Receipt print**: in "Set your own table", tapping **Order with my booking** prints a pre-order receipt out of a slot at the top of the screen.
- **Tear to send**: submitting the booking form opens a reservation ticket. Swiping the scissors along the dotted line tears off the stub and sends the request (to WhatsApp if `brand.whatsapp` is set in `js/data.js`). A plain "tap to send" button is there for keyboard users and anyone who would rather not swipe.
- **Your table pill**: once plates are added, a small pill with the count and total follows you down the page and jumps back to your table.
- **Haptics**: light vibration on add, remove, printing and tearing, on phones that support it (Android). iPhone browsers do not allow websites to vibrate.
- **Reduce Motion**: every animation above respects the system setting.
