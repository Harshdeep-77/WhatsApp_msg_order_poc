# msg_to_order – WhatsApp Order System (Next.js)

See `AGENTS.md`: this Next.js version (16) has breaking changes. Read `node_modules/next/dist/docs/` before writing Next code.

## What this project is
Customers message the Edquest WhatsApp number, pick a product, enter a quantity and confirm. The order is saved in SQLite as `PENDING` and shown on a web page. An admin clicks **Allocate** to accept/reject pending orders against stock, then **Mark done** when production is finished. The customer gets a WhatsApp message at each step. It is the simplified Next.js rewrite of `../Whatsapp_order_system` (Express + `orders.json`), which is kept only for reference.

## Tech stack
- Next.js 16 (App Router, `cacheComponents: true`), React 19, Tailwind 4, TypeScript
- SQLite via Node's built-in `node:sqlite` (Node 22+), **raw SQL only**, no ORM, no native modules
- WhatsApp Cloud API (Meta Graph API v20.0) via webhook
- Config in `.env.local` (see `.env.local.example`): `WHATSAPP_TOKEN`, `PHONE_NUMBER_ID`, `VERIFY_TOKEN`, optional `DB_PATH`

## Flow
```
WhatsApp -> Meta -> ngrok -> POST /api/webhook -> lib/bot.ts -> SQLite (order = PENDING) -> reply via Graph API
Browser  -> /  (app/page.tsx) -> reads SQLite -> orders table + stock table
Admin "Allocate"  -> allocateStock action -> lib/allocate.ts -> PENDING -> ACCEPTED / REJECTED, stock reduced, WhatsApp message
Admin "Mark done" -> markDone action -> ACCEPTED -> COMPLETED, WhatsApp message
Admin edits stock -> updateStock action
```

## Files
- `app/api/webhook/route.ts` – GET: Meta verification. POST: parses incoming messages, replies 200 immediately, processes them in `after()`.
- `app/page.tsx` – orders table, stock table + counters. Server component; `await connection()` inside `<Suspense>` so the DB is read on every request.
- `app/actions.ts` – server actions: `markDone`, `allocateStock`, `updateStock`.
- `components/` – client components: `auto-refresh.tsx` (`router.refresh()` every 5 s), `mark-done-button.tsx`, `allocate-button.tsx` (pending state via `useFormStatus`).
- `lib/bot.ts` – conversation state machine and message wording.
- `lib/products.ts` – `PRODUCTS` (id -> name) and `DEFAULT_STOCK` (200).
- `lib/allocate.ts` – pure `allocate(orders, stock)` function, no DB.
- `lib/whatsapp.ts` – `sendText`, `sendButtons`, `sendList` (Graph API `fetch`).
- `lib/db.ts` – opens `data/orders.db`, creates tables, all SQL queries. Connection cached on `globalThis` for dev hot reload.

## Database
- `orders(id, phone, product, quantity, status, reason, created_at)` – `created_at` is UTC.
  - `status`: `PENDING` -> `ACCEPTED` | `REJECTED` -> `COMPLETED` (only ACCEPTED can be completed).
  - `reason` (only when REJECTED): `TOO_BIG` (larger than total stock) or `ALLOCATED` (stock used up by larger orders).
- `stock(product, quantity)` – units available per product, seeded with `DEFAULT_STOCK`. Reduced only at allocation, not when the order is placed.
- `sessions(phone, step, product, qty)` – per-customer chat state (`PRODUCT` -> `QTY` -> `CONFIRM`), stored in the DB so restarts don't lose it. Deleted when the chat finishes.
- `lib/db.ts` migrates older DBs by adding the `reason` column.

## Conversation flow
1. `hi / hello / hey / menu / start` (any time) restarts: welcome + product list (tap, or type 1-4).
2. Product chosen -> ask quantity. Must be a whole number > 0 and not above current stock of that product, otherwise the bot refuses and waits for a new number.
3. Show `Product × Qty` with Confirm / Change / Cancel buttons. Confirm inserts a `PENDING` order and replies "Order #N Placed". Stock is **not** reduced yet.
4. Interactive replies arrive as ids (`p1`-`p4`, `confirm`, `change`, `cancel`) and go through the same `handleMessage` as typed text.

## Allocation (Option A)
Per product, pending orders are sorted biggest quantity first (ties: older id first). Each order that fits in the remaining stock is ACCEPTED, the rest are REJECTED. `applyAllocation` does it in one transaction (statuses + stock subtraction, never below 0). Customers get a Confirmed or Rejected message. Orders can't be partially filled.

## Message style (user preference)
Short and clean. A few emojis. No "Step 1 of 3" labels, no long detail blocks.

## Gotchas
- Cache Components: any DB read in a page must happen after `await connection()` inside `<Suspense>`, otherwise it is frozen at build time.
- `node:sqlite` needs `@types/node` v22+ for types and prints an "experimental" warning. Harmless.
- WhatsApp allows free-form messages only within 24 h of the customer's last message. Allocate / "Mark done" after that fails to send (status still updates). Needs an approved message template – not built.
- Stock is checked when ordering and again at allocation, but not reserved in between, so several PENDING orders can together exceed stock; allocation then rejects some.
- Temporary Meta tokens expire in ~24 h (error `190` in the log). Update `.env.local` and restart the server.
- The free ngrok URL changes on every restart; update the callback URL in Meta (`<url>/api/webhook`).
- Don't run `next build` while `npm run dev` is running; they share `.next`.
- The page and admin buttons have **no login**. Add auth before exposing this publicly.

## Run
```
npm install
copy .env.local.example .env.local   # fill in values
npm run dev                          # http://localhost:3000
ngrok http 3000                      # second terminal
```
Webhook URL in Meta: `https://<ngrok-url>/api/webhook`, verify token = `VERIFY_TOKEN`, subscribe to `messages`.

## Possible next steps
- Login for the admin page
- Message templates for allocation / "production done" notifications
- Reserve stock when an order is placed
- Cancel/search/filter on the orders page
