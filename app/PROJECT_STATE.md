# Neelaryan app — Project State

_Last updated: 3 Dec 2026 (IST)._

## Current phase
**Iteration 6: rebranded to Neelaryan inside the website repo (`app/`), plus table service — your bill (tip, split, card), WhatsApp receipt, waiting games, guest Wi-Fi, call a waiter, the floor map with waiter alerts, Admin / Staff logins and a Team settings section.** Not yet deployed for Neelaryan.

## Completed
- Research (reference projects, Supabase/UPI primary docs, yellow-and-black UI/UX research with contrast measurements).
- Product spec, user flows, design review (16 contradictions resolved), design system, mockup plan.
- Database: 2 migrations covering schema, RLS, least-privilege grants, state-machine trigger, kitchen/owner guards, customer RPCs, owner reporting, storage bucket and policies, realtime publication. Seed generated from the shared dataset.
- Frontend:
  - Student: QR table entry, menu (search, categories, popular, sold out), item sheet, cart + checkout, cash/UPI, live tracking, self-cancel, my orders.
  - Staff: login, role-aware nav, live board (chime, timers, conflict handling), UPI verification, cash at handover, cancellations, menu CRUD with photos and add-ons, categories, availability, reports + CSV, settings (open/closed, UPI + test QR, tables, printable QR, staff access).
- Demo backend for interactive mockups and previews (labelled "Demo mode").
- Vercel config with SPA rewrites and security headers (CSP verified in a browser).
- **Iteration 2:**
  - brand intro from the café logo (once per session, skippable, reduced-motion aware, doubles as the loader)
  - 14 real food photos
  - view transitions, staggered reveals, fly-to-cart, order-placed and ready celebrations, kitchen new-order highlight
  - "How it works" footer
  - fixes: toasts blocking taps, nested link/button
  - dev-only sample-history seed
  - scripted walkthrough video

- **Iteration 3:**
  - item and add-on costs (owner-only), snapshotted per order line so later changes never rewrite past profit
  - inventory for batch items: automatic deduction, return on cancel, sold out at zero, received / waste / recount / correction, history, low-stock badge
  - expenses by category; profit & loss (gross, net, margins, prime cost, previous period, per-item profit, CSV) with one food-cost method at a time so ingredients are never counted twice
  - append-only audit log written by database triggers (prices, costs, stock, payments, cancellations, staff, settings, expenses)
  - staff console redesign: sidebar / icon rail / bottom tabs, page headers, period picker, KPI cards with deltas, data tables, drawers
  - single-operator console: the owner handles orders, payments and everything else from one login (cooks don't use the site); one-tap open/close in the header, today's takings on the board, sound prompt, own password change in Settings

- **Iteration 4:**
  - raw materials with free-text names and unit dropdowns (stored in base units g/ml/pcs/packet), purchases that can post to Expenses, usage/waste/counts, history
  - optional recipes per menu item: automatic deduction on sale (one statement-level trigger per order, rows locked in id order), returned on cancel, never blocks ordering; recipe cost → "Use as cost"
  - table service: table QR orders are served at the table (big table label on the board, "Served at T5"), counter QR orders are collected

- **Iteration 5:**
  - offers (percent off, items, days, hours, dates) priced in SQL; `p_expected_total` refuses an order whose total changed since the student looked
  - pre-orders (`scheduled_for`, 15–720 minutes ahead, same café day); board "later" strip; kitchen timing from the due time
  - wait-time estimate (`kitchen_eta`: median time to ready over 14 days + queue)
  - call staff from the table (`service_requests`, de-duplicated, rate-limited, live on the board)
  - feedback after serving (`order_feedback`), owner Feedback page; Order again
  - web push: dependency-free VAPID + aes128gcm Edge Function (checked against the RFC 8291 example), triggered after commit by pg_net; owner alerts (new order, UPI claim, table request) and student "ready" alerts in their language; subscriptions limited to real push services
  - kitchen screen with a secret link (no prices/phones; can only start/finish orders); printable kitchen tickets
  - daily cash closing with history; ingredient usage RPC → shopping list and expected-vs-actual usage check; menu engineering insights
  - English / Hindi / Telugu student UI (Noto fonts loaded only when needed); veg-only filter; installable PWA (student and console manifests), offline page
  - owner console and kitchen screen are code-split (student bundle 731 → 518 kB)

- **Iteration 6 (Neelaryan):**
  - rebrand: logo, navy and gold palette, Manrope + Cormorant Garamond, the café's real 93-item menu and photos, `NL-` order codes, "guests" wording
  - migrations `20261203000001_card_payments` (payment method `card`) and `20261203000002_table_service` (`orders.tip`, `cafe_settings.wifi_name/wifi_password`, `update_my_bill` RPC, guard trigger allows the guest to change only tip and method while unpaid and unclaimed, `sales_summary` and `day_close_summary` with card and tips)
  - guest order page: Your bill (tip chips, split 1–6, UPI / card / cash), WhatsApp receipt, Waiting? Play (quiz, sliding puzzle, Spin & Win once per order, stamp card — content in `src/data/perks.ts`), Free Wi-Fi, Call a waiter
  - staff: Floor page (`/staff/floor`, both roles) with table states and live waiter-alert timers; card collection on the board; Admin / Staff login tabs; Settings → Guest Wi-Fi and Team (roles and access)
  - website footer links to the app once `brand.appUrl` is set (Admin → Website)
  - **Admin → Website** editor (table `site_content`, audited): café details, hours, hero dishes, offers, combos, moods, gallery, seating, ticker, photo uploads; the website loads it live via `js/live.js` with `js/data.js` as fallback
  - walkthrough PDF for the team: `docs/Neelaryan-Guide.pdf`

## Key decisions
Counter pickup only · statuses `placed→preparing→ready→completed` + `cancelled` · payment `unpaid/paid` kept separate, with UPI "customer says paid" shown as a claim only · completion requires paid · paid→unpaid owner-only · device-generated 256-bit order secret (hash stored) for anonymous access · prices computed only in SQL · max 3 open orders per phone · IST business day · navy = identity, gold = action · tips are stored apart from the order total and kept out of sales · game prizes and stamps live on the guest's phone and are honoured by staff by hand.

## Tests executed (all passing)
| Suite | Result |
|---|---|
| Lint | 0 errors (style warnings only) |
| Typecheck, build | pass |
| Unit + component | 68/68 |
| DB/security/business rules on local Supabase | 118/118 (1 skipped) |
| E2E demo (phone + desktop) | 46 passed, 2 skipped (pre-order test skips itself when the run is too late in the day for pickup slots); the one failure was fixed and that test now passes on both |
| E2E local Supabase | not re-run in iteration 6 |
| Production push chain | verified in iteration 5 (Bite & Sip); not yet set up for Neelaryan |

## Outstanding
1. Deploy: Supabase project + Vercel (Root Directory `app`) and the website (repo root), then fill the website's `js/config.js` and set the app/website addresses in **Admin → Website**.
2. Decide the real Spin & Win prizes and reward in `src/data/perks.ts`, and set the guest Wi-Fi in Settings.
3. Set a real UPI ID in Settings and test with ₹1 on a real phone.
4. Change the simple starter passwords; print the table QR codes from the live domain.
5. Enter item costs (Menu) and start logging expenses so Profit & loss reflects reality.
6. Turn on alerts on the owner's phone (Settings → Alerts & app) and place a test order with the screen locked.
7. Manual checks not automatable here: iOS Safari, real UPI apps, paper printing on the actual receipt printer, Hindi/Telugu wording review by a native speaker.
8. Possible later: automatic UPI confirmation (payment gateway), refund tracking, CAPTCHA on ordering, phone-number retention job.
