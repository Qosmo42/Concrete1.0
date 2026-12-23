# ShopAI — AI-Integrated Full-Stack E-Commerce Platform

A university coursework full-stack e-commerce platform built by a 4-person engineering team (**Habibur Rahman**, **Faiyaz**, **Jabir**, and **Rishi**) featuring role-based accounts, product catalog, cart & checkout, order tracking, seller dashboard, real-time messaging, and a Phase 4 AI Smart Product Advisor & Comparator.

## Team & Module Ownership

| Team Member | Modules |
| --- | --- |
| **Habibur Rahman** | Repo scaffolding, Docs, Backend Auth & CRUD APIs, Socket.io server, Frontend Auth UI, Phase 4 AI Service |
| **Faiyaz** | Frontend Product Catalog (`/products`), Search/Filters, Product Details (`/products/[id]`) |
| **Jabir** | Frontend Shopping Cart (`/cart`), Checkout (`/checkout`), Order Tracking (`/orders`) |
| **Rishi** | Frontend Seller/Admin Dashboard (`/dashboard`), Real-Time Messaging UI (`/messages`) |

## Tech Stack

- **Frontend (`/frontend`):** Next.js (App Router, TypeScript), Tailwind CSS, shadcn/ui primitives, Lucide icons, Zod + React Hook Form, Socket.io-client
- **Backend (`/backend`):** Node.js, Express.js (TypeScript), Prisma ORM (SQLite local / PostgreSQL-ready), JWT (Access + Refresh rotation), bcryptjs, Zod, Socket.io
- **AI (`/ai`):** Decoupled AI Smart Shopping Assistant & Product Comparator (Phase 4)

## Quick Start

### 1. Backend (`/backend`)
```bash
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma db push
npm run seed
npm run dev
```
Backend runs at `http://localhost:4000` (health check: `GET /api/health`).

### 2. Frontend (`/frontend`)
```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```
Frontend runs at `http://localhost:3000`.

### Seeded Demo Credentials
- **Seller / Admin:** `seller@shopai.dev` / `Password123!`
- **Customer 1:** `alice@shopai.dev` / `Password123!`
- **Customer 2:** `bob@shopai.dev` / `Password123!`

## Documentation

- [AGENTS.md](./AGENTS.md) — Workspace rules, UI constraints, API envelope, prompt logging & Git attribution
- [docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md) — Editorial/industrial visual design system, tokens & page overrides
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Database schema, REST endpoints, JWT flow, Socket.io contract
- [docs/TEAM_PLAN.md](./docs/TEAM_PLAN.md) — 4-phase roadmap & ownership matrix
- [docs/HANDOFFS.md](./docs/HANDOFFS.md) — Backend-to-frontend handoff contract
- [docs/TEAM_PROMPTS.md](./docs/TEAM_PROMPTS.md) — Copy-paste prompts for Faiyaz, Jabir, and Rishi
- [docs/GIT_WORKFLOW.md](./docs/GIT_WORKFLOW.md) — Branching, PR reviews & Git identity setup
- [docs/PROMPTS_LOG.md](./docs/PROMPTS_LOG.md) — Append-only AI prompt log
- [ai/README.md](./ai/README.md) — Phase 4 AI Advisor & Comparator contract
