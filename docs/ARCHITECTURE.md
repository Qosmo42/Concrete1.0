# System Architecture (`/docs/ARCHITECTURE.md`)

## 1. High-Level Architecture

```mermaid
flowchart LR
    U["Browser (Next.js App Router)"] -->|REST JSON + Bearer JWT| B["Backend API (Express + TS)"]
    U <-->|WebSocket (Phase 3)| S["Socket.io Server"]
    B --> DB[("SQLite / PostgreSQL via Prisma")]
    S --> DB
    B -.->|Phase 4 HTTP Contract| AI["AI Advisor & Comparator (/ai)"]
```

## 2. Database Schema (Prisma)

Designed for **SQLite** in local development (`file:./dev.db`) and **PostgreSQL** in production (single-line provider swap in `backend/prisma/schema.prisma`).

```mermaid
erDiagram
    User ||--o{ RefreshToken : has
    User ||--o{ Product : sells
    User ||--o{ CartItem : owns
    User ||--o{ Order : places
    User ||--o{ Message : sends
    Product ||--o{ CartItem : in
    Product ||--o{ OrderItem : referenced_by
    Order ||--o{ OrderItem : contains

    User {
        string id PK
        string name
        string email UK
        string passwordHash
        string role "CUSTOMER | SELLER | ADMIN"
        string avatarUrl
        string shippingAddress
        datetime createdAt
        datetime updatedAt
    }
    RefreshToken {
        string id PK
        string tokenHash UK
        string userId FK
        datetime expiresAt
        datetime revokedAt
    }
    Product {
        string id PK
        string title
        string slug UK
        string description
        float price
        string category
        string imageUrl
        int stock
        float rating
        int reviewCount
        string sellerId FK
        datetime createdAt
    }
    CartItem {
        string id PK
        string userId FK
        string productId FK
        int quantity
    }
    Order {
        string id PK
        string userId FK
        string status "PENDING | CONFIRMED | SHIPPED | DELIVERED"
        float totalAmount
        string shippingName
        string shippingAddress
        string shippingCity
        string shippingPostalCode
        string paymentMethod
        string paymentRef
        datetime createdAt
    }
    OrderItem {
        string id PK
        string orderId FK
        string productId FK
        int quantity
        float unitPrice
    }
    Message {
        string id PK
        string roomId
        string senderId FK
        string content
        datetime createdAt
    }
```

## 3. REST API Specification

All endpoints return `{ success, data, message, error }`.

### Health
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Server liveness & timestamp |

### Auth (`/api/auth`)
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register user (`CUSTOMER` or `SELLER`), returns `{ user, accessToken, refreshToken }` |
| `POST` | `/api/auth/login` | Public | Authenticate credentials, returns `{ user, accessToken, refreshToken }` |
| `POST` | `/api/auth/refresh` | Public | Rotate refresh token and issue fresh `{ accessToken, refreshToken }` |
| `POST` | `/api/auth/logout` | Public/Auth | Revoke refresh token |
| `GET` | `/api/auth/me` | Bearer | Get current authenticated user profile |
| `PATCH` | `/api/auth/me` | Bearer | Update profile (`name`, `avatarUrl`, `shippingAddress`) |

### Products (`/api/products`)
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/products` | Public | List products (`search`, `category`, `minPrice`, `maxPrice`, `minRating`, `sort`, `page`, `limit`) |
| `GET` | `/api/products/:id` | Public | Get single product by ID (with seller info) |
| `POST` | `/api/products` | `SELLER`/`ADMIN` | Create new product |
| `PATCH` | `/api/products/:id` | `SELLER`/`ADMIN` | Update product fields & stock |
| `DELETE` | `/api/products/:id` | `SELLER`/`ADMIN` | Delete product |

### Cart (`/api/cart`)
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/cart` | Bearer | Get current user's cart items & computed subtotal |
| `POST` | `/api/cart/items` | Bearer | Add product `{ productId, quantity }` (upserts quantity) |
| `PATCH` | `/api/cart/items/:itemId` | Bearer | Update item `{ quantity }` (removes if `<= 0`) |
| `DELETE` | `/api/cart/items/:itemId` | Bearer | Remove cart item |

### Orders (`/api/orders`)
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/orders/checkout` | Bearer | Validate stock, process mock payment, create `Order`, decrement stock, clear cart |
| `GET` | `/api/orders` | Bearer | Customers see their own orders; `SELLER`/`ADMIN` see all orders |
| `GET` | `/api/orders/:id` | Bearer | Get order details & items |
| `PATCH` | `/api/orders/:id/status` | `SELLER`/`ADMIN` | Advance order status (`PENDING` -> `CONFIRMED` -> `SHIPPED` -> `DELIVERED`) |

### Messages (`/api/messages` — REST fallback + Phase 3 Socket.io persistence)
| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/messages/:roomId` | Bearer | Fetch chronological message history for a room |
| `POST` | `/api/messages/:roomId` | Bearer | Persist and return a new message in a room |

## 4. JWT Access & Refresh Token Flow

```mermaid
sequenceDiagram
    participant C as Frontend API Client
    participant A as Backend API
    participant DB as Prisma RefreshToken Table

    C->>A: Request with Authorization: Bearer <accessToken>
    alt Access Token Valid
        A-->>C: 200 OK { success: true, data }
    else Access Token Expired (401)
        A-->>C: 401 UNAUTHORIZED
        C->>A: POST /api/auth/refresh { refreshToken }
        A->>DB: Verify hashed token exists, unrevoked, unexpired
        DB-->>A: Valid
        A->>DB: Revoke old token & store new refresh token
        A-->>C: 200 OK { accessToken, refreshToken }
        C->>A: Retry original request with new Bearer token
        A-->>C: 200 OK { success: true, data }
    end
```

## 5. Socket.io Event Contract (Scaffolded in Phase 1, Full UI in Phase 3)

| Direction | Event | Payload | Purpose |
| --- | --- | --- | --- |
| Client -> Server | `chat:join` | `{ roomId: string }` | Join a buyer-seller or support room |
| Client -> Server | `chat:leave` | `{ roomId: string }` | Leave room |
| Client -> Server | `chat:message` | `{ roomId: string, content: string }` | Send a message (persisted to DB + broadcast) |
| Client -> Server | `chat:typing` | `{ roomId: string, isTyping: boolean }` | Broadcast typing indicator |
| Server -> Client | `chat:message` | `MessageDTO` | Real-time delivered message |
| Server -> Client | `chat:typing` | `{ roomId: string, userId: string, name: string, isTyping: boolean }` | Typing indicator update |

## 6. Frontend Route Map (`/frontend/src/app`)

| Route | Phase | Owner | Description |
| --- | --- | --- | --- |
| `/` | Phase 1 | Habibur | Landing page & quick links |
| `/login` | Phase 1 | Habibur | Sign-in form + demo credential helper |
| `/register` | Phase 1 | Habibur | Registration form (`CUSTOMER` / `SELLER`) |
| `/profile` | Phase 1 | Habibur | Account profile & shipping address management |
| `/products` | Phase 2 | Faiyaz | Searchable, filterable product catalog with skeletons |
| `/products/[id]` | Phase 2 | Faiyaz | Product detail view, specs, ratings, add-to-cart |
| `/cart` | Phase 2 | Jabir | Shopping cart item management & totals |
| `/checkout` | Phase 2 | Jabir | Shipping address + mock payment checkout flow |
| `/orders` | Phase 2 | Jabir | Order history & visual status tracker |
| `/dashboard` | Phase 3 | Rishi | Seller/Admin product CRUD, stock & order status manager |
| `/messages` | Phase 3 | Rishi | Real-time buyer-seller/support chat UI (Socket.io + REST) |
