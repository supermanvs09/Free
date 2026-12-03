# Neelaryan — table ordering, floor and café management

Guests scan the QR on their table, order and pay from their phone, and the food is brought to that table (orders from the counter QR are collected at the counter). While they wait they can play a quick game, grab the Wi-Fi password, or call a waiter. When they're done they tip, split the bill, pay by UPI, card or cash, get the receipt on WhatsApp and rate the meal.

Two kinds of login run the café:
- **Admin** (role `owner`): everything — orders, floor, menu and costs, offers, inventory and raw materials, sales, closing the day, profit & loss, expenses, insights, feedback, audit log, team and settings.
- **Staff** (role `kitchen`, shown as "Staff"): the live orders board, the floor map with waiter alerts, menu availability and stock.

Cooks can also use the kitchen screen at a secret link, with no account.

This app lives in `app/` of the Neelaryan website repo. It started from the Bite & Sip ordering app and was rebranded with the Neelaryan logo, colours (navy and gold), fonts and the café's real menu (`node scripts/neelaryan-catalog.mjs` builds `src/data/catalog.json` from the website's `js/data.js`).

**Stack:** React 19 · Vite · Tailwind CSS v4 · Supabase (Postgres, Auth, Realtime, Storage) · Vercel.

## Features
- **Guests (no sign-up):**
  - QR table entry with the Neelaryan intro
  - menu with real photos, search, categories and add-ons (extra cheese, ice-cream scoop, extra paneer)
  - one-page checkout (name + mobile), pay by **cash, card or UPI** (QR + deep link)
  - live order tracking (Received → Preparing → Ready → Served), self-cancel before preparation, "My orders" on the device
  - **Your bill:** tip 5 / 10 / 15 % (or none), **split between 1–6 people**, switch between UPI, card and cash until it's paid
  - **receipt on WhatsApp** (falls back to copying the receipt if WhatsApp can't open)
  - **Waiting? Play:** café quiz, sliding-photo puzzle, **Spin & Win** (one spin per order) and a **rewards stamp card**
  - **Free Wi-Fi** card with a copy-password button
  - **Call a waiter** from the table: water, napkins / cutlery, clean the table, pay / bill, other
  - **English, हिन्दी, తెలుగు** for every guest screen (menu item names stay as written), and a **Veg only** filter
  - wait-time estimate, pre-order for later today, offers with the old price struck through
  - **"Notify me when it's ready"** (web push), **rate the meal** (1–5 stars + comment), **Order again**
  - installable app (PWA) with an offline page
- **Staff (and Admin), on the floor:**
  - live board (New → Preparing → Ready) with a sound alert, ticket timers and the amount to collect (tip included)
  - **Floor map:** every table as a circle — free, ordered, cooking, food ready, eating, wants the bill, needs help — with tables busy, orders today and sales today
  - **waiter alerts** with a running timer ("WAITER ALERT · T5 · Water · 01:42") and a Done button; they turn red after 3 minutes
  - card payments collected at the table like cash ("Card · Collect ₹360 & serve")
  - push alerts on a locked phone, printable kitchen tickets, kitchen screen at `/kitchen/<secret>`
- **Admin, running the business:**
  - menu editing (photos, prices, add-ons, categories) with costs and live margins
  - **Inventory:** ready-made items that sell out by themselves; **raw materials** (milk, coffee beans, paneer…) with purchases, use, waste, counts, low-stock warnings and history; optional **recipes** that use stock up on every sale
  - offers, shopping list, usage check, **close the day** (cash, UPI, card and tips), menu insights, feedback, expenses, **profit & loss**
  - sales reports that reconcile cash + UPI + card + unpaid = sales; **tips are kept out of sales** and shown separately
  - **audit log** of every change to prices, costs, stock, payments, staff and settings
  - **Settings:** open / closed, UPI ID with ₹1 test, **guest Wi-Fi**, tables and printable QR codes, **Team** (make someone Admin or Staff, or turn their login off), alerts, kitchen link, own password
- **Security:**
  - prices calculated in the database; the guest can change only the tip and payment method of their own unpaid order (`update_my_bill`), never the total
  - Row Level Security on every table, per-order device secrets for anonymous tracking
  - order and payment state machine enforced by triggers; only staff can mark orders paid
  - costs, expenses, profit, sales and the audit log are Admin-only

## Games, prizes and rewards
Edit `src/data/perks.ts`:
- `QUIZ` — questions in English, Hindi and Telugu
- `SPIN_PRIZES` — the wheel's slices, their chance (`weight`) and colour
- `REWARDS` — how many orders earn the reward, and what it is
- `PUZZLE_IMAGE` — the photo used for the sliding puzzle

Prizes and stamps are **kept on the guest's phone** and claimed by showing the screen to staff, who apply them by hand. They are for fun and goodwill, not a secure loyalty system: only offer prizes the team knows about and is happy to honour.

## Try it in 30 seconds (no accounts)
```bash
git clone https://github.com/supermanvs09/Free.git
cd Free/app
npm install
npm run dev:demo
```
- Guest: <http://localhost:5173/t/T5>
- Admin / Staff: <http://localhost:5173/staff>. The demo accounts (`admin@demo.neelaryan` / `demo-admin`, `staff@demo.neelaryan` / `demo-staff`) are shown on the login page.

Demo mode keeps data in the browser and is labelled on every screen.

## Run with a local Supabase (needs Docker)
```bash
npx supabase start            # applies supabase/migrations and supabase/seed.sql
npx supabase status           # copy API URL + publishable key into .env.local (see .env.example)
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=<local secret key> \
  node scripts/create-staff.mjs --email owner@example.com --name "Owner" --role owner --password '<password>'
npm run dev
```

## Deploy
### Supabase
1. Create a project (Mumbai region recommended).
2. Push the schema:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
3. Optional: run `supabase/seed.sql` in the SQL editor for the starter menu. Then set your real UPI ID in Settings.
4. Authentication: turn **off** "Allow new users to sign up" and set the Site URL to your Vercel URL.
5. Push notifications (optional but recommended):
   - Generate a VAPID key pair (P-256) and a random hook secret, then set function secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (your site URL) and `PUSH_HOOK_SECRET`.
   - Deploy the function: `npx supabase functions deploy push --no-verify-jwt` (needs Docker), or `node scripts/bundle-push.mjs` and upload the single file through the Management API.
   - Tell the database where to send events (SQL editor):
     `update private.app_config set push_url = 'https://<ref>.supabase.co/functions/v1/push', push_secret = '<hook secret>', vapid_public_key = '<public key>';`
   Until this is set, the app simply hides the notification buttons.
6. Create the owner account from your computer (the secret key never goes into Vercel or git). Change its password later from **Settings → Your login**.
   ```bash
   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SECRET_KEY=<secret> \
     node scripts/create-staff.mjs --email admin@bite.local --name "Owner" --role owner
   ```
   Add waiters and cooks the same way with `--role kitchen` (they appear as **Staff**). Staff can sign in with just the username (`admin`), or with a full email address. Roles and access can then be changed in **Settings → Team**.

### Vercel
1. **Add New → Project →** import this repo and set **Root Directory** to `app` (default settings; `vercel.json` handles routing and security headers).
2. Add the environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, then deploy. Without them the site runs in demo mode.
3. Sign in at `/staff/login`. Set the UPI ID and test it with ₹1, add the guest Wi-Fi, then print the table QR codes from Settings.
4. Connect the website: put the Supabase URL and publishable key in the website's `js/config.js`. Then in **Admin → Website → Café details** set the app address (“Use this app”) and the website address, so the site footer links to ordering and the staff login. Everything on the website (details, hours, offers, combos, photos, ticker) is now edited there; menu prices and dish photos come from **Menu**.
5. Deploy the website as a second Vercel project with Root Directory left as the repo root (it is static; no build step).

### Go-live checklist
- Only the publishable key is in Vercel. No secret key anywhere in the repo or browser.
- Public sign-up is off. Only real staff have accounts.
- A real UPI ID is set and tested on a phone.
- QR codes are printed from the final domain.

## Scripts
| Command | Does |
|---|---|
| `npm run dev` / `dev:demo` | Dev server (Supabase from `.env.local` / in-browser demo) |
| `npm run check` | Lint, typecheck, unit + component tests, build |
| `npm run test:db` | Database security and business-rule tests against local Supabase |
| `npm run test:e2e` / `test:e2e:supabase` | Playwright journeys (demo / local Supabase) |
| `npm run staff:create -- --email … --name … --role owner\|kitchen` | Create or update an Admin (owner) or Staff (kitchen) account |
| `npm run seed:generate` | Regenerate `supabase/seed.sql` from `src/data/catalog.json` |
| `npm run site:defaults` | Regenerate `src/data/site-defaults.json` from the website's `js/data.js` (run after editing it) |
| `npm run seed:sample-history` | Local only: add a week of sample orders for reports |

## Project layout
```
src/
  backend/      Backend interface + Supabase and demo implementations
  components/   UI kit, icons, food art, QR, intro, celebrations
  data/         Menu catalog and perks (quiz, Spin & Win prizes, rewards)
  hooks/        Live order tracking and stamps (guest), live board and table calls (staff)
  lib/          Pricing, order rules, stock, profit & loss, audit wording, UPI, validation, reports
  pages/        student/ (guest) and staff/ screens — BillCard, PlayCard, FloorPage
  state/        Cart, device secrets, menu data, staff session
supabase/       config, migrations (schema, security, business rules), seed, functions/push (web push sender)
src/i18n/       Guest text in English, Hindi and Telugu
scripts/        staff accounts, seeds, walkthrough video tooling
tests/          db/ (security, local Supabase) and e2e/ (Playwright)
```
