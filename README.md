
# CampusMart — University Marketplace

CampusMart is a full-stack, multi-vendor university marketplace developed for the Advanced Web Technologies (CSC337) course.

The platform enables students to discover products, browse vendor storefronts, reserve products, manage orders and maintain personal wishlists. Vendors can manage their inventory and orders, while administrators oversee marketplace operations and vendor approvals.

## Live Deployment

- Website: https://campusmart-roan.vercel.app
- Health API: https://campusmart-roan.vercel.app/api/health
- Repository: https://github.com/maliakaijaz537-source/campusmart

## Technology Stack

| Technology | Purpose |
|---|---|
| Next.js 16.5.3 | Full-stack framework and App Router |
| React 19.3.1 | User interface |
| TypeScript | Type-safe application development |
| Tailwind CSS 4 | Responsive styling |
| PostgreSQL | Relational database |
| Prisma 7.10.1 | ORM and database migrations |
| Neon | Hosted PostgreSQL database |
| Vercel | Production hosting |
| Cloudinary | Product image storage |
| Sharp | Image processing |
| Zod | Server-side input validation |
| bcryptjs | Password hashing |
| JOSE | Signed JWT session management |
| Vitest | Unit and integration testing |
| Playwright | End-to-end browser testing |
| Lucide React | Interface icons |
| Faker.js | Synthetic database generation |

## Key Features

### Public Marketplace

- Responsive homepage
- Database-driven product catalogue
- Product search and filtering
- Price and name sorting
- Product pagination
- Dynamic product details
- Hierarchical product categories
- Vendor directory and storefronts
- Live stock availability
- Product ratings and reviews
- Search engine metadata
- XML sitemap and robots configuration

### Buyer Features

- Account registration and authentication
- Personal account dashboard
- Product reservations
- Atomic stock deduction
- Order history and order details
- Reservation cancellation
- Wishlist management
- Reviews for completed purchases

### Vendor Features

- Vendor registration
- Vendor approval workflow
- Vendor dashboard
- Product creation and editing
- Product archiving
- Inventory management
- Product image upload and removal
- Vendor order management
- Order status updates

### Administrator Features

- Administrator dashboard
- Vendor approval
- Marketplace statistics
- Administrative reporting routes
- Role-protected administrative access

## Application Architecture

CampusMart follows a layered architecture using Next.js App Router.

```text
Browser
   |
Next.js App Router
   |
   +-- Server Components
   +-- Client Components
   +-- Route Handlers
   +-- Server Actions
   |
Authentication and Authorization
   |
Validation and Business Logic
   |
Prisma ORM / PostgreSQL Adapter
   |
PostgreSQL Database
```

Product images are processed using Sharp and stored through Cloudinary.

Server Components are used for database-driven rendering, while Client Components are used for interactive features such as search, filters, forms and live stock polling.

## Project Structure

```text
campusmart/
├── docs/
│   ├── architecture/
│   ├── deployment/
│   ├── performance/
│   ├── report/
│   └── testing/
├── prisma/
│   ├── migrations/
│   ├── schema.prisma
│   ├── seed.ts
│   └── seed-production.ts
├── public/
├── scripts/
├── src/
│   ├── actions/
│   ├── app/
│   │   ├── (auth)/
│   │   ├── (marketing)/
│   │   ├── (shop)/
│   │   ├── account/
│   │   ├── admin/
│   │   ├── api/
│   │   ├── vendor/
│   │   ├── layout.tsx
│   │   ├── globals.css
│   │   ├── error.tsx
│   │   ├── global-error.tsx
│   │   ├── not-found.tsx
│   │   ├── sitemap.ts
│   │   └── robots.ts
│   ├── components/
│   ├── generated/
│   └── lib/
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── .env.example
├── next.config.ts
├── prisma.config.ts
├── playwright.config.ts
├── vitest.config.ts
├── package.json
└── README.md
```

## Application Routes

### Public Routes

| Route | Description |
|---|---|
| `/` | Marketplace homepage |
| `/products` | Product catalogue |
| `/products/[id]` | Product details |
| `/categories/[...path]` | Hierarchical categories |
| `/vendors` | Vendor directory |
| `/vendors/[slug]` | Vendor storefront |
| `/help/[[...slug]]` | Help pages |
| `/login` | User authentication |
| `/register` | Account registration |

### Buyer Routes

| Route | Description |
|---|---|
| `/account` | Buyer dashboard |
| `/account/orders` | Order history |
| `/account/orders/[orderId]` | Order details |
| `/account/wishlist` | Saved products |

### Vendor Routes

| Route | Description |
|---|---|
| `/vendor/dashboard` | Vendor dashboard |
| `/vendor/products` | Product inventory |
| `/vendor/products/new` | Create product |
| `/vendor/products/[id]/edit` | Edit product |
| `/vendor/orders` | Vendor order management |

### Administrator Routes

| Route | Description |
|---|---|
| `/admin` | Administrator dashboard |
| `/admin/vendors` | Vendor management |
| `/admin/reports` | Administrative reports |

## Rendering and Caching

CampusMart combines multiple Next.js rendering strategies.

| Feature | Rendering strategy |
|---|---|
| Help pages | Static generation |
| Homepage | Incremental static regeneration |
| Vendor storefronts | Cached rendering and revalidation |
| Product details | Cached product content |
| Product catalogue | Server-rendered query-dependent results |
| Categories | Static parameters and cached rendering |
| Account dashboards | Dynamic server rendering |
| Vendor dashboards | Dynamic server rendering |
| Admin dashboards | Dynamic server rendering |
| Live stock | Client-side polling |
| Product reviews | Suspense-based streaming |

Marketplace cache configuration uses a 60-second revalidation interval.

Cache tags support targeted invalidation after marketplace mutations.

Private user information and live stock data are not placed in shared public caches.

## Database Design

The relational database contains the following principal entities:

| Entity | Purpose |
|---|---|
| User | Authentication and user roles |
| Vendor | Vendor storefronts |
| Category | Hierarchical product classification |
| Product | Marketplace inventory |
| ProductImage | Product image references |
| Order | Customer orders |
| OrderItem | Products belonging to orders |
| Review | Customer ratings and feedback |
| Wishlist | Saved products |

### Entity Relationships

```text
User       1 ---- N Vendor
User       1 ---- N Order
User       1 ---- N Review
Vendor     1 ---- N Product
Category   1 ---- N Product
Category   1 ---- N Category
Product    1 ---- N ProductImage
Order      1 ---- N OrderItem
Product    1 ---- N OrderItem
Product    1 ---- N Review
User       N ---- N Product (Wishlist)
```

The database uses foreign keys, unique constraints, check constraints and indexes to support data integrity and efficient querying.

## Seed Dataset

The seed scripts generate synthetic marketplace data for development, testing and performance evaluation.

| Entity | Seed quantity |
|---|---:|
| Users | 500 |
| Vendors | 50 |
| Categories | 20 |
| Products | 2,000 |
| Product images | 2,000 |
| Orders | 5,000 |
| Order items | 10,000 |
| Reviews | 1,000 |
| Wishlist entries | 2,000 |
| Total | 20,620 |

The production seed script uses separate administrator and demo passwords supplied through private environment variables.

The dataset is synthetic and does not represent real customer transactions.

## API Endpoints

### Product Catalogue API

```http
GET /api/products
```

Supported query parameters include:

- `q`
- `category`
- `cursor`

The endpoint supports cursor-based pagination.

### Live Stock API

```http
GET /api/products/{id}/stock
```

Returns current product stock and availability without shared caching.

### Cache Revalidation API

```http
POST /api/revalidate
```

Requires the configured secret through the `x-revalidation-secret` header.

Supports controlled invalidation of marketplace cache tags.

### Health API

```http
GET /api/health
```

Checks database connectivity and returns application health information.

Example response:

```json
{
  "status": "healthy",
  "database": "connected",
  "durationMs": 1840
}
```

The duration varies between requests.

## Security

The application implements:

- Password hashing using bcrypt
- Signed JWT authentication sessions
- HTTP-only session cookies
- Secure cookies in production
- SameSite cookie protection
- Role-based route protection
- Server-side authorization checks
- Resource ownership verification
- Zod input validation
- Internal redirect validation
- Protected cache revalidation
- Product image validation
- Environment-based secret management
- Database integrity constraints

User roles include:

- BUYER
- VENDOR
- ADMIN

Authorization is enforced through server-side checks rather than relying exclusively on interface visibility.

## Reservation Concurrency

Product reservations use database transactions and conditional stock updates.

A reservation succeeds only when sufficient stock is available. Stock deduction and order creation occur within the same transaction.

Concurrent requests competing for the final available item are covered by an integration test.

Reservation cancellation uses a conditional order status update to prevent repeated stock restoration.

## Performance Optimization

Implemented performance techniques include:

- Database indexing
- Prisma connection pooling
- Batched relational queries
- Cursor-based API pagination
- Offset pagination for the catalogue
- Server Components
- Limited client-side boundaries
- Incremental static regeneration
- Cache tag invalidation
- Suspense-based streaming
- Next.js image optimization
- Font optimization
- Bundle analysis
- Structured slow-query logging

### Database Benchmark Results

The following measurements were collected using EXPLAIN ANALYZE during development.

| Query | Before | After | Reduction |
|---|---:|---:|---:|
| Product catalogue | 3.433 ms | 0.350 ms | 89.8% |
| Buyer order history | 1.330 ms | 0.380 ms | 71.4% |
| Product reviews | 8.565 ms | 0.438 ms | 94.9% |

These are individual benchmark measurements rather than guaranteed production response times. Database caching, execution conditions and planning overhead may influence the results.

Additional performance evidence belongs in `docs/performance/`.

## Local Installation

### Prerequisites

- Node.js compatible with the installed dependencies
- npm
- PostgreSQL
- Git
- Cloudinary account for image uploads

### Clone the Repository

```bash
git clone https://github.com/maliakaijaz537-source/campusmart.git
cd campusmart
```

Repository access is required if the repository is private.

### Configure Environment Variables

Copy `.env.example` to `.env.local`.

PowerShell:

```powershell
Copy-Item .env.example .env.local
```

Configure the following variables:

```env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/campusmart"
AUTH_SECRET="YOUR_PRIVATE_AUTH_SECRET"
REVALIDATION_SECRET="YOUR_PRIVATE_REVALIDATION_SECRET"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
CLOUDINARY_CLOUD_NAME="YOUR_CLOUD_NAME"
CLOUDINARY_API_KEY="YOUR_API_KEY"
CLOUDINARY_API_SECRET="YOUR_API_SECRET"
```

Use strong random secrets and never commit actual credentials.

Create a local PostgreSQL database named `campusmart` before running migrations.

### Install Dependencies

```bash
npm install
```

### Generate Prisma Client

```bash
npx prisma generate --config ./prisma.config.ts
```

### Apply Database Migrations

```bash
npx prisma migrate deploy --config ./prisma.config.ts
```

### Seed the Local Database

```bash
npx prisma db seed --config ./prisma.config.ts
```

The seed script requires an empty local CampusMart database.

### Start the Application

```bash
npm run dev
```

Open:

http://localhost:3000

### Production Build

```bash
npm run build
npm run start
```

## Automated Testing

CampusMart includes unit, integration and end-to-end tests.

### Unit Tests

- Authentication validation
- Product validation
- Safe redirect validation
- Session security
- Role-based authorization
- Resource ownership checks

### Integration Tests

- Successful product reservations
- Insufficient stock handling
- Invalid reservation quantities
- Unavailable product handling
- Concurrent stock reservations
- Reservation cancellation
- Order ownership protection
- Duplicate cancellation prevention

### End-to-End Testing

The Playwright buyer journey covers:

1. Account registration
2. Product browsing
3. Product selection
4. Product reservation
5. Order details
6. Order history

### Test Commands

```bash
npm run test:unit
npm run test:integration
npm test
npm run test:coverage
npm run test:e2e
```

Install the Playwright browser if required:

```bash
npx playwright install chromium
```

Integration and end-to-end tests require an isolated PostgreSQL database named `campusmart_test`.

Configure `.env.test`, apply the test database migrations and prepare the end-to-end fixtures before running database-dependent tests.

```bash
npx prisma migrate deploy --config ./prisma.test.config.ts
```

Run the application against the test database before executing Playwright tests.

Never run destructive test fixtures against the production database.

Final test execution results should be recorded in `docs/testing/`.

## Production Deployment

CampusMart is deployed using:

- GitHub for source control
- Vercel for application hosting
- Neon for PostgreSQL hosting
- Cloudinary for image storage

The production database uses a pooled PostgreSQL connection for application queries and a direct connection for migrations and initial seeding.

Production credentials are managed through environment variables rather than committed to source control.

Prisma Client generation is configured through the package postinstall script.

### Deployment Verification

- Production build completed successfully.
- Production domain assigned.
- Database health endpoint returned a healthy status.
- Database connectivity confirmed.

Production URL:

https://campusmart-roan.vercel.app

## Error Handling and Monitoring

The application includes:

- Route-level loading states
- Route-level error boundaries
- Global error handling
- Custom not-found pages
- Structured server logging
- Database health monitoring
- Slow database operation warnings

Database operations exceeding the configured 100 ms threshold produce structured warning logs.

## Documentation and Evidence

```text
docs/
├── architecture/
├── deployment/
├── performance/
├── testing/
└── report/
```

These directories are intended to contain architecture diagrams, deployment screenshots, database execution plans, performance measurements, test evidence and the final project report.

## Known Limitations

- Seeded product images use placeholder assets.
- The application focuses on product reservations rather than online payment processing.
- Production response times may vary due to network latency and cold starts.
- Seeded buyer and vendor accounts share a private demonstration password.
- Final Lighthouse measurements, ISR evidence and automated test results must be verified against the submission evidence.

## Academic Project Information

- Course: Advanced Web Technologies
- Course Code: CSC337
- Project: CampusMart
- Application Type: Full-stack multi-vendor university marketplace

## AI Assistance Disclosure

AI-assisted development tools, including ChatGPT, were used extensively for architecture guidance, code generation, implementation support, debugging, testing guidance and documentation.

The submitted implementation should be reviewed and understood by the project author, including its database design, security controls, rendering strategies and business logic.

## License

Developed for academic and educational purposes.
