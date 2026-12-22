# Retail Shop Management System: high-level architecture

[Summary](README.md) · [Overview](overview.md) · [Features](features.md) · **Architecture** · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

A server-rendered Django application with role-based views, a relational database and Chart.js dashboards.

```mermaid
flowchart LR
  OWNER[Owner] --> WEB[Django web app]
  STAFF[Staff] --> WEB
  WEB --> DB[(Database: products, sales, customers, debts, audit log)]
  WEB --> DASH[Dashboard and charts]
```

## Design points

- Permissions decide which screens and prices each user sees
- Every stock change and sale is written to an audit log

This diagram is a simplified, high-level view. Hosts, ports, credentials, database schemas, deployment scripts and internal logic are deliberately left out.

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
