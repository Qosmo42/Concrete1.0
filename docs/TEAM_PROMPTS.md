# Team Prompts for Phases 2 & 3 (`/docs/TEAM_PROMPTS.md`)

Copy and paste your assigned prompt into Antigravity when starting your phase. Each prompt enforces strict frontend-only boundaries, Git author attribution, build verification, and prompt logging.

---

## Prompt for Faiyaz — Phase 2: Product Catalog & Product Details

```text
Act as a Senior Frontend Engineer (Faiyaz) working on Phase 2 of our AI-integrated e-commerce platform.

First, read `AGENTS.md`, `/docs/DESIGN_SYSTEM.md`, `/docs/HANDOFFS.md`, and `/frontend/src/types/api.ts`.

### Strict Scope & Rules
- Work ONLY inside `/frontend` (and append to `/docs/PROMPTS_LOG.md` at the end). Do NOT modify `/backend`.
- Follow `/docs/DESIGN_SYSTEM.md` strictly: NO blue/purple/indigo/cyan/magenta or AI gradients; NO sparkle/wand/brain icons; use terracotta (`#B4532A`), forest slate (`#1F4E46`), muted amber (`#A16207`), warm off-white (`#F7F6F3`), hairline borders (`#E5E2DC`), `next/image`, and skeleton loaders.
- Use the existing `@/lib/api` client, `@/context/auth-context`, and `@/components/ui/*` primitives.

### Features to Build
1. **`/products` (`frontend/src/app/products/page.tsx`):**
   - Fetch products from `GET /api/products` with debounced search, category filter pills, min/max price filter, minimum rating filter, and sort selector (`newest`, `price_asc`, `price_desc`, `rating_desc`).
   - Show crisp skeleton loading cards (`< 2s` perceived load) while fetching and a clean empty state with "Reset filters".
   - Product cards with image, category badge, star rating, price, stock status, "View Details" link, and quick "Add to Cart" button (`POST /api/cart/items` with toast/feedback; prompt login if unauthenticated).
2. **`/products/[id]` (`frontend/src/app/products/[id]/page.tsx`):**
   - Fetch product details from `GET /api/products/:id` with loading skeleton and 404 fallback.
   - Display full description, price, stock count, seller info, quantity selector, "Add to Cart" button, and a "Message Seller" link to `/messages?room=product-<id>`.

### Verification & Git Attribution
1. Run `npm run build` inside `/frontend` and ensure zero TypeScript/build errors.
2. Append a concise summary of this prompt and changed files to `/docs/PROMPTS_LOG.md`.
3. Before committing, verify Git identity matches Faiyaz's GitHub account:
   - `git config user.name "<Faiyaz GitHub Name>"`
   - `git config user.email "<faiyaz-github-email>"`
4. Commit on branch `feat/faiyaz-catalog`, push to origin, and open a PR into `main`.
```

---

## Prompt for Jabir — Phase 2: Shopping Cart, Checkout & Order Tracking

```text
Act as a Senior Frontend Engineer (Jabir) working on Phase 2 of our AI-integrated e-commerce platform.

First, read `AGENTS.md`, `/docs/DESIGN_SYSTEM.md`, `/docs/HANDOFFS.md`, and `/frontend/src/types/api.ts`.

### Strict Scope & Rules
- Work ONLY inside `/frontend` (and append to `/docs/PROMPTS_LOG.md` at the end). Do NOT modify `/backend`.
- Follow `/docs/DESIGN_SYSTEM.md` strictly: NO blue/purple/indigo/cyan/magenta or AI gradients; NO sparkle/wand/brain icons; use terracotta (`#B4532A`), forest slate (`#1F4E46`), muted amber (`#A16207`), warm off-white (`#F7F6F3`), and hairline borders (`#E5E2DC`).
- Use the existing `@/lib/api` client, `@/context/auth-context`, `react-hook-form`, `zod`, and `@/components/ui/*` primitives.

### Features to Build
1. **`/cart` (`frontend/src/app/cart/page.tsx`):**
   - Fetch cart via `GET /api/cart` with skeleton state and empty-cart CTA linking to `/products`.
   - Allow incrementing/decrementing item quantity (`PATCH /api/cart/items/:itemId`) and removing items (`DELETE /api/cart/items/:itemId`).
   - Show order summary card (subtotal, estimated shipping, total) with "Proceed to Checkout" button.
2. **`/checkout` (`frontend/src/app/checkout/page.tsx`):**
   - Protected route (redirect to `/login` if not authenticated).
   - Build a Zod + React Hook Form shipping & sandbox payment form (`shippingName`, `shippingAddress`, `shippingCity`, `shippingPostalCode`, `paymentMethod`: `CARD` | `MOCK_WALLET` | `COD`) pre-filled from user's saved profile address when available.
   - Submit to `POST /api/orders/checkout`, display confirmation with `paymentRef`, and redirect to `/orders`.
3. **`/orders` (`frontend/src/app/orders/page.tsx`):**
   - Protected route fetching `GET /api/orders`.
   - Render order cards with line items, total, payment reference, and a 4-step visual status tracker (`PENDING` -> `CONFIRMED` -> `SHIPPED` -> `DELIVERED`).

### Verification & Git Attribution
1. Run `npm run build` inside `/frontend` and ensure zero TypeScript/build errors.
2. Append a concise summary of this prompt and changed files to `/docs/PROMPTS_LOG.md`.
3. Before committing, verify Git identity matches Jabir's GitHub account:
   - `git config user.name "<Jabir GitHub Name>"`
   - `git config user.email "<jabir-github-email>"`
4. Commit on branch `feat/jabir-cart-checkout`, push to origin, and open a PR into `main`.
```

---

## Prompt for Rishi — Phase 3: Seller/Admin Dashboard & Real-Time Messaging UI

```text
Act as a Senior Frontend Engineer (Rishi) working on Phase 3 of our AI-integrated e-commerce platform.

First, read `AGENTS.md`, `/docs/DESIGN_SYSTEM.md`, `/docs/ARCHITECTURE.md`, `/docs/HANDOFFS.md`, and `/frontend/src/types/api.ts`.

### Strict Scope & Rules
- Work ONLY inside `/frontend` (and append to `/docs/PROMPTS_LOG.md` at the end). Do NOT modify `/backend`.
- Follow `/docs/DESIGN_SYSTEM.md` strictly: NO blue/purple/indigo/cyan/magenta or AI gradients; NO sparkle/wand/brain icons; use terracotta (`#B4532A`), forest slate (`#1F4E46`), muted amber (`#A16207`), warm off-white (`#F7F6F3`), and hairline borders (`#E5E2DC`).
- Use the existing `@/lib/api` client, `@/context/auth-context`, `socket.io-client`, `react-hook-form`, `zod`, and `@/components/ui/*` primitives.

### Features to Build
1. **`/dashboard` (`frontend/src/app/dashboard/page.tsx`):**
   - Role-guarded for `SELLER` / `ADMIN` (show clear unauthorized card for `CUSTOMER` or redirect to `/login`).
   - **Product Management tab:** List products from `GET /api/products`, create new product (`POST /api/products`), edit product & stock (`PATCH /api/products/:id`), and delete product (`DELETE /api/products/:id`) with Zod validation.
   - **Order Management tab:** List orders from `GET /api/orders` and allow advancing order status (`PATCH /api/orders/:id/status`) across `PENDING` -> `CONFIRMED` -> `SHIPPED` -> `DELIVERED`.
2. **`/messages` (`frontend/src/app/messages/page.tsx`):**
   - Protected route supporting `?room=<roomId>` query param (default `support-general`) plus a room switcher sidebar.
   - Load message history via `GET /api/messages/:roomId`.
   - Connect via `socket.io-client` to `NEXT_PUBLIC_SOCKET_URL`, emit `chat:join`, `chat:message`, and `chat:typing`, and fall back to `POST /api/messages/:roomId` if the socket is disconnected.

### Verification & Git Attribution
1. Run `npm run build` inside `/frontend` and ensure zero TypeScript/build errors.
2. Append a concise summary of this prompt and changed files to `/docs/PROMPTS_LOG.md`.
3. Before committing, verify Git identity matches Rishi's GitHub account:
   - `git config user.name "<Rishi GitHub Name>"`
   - `git config user.email "<rishi-github-email>"`
4. Commit on branch `feat/rishi-dashboard-chat`, push to origin, and open a PR into `main`.
```
