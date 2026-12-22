# Grocery & Supermarket Management System: high-level architecture

[Summary](README.md) · [Overview](overview.md) · [Features](features.md) · **Architecture** · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

A Django application split into apps for grocery, supermarket, sales and users, packaged for container deployment.

```mermaid
flowchart LR
  STAFF[Branch staff] --> WEB[Django web app]
  MGR[Managers] --> WEB
  WEB --> G[Grocery inventory and sales]
  WEB --> S[Supermarket inventory and sales]
  G --> DB[(Database)]
  S --> DB
  WEB -- live metrics --> MGR
```

## Design points

- Each store type has its own inventory and transaction models
- Reports combine both store types

This diagram is a simplified, high-level view. Hosts, ports, credentials, database schemas, deployment scripts and internal logic are deliberately left out.

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
