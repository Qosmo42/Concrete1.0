# Phase 1 Backend-to-Frontend Handoff Contract (`/docs/HANDOFFS.md`)

This document is the single source of truth for **Faiyaz**, **Jabir**, and **Rishi** when building Phase 2 and Phase 3 frontend features against Habibur's Phase 1 backend.

## 1. Local Server URLs

- **Backend API Base URL:** `http://localhost:4000/api` (configured via `NEXT_PUBLIC_API_URL` in `/frontend/.env.local`)
- **Socket.io URL:** `http://localhost:4000` (configured via `NEXT_PUBLIC_SOCKET_URL`)
- **Frontend URL:** `http://localhost:3000`

## 2. Running the Backend Locally

```bash
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma db push
npm run seed
npm run dev
```

## 3. Seeded Demo Accounts

| Role | Name | Email | Password |
| --- | --- | --- | --- |
| `SELLER` | Habibur Store Admin | `seller@shopai.dev` | `Password123!` |
| `CUSTOMER` | Alice Customer | `alice@shopai.dev` | `Password123!` |
| `CUSTOMER` | Bob Shopper | `bob@shopai.dev` | `Password123!` |

Seeded database also includes **6 sample products** across `Electronics`, `Audio`, `Wearables`, `Home Office`, and `Accessories`.

## 4. Using the Frontend API Client (`src/lib/api.ts`)

Do **not** write raw `fetch()` calls with manual token handling. Always import `api` from `@/lib/api`:

```ts
import { api } from "@/lib/api";
import type { Product, CartResponse, Order } from "@/types/api";

// Public GET
const products = await api.get<{ items: Product[]; total: number; page: number; totalPages: number }>(
  "/products?category=Electronics&sort=price_asc"
);

// Authenticated POST (Bearer token + auto-refresh handled automatically)
await api.post("/cart/items", { productId: "...", quantity: 1 });
```

## 5. Endpoint Quick Reference

### Auth (Habibur — Hardened & Tested)
- `POST /api/auth/register` — Body: `{ name, email, password, role?: "CUSTOMER" | "SELLER" }` (`ADMIN` self-assignment blocked)
- `POST /api/auth/login` — Body: `{ email, password }` -> `{ user, accessToken, refreshToken }`
- `POST /api/auth/refresh` — Body: `{ refreshToken }` (atomic DB rotation; reused/concurrent tokens rejected with `401`)
- `POST /api/auth/logout` — Body: `{ refreshToken? }` (idempotent; revokes stored refresh token)
- `GET /api/auth/me` (`requireAuth`) — Returns sanitized `User` (no `passwordHash`)
- `PATCH /api/auth/me` (`requireAuth`) — Body: `{ name?, avatarUrl?, shippingAddress? }` (`avatarUrl` restricted to `http://` / `https://`)
- `POST /api/auth/change-password` (`requireAuth`) — Body: `{ currentPassword, newPassword }`, revokes all prior refresh tokens, returns fresh `{ user, accessToken, refreshToken }`

### Products (Faiyaz & Rishi)
- `GET /api/products` — Query params: `search`, `category`, `minPrice`, `maxPrice`, `minRating`, `sort` (`newest` | `price_asc` | `price_desc` | `rating_desc`), `page`, `limit`
  - Returns: `{ items: Product[], total: number, page: number, limit: number, totalPages: number, categories: string[] }`
- `GET /api/products/:id` — Returns single `Product` (including `seller: { id, name, email }`)
- `POST /api/products` (`SELLER`/`ADMIN`) — Body: `{ title, description, price, category, imageUrl?, stock, rating? }`
- `PATCH /api/products/:id` (`SELLER`/`ADMIN`) — Partial update of product fields
- `DELETE /api/products/:id` (`SELLER`/`ADMIN`) — Deletes product

### Cart (Faiyaz "Add to Cart" & Jabir `/cart`)
- `GET /api/cart` — Returns `{ items: CartItem[], itemCount: number, subtotal: number }`
- `POST /api/cart/items` — Body: `{ productId: string, quantity: number }`
- `PATCH /api/cart/items/:itemId` — Body: `{ quantity: number }` (setting `0` deletes the item)
- `DELETE /api/cart/items/:itemId` — Removes item

### Orders (Jabir `/checkout` & `/orders`, Rishi `/dashboard`)
- `POST /api/orders/checkout` — Body: `{ shippingName, shippingAddress, shippingCity, shippingPostalCode, paymentMethod }` (`CARD` | `MOCK_WALLET` | `COD`)
  - Returns created `Order` with `items` and mock `paymentRef`
- `GET /api/orders` — Returns `Order[]` (own orders for `CUSTOMER`; all orders for `SELLER`/`ADMIN`)
- `GET /api/orders/:id` — Returns single `Order` with `items`
- `PATCH /api/orders/:id/status` (`SELLER`/`ADMIN`) — Body: `{ status: "PENDING" | "CONFIRMED" | "SHIPPED" | "DELIVERED" }`

### Messages (Rishi `/messages`)
- `GET /api/messages/:roomId` — Returns `Message[]` ordered oldest-to-newest
- `POST /api/messages/:roomId` — Body: `{ content: string }`, returns created `Message`
- Socket.io events on `http://localhost:4000`: `chat:join`, `chat:leave`, `chat:message`, `chat:typing`
