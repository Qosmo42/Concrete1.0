# KrishiHaat API

Express + MongoDB server for the KrishiHaat farm-to-home harvest pre-order platform.

## What this service does

- BetterAuth (MongoDB adapter) handles Google/social identity, while the handoff endpoints issue signed JWTs for role-based access.
- Six feature modules (`auth`, `crop`, `batch`, `order`, `payment`, `ai`) expose a single `/api` surface.
- Exactly five business collections are used: `users`, `crops`, `batches`, `orders`, `payments`.
- Browse supports server-side search, crop/category/district filters, sort, and 9-item pagination.
- Order confirmation is protected by a conditional atomic stock update so a batch can never be oversold.
- SSLCommerz sandbox checkout is used when credentials are configured; otherwise a local simulated checkout keeps the flow testable.
- Gemini is server-only with a deterministic, grounded fallback when no key is present.

## Setup

```bash
cd server
npm install
cp .env.example .env
# edit .env and set MONGODB_URI plus real secrets/keys when available
npm run seed
npm run dev
```

`npm run seed` is idempotent: it creates missing demo users, crops, batches, orders, and payment records without duplicating them. It needs a working `MONGODB_URI`.

### Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@krishihaat.test` | `Demo@123` |
| Verified operator | `operator1@krishihaat.test` | `Demo@123` |
| Buyer | `buyer@krishihaat.test` | `Demo@123` |

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Watch mode via `node --watch src/server.js` |
| `npm start` | Production-style start |
| `npm run seed` | Seed demo data into MongoDB |
| `npm test` | Node test runner (19 request/schema/upload tests) |

## Environment variables

Copy `.env.example` to `.env`. Important values:

- `PORT`, `NODE_ENV`, `API_URL`, `CLIENT_URL` — server and client URLs.
- `MONGODB_URI`, `DB_NAME`, `MONGODB_TX` — MongoDB connection and optional transaction flag.
- `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `TRUSTED_ORIGINS` — auth signing and trusted origins.
- `COOKIE_SAMESITE`, `COOKIE_SECURE` — cross-origin session cookies; use `none`/`true` in production.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — optional; blank disables Google OAuth.
- `SSL_IS_LIVE`, `SSL_STORE_ID`, `SSL_STORE_PASSWORD`, `SSL_SUCCESS_URL`, `SSL_FAIL_URL`, `SSL_CANCEL_URL`, `SSL_IPN_URL` — SSLCommerz sandbox. Blank store credentials select the local mock checkout.
- `GEMINI_API_KEY`, `GEMINI_MODEL` — server-only AI key; blank keeps the grounded fallback.
- `IMGBB_API_KEY` — server-only ImgBB key for profile, crop and batch photo uploads; blank disables uploads with a clear 503 message while manual URLs still work.

Never commit `.env`. Keep real keys out of source control.

## API map

All routes are prefixed with `/api`.

- `GET /health` — liveness probe.
- `POST /auth/register`, `POST /auth/login`, `GET /auth/session`, `POST /auth/logout`, `POST /auth/google` — JWT handoff endpoints registered before BetterAuth.
- `/api/auth/*splat` — BetterAuth native handler (mounted by BetterAuth itself, not under the custom route module).
- `GET /crops`, `GET /crops/:id`, `POST /crops`, `PATCH /crops/:id`, `DELETE /crops/:id` — crop catalog and admin CRUD.
- `GET /batches`, `GET /batches/:id`, `POST /batches`, `PATCH /batches/:id/:action`, `DELETE /batches/:id` — browse and operator batch lifecycle.
- `GET /batches/featured`, `GET /batches/stats` — homepage highlights and dashboards.
- `GET /orders`, `GET /orders/:id`, `POST /orders`, `PATCH /orders/:id/status`, `POST /orders/:id/review` — buyer orders and operator/admin status flow.
- `POST /payment/checkout`, `GET/POST /payment/success`, `GET/POST /payment/fail`, `GET/POST /payment/cancel`, `POST /payment/ipn` — checkout and gateway callbacks.
- `GET /payment/history` — buyer payment history.
- `POST /ai/assistant`, `POST /ai/batch-description` — grounded AI replies and operator copy helper.
- `POST /uploads/image` — signed-in ImgBB proxy for base64/data-URL photos (JPG/PNG/WebP/GIF, max 5 MB); returns the hosted URL.
- `GET /admin/overview`, `GET /admin/users`, `PATCH /admin/users/:id/verify`, `GET /admin/batches`, `GET /admin/transactions` — operator verification and aggregation dashboards.

Browse query parameters: `page` (1-based), `limit` (default 9), `search`, `crop`, `category`, `district`, `sort` (`newest`, `price-asc`, `price-desc`, `harvest-soon`).

## Auth and roles

`auth` verifies `Authorization: Bearer <token>` and re-reads the user from the token email. `role(...)` adds role checks. Public routes are mounted without auth; dashboards use `protect` plus `role('buyer'|'operator'|'admin')`. Payment gateway callbacks are intentionally unauthenticated and validated with `val_id`, amount, and `tran_id`.

## Payments

With store credentials, `POST /payment/checkout` creates a real SSLCommerz sandbox session and redirects the browser to the gateway. Without them, it returns a local `/payment/mock` URL; the mock page posts the same form-shaped success/fail callback to `/api/payment/...` so the rest of the flow is identical.

On success, stock is only deducted when a conditional `Batch.findOneAndUpdate` matches an open batch with enough `availableKg`. If it does not match, the order is cancelled with `refund_pending`, and the valid payment record is retained as a refund trail.

## AI

`src/modules/ai` calls Gemini only when `GEMINI_API_KEY` exists. Responses are constrained to actual catalog/batch data. With no key, a deterministic grounded fallback answers from the same collections, so the UI never depends on an external key during review.

## Images

Image uploads use ImgBB through `POST /api/uploads/image`. The route sits behind JWT and role middleware and has its own 8 MB JSON parser so compressed photos never hit the 1 MB default body limit. It verifies the real image signature from the decoded bytes before calling ImgBB and never exposes `IMGBB_API_KEY` to the browser. Portrait, crop, new-batch, and edit-batch forms use the shared `ImageUploadField`, which also accepts a direct URL or local `/images/...` path.

## Tests

`npm test` covers schema parsing, browse defaults/sort options, and HTTP behaviour for health/auth/browse/order boundaries. Keep it green when changing services or middleware.
