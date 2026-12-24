# Noqta POS — Progress

## Project 04 · Task 01

- [x] Independent Next.js App Router project and responsive shell.
- [x] English/Arabic translations, RTL/LTR switching, and light/dark/system themes.
- [x] Noqta identity, metadata, icon, and ILS utilities.
- [x] PostgreSQL schema, server-only Prisma client, initial migration, and explicit development seed.
- [x] Dashboard, POS, products, sales, invoice, and settings route foundations.
- [x] Preferences are stored locally; inventory and sales data are not persisted in browser storage.
- [x] Initial migration applied to the dedicated local development database.
- [x] Automated checks and local browser verification.
- [x] Independent Git repository initialized without a commit.

## Project 04 · Task 02

- [x] Validated product list/create/read/update APIs, category listing, and soft product deactivation.
- [x] Product management table/card views, search, filters, sorting, forms, details, and deactivation confirmation.
- [x] POS catalog, category filtering, name/SKU/barcode search, keyboard lookup, and stock-limited in-memory cart.
- [x] Fixed and percentage discounts with safe integer minor-unit calculations and half-up rounding.
- [x] Checkout was initially preview-only; Task 03 adds verified transactional sale creation and stock deduction.
- [x] Focused unit/component tests and integration tests against the separate `noqta_test` database.
- [x] Browser-verified product and cart interactions, Arabic RTL/English LTR, light/dark themes, and responsive layouts from 360px to 1920px.
- [x] Product CRUD API smoke-tested against the dedicated `noqta_dev` database; the unreferenced temporary QA record was removed.
- [x] ESLint, automated tests, production build, and dependency audit pass.

## Project 04 · Task 03

- [x] Checkout modal records Cash/Card/Other payments; cash change and server-validated discounts use integer minor units.
- [x] `/api/sales` validates checkout input, reloads authoritative prices/stock, detects price changes, and uses serializable transactions with conditional stock updates.
- [x] Database-backed checkout idempotency and per-business-day invoice sequencing prevent duplicate sale creation and invoice collisions.
- [x] Sale items store historical product snapshots; invoices display these snapshots and support A4/80 mm print layouts through the browser dialog.
- [x] Sales history API/UI includes validated filters, stable ordering, and pagination.
- [x] Daily dashboard derives revenue, transaction counts, item counts, discounts, payment breakdown, top products, recent sales, and seven business-day charts from PostgreSQL.
- [x] Business-day boundaries use the configured timezone (`Asia/Hebron` by default) and handle daylight-saving changes.
- [x] Settings include saved invoice layout, read-only ILS, timezone display, and the local-training security warning.
- [x] Unit, component, timezone, checkout API, idempotency, concurrency, stock, snapshot, sales history, and dashboard integration coverage added.
- [x] Additive migration applied to the verified `noqta_dev`; a synthetic sale verified invoice totals and stock deduction in isolated `noqta_test`, then all test fixtures were removed.
- [x] Chrome verified cash checkout with percentage discount, invoice snapshots, sales history, dashboard updates, print-hidden controls, Arabic RTL, and responsive layouts at 360px, 768px, 1024px, and 1920px.
- [x] Final automated verification and documentation review completed.
- [x] No commit created; Task 04 not started.

### Task 03 verification

- `npm test`: 27 passed; 7 database-only tests are skipped unless integration testing is enabled.
- `npm run test:integration`: 7 passed against the dedicated `noqta_test` database; no reset was used.
- `npm run lint`: passed.
- `npm run build`: passed.
- `npm audit`: zero vulnerabilities.
- Both databases have all migrations applied. `noqta_dev` retains its 5 categories and 20 products with 0 sales; `noqta_test` has no leftover categories, products, or sales.
- Browser verification used `http://127.0.0.1:3006` against the isolated test database. No console errors remained; print controls/navigation were hidden in print media.
- No commit created; Task 04 not started.
