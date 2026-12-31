<div align="center">

<br />

<a href="https://github.com/widushan/Bee2Bix-B2B-Platform">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/images/bee2bix-logo-pdf.jpg">
    <source media="(prefers-color-scheme: light)" srcset="public/images/bee2bix-logo.png">
    <img src="public/images/bee2bix-logo.png" alt="Bee2Bix — B2B Wholesale & Inventory Platform" width="420" />
  </picture>
</a>

<h3><strong>Where Wholesale Supply Meets Retail Velocity</strong></h3>

<p>
  An end-to-end <strong>B2B Wholesale Ordering, Batch Inventory, Credit Control &amp; Retail POS Platform</strong><br />
  uniting Super Admins, Wholesale Distributors, Field Sales Reps, and Retail Shop Owners in one connected ecosystem.
</p>

<p>
  <img src="https://img.shields.io/badge/Laravel-12-FF2D20?style=for-the-badge&logo=laravel&logoColor=white" alt="Laravel 12" />
  <img src="https://img.shields.io/badge/Filament-5-FFB703?style=for-the-badge&logo=filament&logoColor=0B2545" alt="Filament 5" />
  <img src="https://img.shields.io/badge/React-19-0B2545?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
</p>

<p>
  <img src="https://img.shields.io/badge/PHP-8.2%2B-777BB4?style=flat-square&logo=php&logoColor=white" alt="PHP 8.2+" />
  <img src="https://img.shields.io/badge/API-Sanctum_REST_v1-0B2545?style=flat-square&logo=fastapi&logoColor=FFB703" alt="Sanctum REST API v1" />
  <img src="https://img.shields.io/badge/Docker-Render_Ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Ready" />
  <img src="https://img.shields.io/badge/Database-MySQL_%2F_TiDB_Cloud-4479A1?style=flat-square&logo=mysql&logoColor=white" alt="MySQL / TiDB Cloud" />
  <img src="https://img.shields.io/badge/Media-Cloudinary_%2F_Local-3448C5?style=flat-square&logo=cloudinary&logoColor=white" alt="Cloudinary" />
  <img src="https://img.shields.io/badge/License-MIT-FFB703?style=flat-square" alt="MIT License" />
</p>

<p>
  <a href="#-the-bee2bix-hive">Overview</a> &nbsp;·&nbsp;
  <a href="#-role-based-portals--screenshots">Portals &amp; Screenshots</a> &nbsp;·&nbsp;
  <a href="#-order-to-shelf-lifecycle">Workflow</a> &nbsp;·&nbsp;
  <a href="#-core-rest-api-v1">REST API v1</a> &nbsp;·&nbsp;
  <a href="#-getting-started">Quick Start</a> &nbsp;·&nbsp;
  <a href="#-docker--cloud-deployment">Deployment</a> &nbsp;·&nbsp;
  <a href="#-testing--code-quality">Testing</a>
</p>

<br />

</div>

---

## 🐝 The Bee2Bix Hive

**Bee2Bix** replaces fragmented spreadsheets, phone orders, and paper ledgers with a single synchronized B2B supply-chain backbone. From the moment a distributor raises a **Purchase Order** and receives stock via **GRN**, to a retail shop placing a **1-click wholesale re-order**, verifying delivery, breaking bulk cartons into **sub-unit retail stock**, and ringing up walk-in customers on the **built-in POS** — every unit and every rupee stays accounted for in real time.

```mermaid
flowchart LR
    M["🌐 Marketing Site<br/>bee2bix.vercel.app"] -->|Onboarding Intake| API["⚡ Sanctum REST API v1<br/>/api/v1/*"]
    API --> SA["🛡️ Super Admin Portal<br/>/admin · Filament 5"]
    SA -->|Approves & Governs| DIST["🏭 Distributor & Sales Rep Hub<br/>/distributor · Filament 5"]
    DIST -->|Live Catalog & Dispatch| SHOP["🏪 Shop Owner Super-Portal<br/>/shop · React 19 SPA"]
    SHOP -->|Orders, Slips & Returns| DIST
    SHOP -->|Auto-Synced Stock| POS["🧾 Retail POS & Accounts<br/>Billing · Credits · Ledger"]
    API <-->|Mobile Clients| MOB["📱 Shop & Sales Rep<br/>Mobile Apps"]
```

### Why Bee2Bix?

| Pillar | What It Solves |
| :--- | :--- |
| **Unified Multi-Role Routing** | One clean login screen at `/` automatically directs Super Admins, Distributors, Sales Reps, and Shop Owners to their dedicated workspace. |
| **Batch-Level Warehouse Precision** | Track wholesale stock by batch, packaging unit, and GRN — with automatic stock sync into retail shop inventory upon delivery confirmation. |
| **Built-In Credit & Payment Control** | Enforce per-shop wholesale credit limits at checkout, verify uploaded bank slips, and reconcile order payment summaries with zero guesswork. |
| **Shop-Floor Retail POS** | Shop owners don't need a second app — sell loose sub-units from bulk stock, grant customer credit, settle dues, and print POS receipts directly. |
| **Mobile-First REST API v1** | Full Sanctum-authenticated REST API powering Shop Owner, Distributor, Sales Rep, and Admin mobile clients, complete with built-in API docs. |

---

## 🚪 Role-Based Portals & Screenshots

All four platform roles authenticate through the **Unified Login Gateway (`/`)** and are routed automatically based on their role and account status:

| Role | Identifier | Destination | Tech Stack |
| :--- | :--- | :--- | :--- |
| **Super Admin** | `super_admin` | `/admin` | Filament 5 Panel |
| **Distributor** | `distributor` | `/distributor` | Filament 5 Panel |
| **Shop Owner** | `shop_owner` | `/shop` | React 19 + TypeScript + Tailwind CSS v4 SPA |
| **Field Sales Rep** | `sales_rep` | `/distributor` | Role-Scoped Filament 5 Workspace + Mobile API |

---

### 🛡️ 1. Super Admin Portal (`/admin`)
> Platform governance, onboarding pipeline, cross-tenant visibility, and executive P&L analytics.

<div align="center">
  <img src="docs/screenshots/admin-portal.png" alt="Bee2Bix Super Admin Portal Dashboard" width="100%" />
  <br />
  <sub><em>Super Admin Dashboard — Platform Wholesale &amp; Retail POS Volume, 7-Day Activity Chart, Top Distributors &amp; Shop P&amp;L</em></sub>
</div>

<br />

- **Onboarding Pipeline** — Review inbound onboarding submissions (`Onboarding → Submissions`), approve applicants, or directly onboard wholesale distributors (`Distributor Management → Distributors`).
- **Platform-Wide Oversight** — Inspect live cross-tenant activity across **Distributors**, **Shops**, **Orders**, **GRNs**, **Stock**, and **Shop Payments**.
- **Executive Analytics & PDF Reports** — Dedicated **Distributor Analytics & P&L** and **Shop Analytics & P&L** dashboards with downloadable PDF reports (`/admin/analytics/distributor-pdf`, `/admin/analytics/shop-pdf`).
- **Built-In Developer Portal** — Interactive **Developer API Documentation** hosted directly inside the admin panel (`/admin/developer/api-documentation`).

---

### 🏭 2. Distributor Portal (`/distributor`)
> Complete wholesale operations from supplier procurement to last-mile delivery and financial reconciliation.

<div align="center">
  <img src="docs/screenshots/distributor-portal.png" alt="Bee2Bix Distributor Portal Dashboard" width="100%" />
  <br />
  <sub><em>Distributor Dashboard — Wholesale Sales, Gross Profit Margin, Warehouse Stock Value, Sales vs. Collections &amp; Low-Stock Restock Watchlist</em></sub>
</div>

<br />

- **Master Catalog Management** — Manage **Products**, **Categories**, **Brands**, **Measurements**, and **Suppliers** with logo & media uploads.
- **Procurement & Batch Inventory** — Create **Purchase Orders (PO)**, process **Goods Received Notes (GRN)** and **Direct GRNs**, track batch-level stock & packaging units, trigger 1-click `+ PO` restocks, and manage **Supplier Returns** & **Supplier Payments**.
- **Order Fulfillment & Live Pulse** — Process incoming shop orders through `Pending → Accepted → Ready → Dispatched → Delivered`, assign **Sales Reps**, and monitor incoming orders via real-time **Pending Orders Pulse**.
- **Credit Limits & Collections** — Configure retail shop credit ceilings, review & approve/reject uploaded **Shop Payments** (bank slips), handle **Shop Returns**, and generate **PDF Invoices**, **GRN PDFs**, and **CSV/PDF Business Reports**.

---

### 🏪 3. Shop Owner Portal (`/shop`)
> A fast, mobile-responsive React 19 workspace uniting wholesale procurement, retail inventory, POS billing, and shop accounting.

<div align="center">
  <img src="docs/screenshots/shop-owner-portal.jpg" alt="Bee2Bix Shop Owner Portal Dashboard" width="100%" />
  <br />
  <sub><em>Shop Owner Dashboard — Live POS Sales &amp; Net Profit, Shelf Stock Watchlist (with Sub-Unit Tracking), Top-Selling Items &amp; Wholesale Credit</em></sub>
</div>

<br />

- **Wholesale Ordering & Re-Order** — Browse linked distributors' live catalogs, validate available credit limits in real time, place **1-click re-orders**, track deliveries via **Deliveries Pulse** (`Alert On`), confirm receipt, and download PDF invoices.
- **My Stock (Retail Inventory)** — Confirmed wholesale deliveries flow directly into shop stock with batch tracking, stock movement logs, **sub-unit selling** (e.g., `19 Card + 10 Tablet` broken down from wholesale packs), and duplicate product merging.
- **Built-In Retail POS** — High-speed counter billing with product/code search, per-item discounts, **customer credit sales & credit settlement**, bill lookup & voiding, and printable **POS receipts**.
- **Shop Accounts & Finance** — Track daily revenue, expenses, and net profit, view **Order Payments Summaries**, upload bank slips for distributor approval, file return requests, and export financial ledgers to **CSV**.

---

### 🚚 4. Sales Rep Portal (`/distributor` · `sales_rep`)
> Focused field-delivery workspace for assigned orders, OTP-verified drop-offs, COD/payment collections, and live stock visibility.

<div align="center">
  <img src="docs/screenshots/sales-rep-portal.png" alt="Bee2Bix Sales Rep Portal Dashboard" width="100%" />
  <br />
  <sub><em>Sales Rep Dashboard — Out-for-Delivery OTP Queue, Completed Deliveries, Pending Payment Verification &amp; Assigned Orders Table</em></sub>
</div>

<br />

- **Assigned Deliveries Queue** — View and manage all assigned shop orders (`COD` / credit) with live status updates from dispatch to doorstep completion.
- **OTP-Verified Delivery Confirmation** — Track orders **Out for Delivery** awaiting delivery OTP handoff and maintain a verified completed-delivery log.
- **Payment Collections** — Record and track **Shop Payments** awaiting distributor verification and approval right from the field.
- **Live Warehouse Stock Check** — Instant read-only visibility into **Stock** levels and low-stock alerts while visiting retail shops.

---

## 🔄 Order-to-Shelf Lifecycle

```mermaid
sequenceDiagram
    actor Shop as 🏪 Shop Owner
    participant Sys as 🐝 Bee2Bix Core
    actor Dist as 🏭 Distributor / Rep

    Shop->>Sys: Browse catalog & place wholesale order (credit-checked)
    Sys-->>Dist: Real-time Pending Orders Pulse alert
    Dist->>Sys: Accept → Mark Ready → Dispatch with Sales Rep
    Dist->>Sys: Confirm delivery & issue PDF Invoice
    Sys-->>Shop: Deliveries Pulse notification
    Shop->>Sys: Confirm delivery received
    Sys->>Shop: Auto-sync batches into "My Stock" (sub-unit ready)
    Shop->>Sys: Sell via Retail POS & upload bank slip to settle credit
    Dist->>Sys: Approve payment & update shop credit balance
```

---

## ⚡ Core REST API v1

Bee2Bix exposes a versioned, token-authenticated REST API (`/api/v1/*`) powered by **Laravel Sanctum** for mobile apps and external integrations, alongside backwards-compatible onboarding hooks for the marketing website.

<details>
<summary><strong>📡 View REST API v1 Endpoint Groups</strong></summary>

<br />

| Scope | Base Path | Key Capabilities |
| :--- | :--- | :--- |
| **Public & Health** | `/api/v1/health`<br/>`/api/v1/public/onboarding-submissions` | Health checks & marketing website onboarding intake |
| **Authentication** | `/api/v1/auth/*` | Login (`POST /login`), current user (`GET /me`), logout, logout-all devices, change password |
| **Shop Mobile API** | `/api/v1/shop/*` | Overview, deliveries pulse, distributor catalogs, orders (create/confirm/cancel), payments & summaries, returns, stock & movements & merge, POS sales/credits/voids, accounts & expenses, profile |
| **Distributor & Rep API** | `/api/v1/distributor/*` | Dashboard, pending orders pulse, batch stock, order lifecycle (`accept`, `ready`, `dispatch`, `confirm-delivery`, `cancel`), shop payments (`store`, `approve`, `reject`), shops & sales reps |
| **Super Admin API** | `/api/v1/admin/*` | Platform overview, onboarding submissions, distributors, shops, orders, distributor & shop analytics |

> 💡 **Interactive Docs:** Sign in as Super Admin and visit `/admin/developer/api-documentation` for full endpoint schemas and live reference documentation.

</details>

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend Framework** | PHP 8.2+, Laravel 12, Laravel Sanctum 4.5 |
| **Admin & Distributor UI** | Filament 5 (`filament/filament ^5.12`) |
| **Shop Owner SPA** | React 19, TypeScript 7, Tailwind CSS v4, Vite 7, Lucide Icons, Axios |
| **Documents & Media** | DomPDF (`barryvdh/laravel-dompdf`), Cloudinary & Local Storage (`MEDIA_DISK`) |
| **Database & Queue** | MySQL 8 / TiDB Cloud (SSL), Database Sessions, Cache & Queues |
| **DevOps & Runtime** | Multi-stage Docker (`node:20-alpine` + `php:8.2-apache` + OPcache), Render-ready |
| **Testing & Formatting** | PHPUnit 11, Laravel Pint, TypeScript (`tsc --noEmit`) |

---

## 🗂️ Project Structure

```text
B2B-Web-System/
├── app/
│   ├── Filament/
│   │   ├── Resources/                # Super Admin Filament 5 resources
│   │   ├── Pages/ & Widgets/         # Admin Analytics & Platform Overview widgets
│   │   └── Distributor/              # Distributor Portal resources, Direct GRN & Reports
│   ├── Http/Controllers/
│   │   ├── Api/                      # Sanctum REST API v1 (Auth, Distributor, Admin, Onboarding)
│   │   ├── ShopPortalController.php  # Shop ordering, stock, payments, returns & invoices
│   │   ├── ShopPosController.php     # Retail POS billing, credit settlement & accounts
│   │   └── DistributorExportController.php # PDF invoices, GRN PDFs & CSV/PDF reports
│   └── Models/                       # 28 Eloquent domain models (Orders, Batches, POS, etc.)
├── database/
│   ├── migrations/                   # Full B2B catalog, warehouse, shop stock & POS schema
│   └── seeders/                      # Idempotent Super Admin seeder (UserSeeder)
├── docker/
│   └── entrypoint.sh                 # Dynamic $PORT binding, auto-migrate, cache & Apache start
├── docs/screenshots/                 # Portal dashboard screenshots for README showcase
├── public/images/
│   ├── bee2bix-logo.png              # Brand logo (transparent PNG)
│   └── bee2bix-logo-pdf.jpg          # Brand logo for PDF invoices & dark-surface rendering
├── resources/js/shop/                # React 19 + TypeScript Shop Owner SPA modules
│   ├── ShopPortal.tsx                # Main portal shell & wholesale ordering flow
│   ├── ShopDashboardTab.tsx          # KPI overview & live delivery pulse
│   ├── ShopStockTab.tsx              # Batch inventory, sub-units & product merge
│   ├── ShopPosTab.tsx                # Counter POS terminal & credit billing
│   ├── ShopSalesTab.tsx              # Sales history, bill lookup & voids
│   ├── ShopAccountsTab.tsx           # Expenses, P&L ledger & CSV exports
│   └── ShopOrderPaymentsSummaryTab.tsx
├── routes/
│   ├── web.php                       # Unified login, Shop SPA API, PDF & CSV routes
│   └── api.php                       # Core REST API v1 & marketing onboarding endpoints
├── tests/
│   ├── Feature/                      # Super Admin, Distributor, Shop Portal & REST API tests
│   └── Unit/                         # MediaStorage & unit tests
└── Dockerfile                        # 2-stage production build (Vite + PHP 8.2 Apache)
```

---

## 🚀 Getting Started

### Prerequisites

- **PHP 8.2+** with `bcmath`, `gd`, `intl`, `mbstring`, `pdo_mysql`, and `zip` extensions
- **Composer 2**
- **Node.js 20+** & **npm**
- **MySQL 8.0+** (or **TiDB Cloud**)

### Local Setup

```bash
# 1. Clone the repository
git clone https://github.com/widushan/Bee2Bix-B2B-Platform.git
cd Bee2Bix-B2B-Platform

# 2. Install PHP & frontend dependencies
composer install
npm install

# 3. Configure environment & app key
cp .env.example .env
php artisan key:generate
php artisan storage:link

# 4. Run database migrations & seed initial Super Admin
php artisan migrate --seed

# 5. Build assets & launch local server
npm run build
php artisan serve
```

> ⚡ **All-in-One Dev Mode:** Run `composer dev` to start the Laravel server, queue listener, Pail log tailer, and Vite HMR dev server concurrently in a single terminal.

### Environment Configuration (`.env`)

| Variable | Default / Example | Purpose |
| :--- | :--- | :--- |
| `DB_CONNECTION` | `mysql` | Primary database driver (`mysql` / TiDB Cloud) |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `3306` | Database host and port |
| `DB_DATABASE` | `bee2bix` | Database schema name |
| `DB_USERNAME` / `DB_PASSWORD` | `root` / *(empty)* | Local MySQL credentials |
| `MEDIA_DISK` | `public` | Media storage disk (`public` locally or Cloudinary in prod) |
| `CLOUDINARY_CLOUD_NAME` | — | Optional Cloudinary cloud credentials for uploads |
| `MARKETING_WEB_URL` | `https://bee2bix.vercel.app` | Connected Bee2Bix marketing landing site URL |

> 🔐 **Default Super Admin:** Running `php artisan migrate --seed` executes `Database\Seeders\UserSeeder` to provision the initial Super Admin account idempotently. Inspect [`database/seeders/UserSeeder.php`](database/seeders/UserSeeder.php) for the seeded login details and rotate credentials in production.

---

## 🐳 Docker & Cloud Deployment

Bee2Bix ships with a production-hardened, **two-stage `Dockerfile`** tuned for **Render**, **TiDB Cloud (SSL)**, and **Cloudinary**:

1. **Stage 1 (`node:20-alpine`)** — Compiles the React 19 + TypeScript + Tailwind CSS v4 bundle via Vite.
2. **Stage 2 (`php:8.2-apache`)** — Configures OPcache, GD/WebP, Intl, BCMath, TLS CA certs, and Filament assets.
3. **Runtime Entrypoint (`docker/entrypoint.sh`)** — Dynamically binds Apache to `$PORT` (default `10000`), runs `migrate --force`, ensures the Super Admin account exists, caches configs/routes/views/Filament components, and starts Apache.

```bash
# Build production container image
docker build -t bee2bix-platform .

# Run locally with environment file
docker run --rm -p 10000:10000 --env-file .env bee2bix-platform
```

---

## 🧪 Testing & Code Quality

Bee2Bix includes PHPUnit 11 feature and unit tests covering every portal and the REST API v1:

```bash
# Run the full PHPUnit test suite
composer test

# Type-check the React + TypeScript Shop Owner SPA
npm run typecheck

# Format PHP codebase with Laravel Pint
./vendor/bin/pint
```

| Test Suite | Coverage |
| :--- | :--- |
| `OnboardingAndSuperAdminTest` | Public onboarding intake, Super Admin review & distributor approval |
| `DistributorPortalTest` | Catalog, PO/GRN stock batches, orders, payments & distributor reports |
| `ShopOwnerPortalTest` | Wholesale ordering, credit checks, delivery sync, My Stock, POS & accounts |
| `DeveloperApiDocumentationAndRestApiTest` | Sanctum REST API v1 endpoints & Admin Developer API docs |
| `MediaStorageTest` | Local & Cloudinary media resolution |

---

<div align="center">

<br />

<img src="public/web-app-manifest-512x512.png" alt="Bee2Bix Emblem" width="56" />

<p>
  <strong>Bee2Bix B2B Wholesale &amp; Inventory Platform</strong><br />
  Built with 💛 for modern wholesale distributors and retail shop owners.<br />
  <a href="https://bee2bix.vercel.app">Marketing Site</a> &nbsp;·&nbsp;
  <a href="https://github.com/widushan/Bee2Bix-B2B-Platform">GitHub Repository</a>
</p>

<sub>Released under the MIT License.</sub>

</div>
