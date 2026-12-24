# HelpHands Backend Architecture

The backend is a compact Spring Boot 3.3.5 REST service structured around four source files under `com.helphands`:

- `HelpHandsApplication.java` — Spring Boot entrypoint, `SecurityFilterChain`, Bearer token filter, CORS config, and startup data seeder (`CommandLineRunner`).
- `ApiController.java` — REST endpoints under `/api` with Bean Validation record DTOs and transactional operations.
- `Models.java` — JPA entity definitions (`Account`, `Opportunity`, `Application`, `HelpRequest`).
- `Repos.java` — Spring Data JPA repositories, including a pessimistic write lock query for opportunity slot updates.

## Request Flow

```mermaid
flowchart LR
  Client["React Frontend (localhost:5173)"] --> CORS["CORS Filter"]
  CORS --> Token["Bearer Token Filter (OncePerRequestFilter)"]
  Token --> Auth["Spring Security Authorization"]
  Auth --> Ctrl["ApiController (/api/**)"]
  Ctrl --> Repo["Spring Data JPA Repos"]
  Repo --> DB["MySQL 8 (helphands)"]
```

## Entity Overview

```mermaid
erDiagram
  ACCOUNT ||--o{ APPLICATION : submits
  ACCOUNT ||--o{ HELP_REQUEST : creates
  OPPORTUNITY ||--o{ APPLICATION : receives
  ACCOUNT ||--o{ ACCOUNT_SAVED_IDS : saves
  HELP_REQUEST ||--o{ HELP_REQUEST_PLEDGERS : tracks
```

## Slot Concurrency Protection

When a volunteer applies (`POST /api/applications/{id}`) or withdraws (`DELETE /api/applications/{id}`):

1. Both endpoints execute inside `@Transactional`.
2. `Repos.Opportunities.lock(id)` acquires a `PESSIMISTIC_WRITE` row lock (`SELECT ... FOR UPDATE`).
3. Only after holding the lock does the backend check duplicate applications / remaining slots and adjust `availableSlots`.

This prevents two concurrent applicants from overbooking the final available shift slot.

## Startup Seeding

On startup, `CommandLineRunner` executes two idempotent checks:
- If the `opportunity` table has 0 rows, entries are loaded from `src/main/resources/opportunities.json`.
- If `ADMIN_PASSWORD` is non-blank and `admin@helphands.demo` does not yet exist, an `admin` account is created with a BCrypt-hashed password.
