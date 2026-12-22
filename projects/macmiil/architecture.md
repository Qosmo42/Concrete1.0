# Macmiil App: high-level architecture

[Summary](README.md) · [Overview](overview.md) · [Features](features.md) · **Architecture** · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

One multi-tenant API serves several web apps and a desktop till. Each business (tenant) is isolated, and a module switch decides which apps it can use. Background jobs run on a task queue, and the desktop till keeps an on-device queue of sales that syncs when the network returns.

```mermaid
flowchart LR
  subgraph Clients
    POS[Supermarket web POS]
    DESK[Desktop till - Tauri, offline queue]
    IIB[Iibiye retail and wholesale]
    BAK[Bakhaar inventory]
    OWN[Mulkiile owner app]
    ADM[Super admin]
    LOY[Loyalty wallet - PWA]
  end
  POS --> API
  DESK -- sync when online --> API
  IIB --> API
  BAK --> API
  OWN --> API
  ADM --> API
  LOY --> API
  API[Multi-tenant API - FastAPI] --> DB[(PostgreSQL)]
  API --> Q[Task queue - Redis and Celery]
  API --> SMS[SMS provider]
```

## Design points

- Tenant isolation on every record, with module entitlements per business
- Role-based access with JWT sessions
- One ledger of truth: a sale posts to commerce and accounting once; loyalty earns only when the module is on
- Idempotent offline sync so a sale is never counted twice

This diagram is a simplified, high-level view. Hosts, ports, credentials, database schemas, deployment scripts and internal logic are deliberately left out.

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
