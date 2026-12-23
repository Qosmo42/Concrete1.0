# Team Execution Plan (`/docs/TEAM_PLAN.md`)

## Team Roster

| Member | Primary Role | Owned Modules |
| --- | --- | --- |
| **Habibur Rahman** | Tech Lead / Backend & Architecture | Repo scaffolding, Docs, Backend Auth & CRUD APIs, Socket.io server, Frontend Auth UI & route shells, Phase 4 AI Service |
| **Faiyaz** | Frontend Engineer (Discovery) | `/products` catalog, search, filters, sorting, loading skeletons, `/products/[id]` product details |
| **Jabir** | Frontend Engineer (Commerce) | `/cart`, `/checkout` (shipping + mock payment), `/orders` history & status tracker |
| **Rishi** | Frontend Engineer (Operations & Real-Time) | `/dashboard` (Seller/Admin product CRUD & order management), `/messages` real-time chat UI |

---

## 4-Phase Roadmap

### Phase 1 — Foundation, Docs, Backend APIs & Auth UI (Current — Completed Today)
- **Owner:** Habibur Rahman
- **Deliverables:**
  - Root `AGENTS.md`, `README.md`, `/docs/ARCHITECTURE.md`, `/docs/TEAM_PLAN.md`, `/docs/HANDOFFS.md`, `/docs/TEAM_PROMPTS.md`, `/docs/GIT_WORKFLOW.md`, `/docs/PROMPTS_LOG.md`, `/ai/README.md`.
  - `/backend`: Express + TypeScript + Prisma (SQLite/PostgreSQL-ready) + Zod + JWT Auth + Products, Cart, Orders, Messages APIs + Socket.io bootstrap + seed script.
  - `/frontend`: Next.js App Router + Tailwind + shadcn/ui primitives + typed API client with Bearer auto-refresh + Auth Context + `/login`, `/register`, `/profile` + skeleton route shells.

### Phase 2 — Customer Shopping Experience (Parallel Frontend Sprint)
- **Habibur Rahman (Auth Hardening & Automated QA):**
  - Hardened `/backend` Auth (`POST /api/auth/change-password`, atomic refresh-token rotation, `http`/`https`-only `avatarUrl` validation).
  - Hardened `/frontend` Auth (shared Zod schemas & open-redirect protection in `src/lib/auth.ts`, `subscribeAuthFailure` sync, refresh-only session restore, password visibility toggles, `/profile` Security & Password card).
  - Added automated test suites: `backend/tests/auth.test.ts` (9/9 passing) and `frontend/tests/auth.test.ts` (5/5 passing).
- **Faiyaz (`feat/faiyaz-catalog` — Merged PR #1):**
  - Replaced `/products` and `/products/[id]` route shells with full catalog browsing, debounced search, category/price/rating filters, sort controls, `< 2s` skeleton loading states, and detailed product pages with "Add to Cart".
- **Jabir (`feat/jabir-cart-checkout`):**
  - Replace `/cart`, `/checkout`, and `/orders` route shells with live cart quantity updates/removal, shipping form + sandbox/mock payment selector (Zod + React Hook Form), and order tracking timeline (`PENDING` -> `CONFIRMED` -> `SHIPPED` -> `DELIVERED`).

### Phase 3 — Seller Operations & Real-Time Messaging
- **Rishi (`feat/rishi-dashboard-chat`):**
  - Replace `/dashboard` with Seller/Admin product CRUD table, create/edit/delete dialogs, stock controls, and order status progression controls.
  - Replace `/messages` with live buyer-seller/support chat UI wired to Socket.io + REST fallback.
- **Habibur Rahman (`feat/habibur-realtime-wiring`):**
  - Harden backend Socket.io JWT handshake, room authorization, and live typing/read events alongside Rishi's UI.

### Phase 4 — Headlining AI Feature & Final QA
- **Habibur Rahman + Full Team (`feat/habibur-ai-advisor`):**
  - Implement `/ai` Smart Shopping Assistant & Product Comparator service (natural-language product recommendation + side-by-side spec/value comparison).
  - Add floating AI Assistant Drawer in `/frontend`.
  - Final integration QA, Lighthouse/load-time checks (`< 2s`), updated `README.md`, and final coursework submission verification.
