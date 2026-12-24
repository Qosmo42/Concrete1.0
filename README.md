# Noqta POS | نقطة

Bilingual point-of-sale app with checkout, printable invoices and daily sales reports.

![Dashboard](docs/screenshots/main.png)

*Dashboard preview with sample data.*

## Requirements

- Node.js 20.9 or newer and npm.
- PostgreSQL on `127.0.0.1:55433`, or a dedicated local PostgreSQL database configured in `.env`.
- Git.

## Setup

```powershell
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Set `DATABASE_URL` in `.env` to the dedicated Noqta development database. Do not reuse another project's database or commit `.env`.

```env
DATABASE_URL="postgresql://postgres:YOUR_LOCAL_PASSWORD@127.0.0.1:55433/noqta_dev?schema=public"
```

Start the app:

```powershell
npm run dev
```

Open the URL printed by Next.js. The default is [http://localhost:3000](http://localhost:3000); if that port is occupied, Next.js selects the next available port.

## Database

Validate and generate Prisma Client:

```powershell
npm run prisma:validate
npm run prisma:generate
```

Apply migrations only after checking that `DATABASE_URL` points to your dedicated development database:

```powershell
npm run prisma:migrate
```

The explicit, idempotent development seed creates five categories and twenty synthetic products and no sales. It is restricted to `127.0.0.1:55433/noqta_dev`:

```powershell
npm run db:seed
```

Do not run development migrations or seed commands against production. The checkout migration is additive and must be applied with `npm run prisma:deploy` after confirming the configured local database destination.

## Task 02 functionality

- `/products` lists products in table or card view, with search, category/status/stock filters, sorting, product details, and add/edit/deactivation dialogs.
- `/api/products` supports validated list and create requests; `/api/products/[id]` supports validated read, update, and soft deactivation; `/api/categories` lists categories.
- `/pos` provides searchable products, category filters, exact SKU/barcode keyboard lookup, and a stock-limited cart.
- Fixed and percentage discounts update totals using integer minor currency units. Percentage discounts are rounded half-up to the nearest minor unit.
- Checkout retrieves current prices and stock on the server, records a sale atomically, and deducts stock only after a successful transaction. Duplicate checkout request IDs are idempotent.
- Sale-level fixed and percentage discounts use integer minor currency units. Fractional minor-unit percentage results are rounded half-up (ties round up).
- Invoice numbers use a database-backed per-business-day sequence. Invoice items keep historical product name, SKU, price, quantity, and line-total snapshots.
- `/sales` provides searchable, filterable, paginated history. `/invoices/[id]` displays snapshots and supports A4 or compact 80 mm browser printing/PDF saving.
- `/` reports database-derived daily sales, payment method totals, recent sales, top products, and seven business days of revenue. `NEXT_PUBLIC_BUSINESS_TIME_ZONE` configures business-day boundaries and defaults to `Asia/Hebron`.
- Language, theme, and invoice layout preferences are stored in the browser; sales and inventory remain in PostgreSQL.
- This is a local single-store training application. It is not suitable for public production use without access control and additional operational safeguards.
- Product and cart data are not stored in browser Local Storage. Only language and theme preferences use browser storage.

The development database must have the initial Prisma migration applied before using product APIs. `npm run test:integration` verifies that `.env` points to the dedicated local `noqta_dev` database, then directs migrations and product/sales integration tests to the separate `noqta_test` database. It does not reset either database.

## Project structure

- `src/app` — App Router pages and API handlers.
- `src/components/layout`, `src/components/products`, `src/components/pos`, `src/components/invoices`, `src/components/sales`, `src/components/dashboard` — application shell and business interfaces.
- `src/components/ui`, `src/components/shared` — reusable UI primitives and dialogs.
- `src/context`, `src/hooks` — preferences and in-memory cart state.
- `src/i18n`, `src/config` — translations and application configuration.
- `src/lib` — validation, financial calculations, preference storage, ILS formatting, and business-time utilities.
- `src/server` — server-only Prisma client, atomic checkout service, and safe API responses.
- `prisma` — schema, migrations, and explicit local seed.
- `src/tests` — unit, component, and opt-in database integration tests.

Routes: `/`, `/pos`, `/products`, `/sales`, `/invoices/[id]`, and `/settings`. APIs include `/api/sales`, `/api/sales/[id]`, and `/api/dashboard/daily` in addition to product and category endpoints.

## Development checks

```powershell
npm run lint
npm test
npm run test:integration
npm run build
npm audit
```
