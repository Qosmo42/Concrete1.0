# GabPay: high-level architecture

[Summary](README.md) · [Overview](overview.md) · [Features](features.md) · **Architecture** · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

A Django API holds weddings, budgets and cards. A Next.js front end serves the organizer studio and the guest scan page.

```mermaid
flowchart LR
  ORG[Organizer studio - Next.js] --> API[Django API]
  API --> DB[(Database: weddings, budgets, card hashes)]
  API --> PDF[Print-ready QR card PDF]
  GUEST[Guest scans QR card] --> WEB[Guest page - Next.js]
  WEB --> API
  API --> NC[Receiver name check]
```

## Design points

- Raw QR tokens are returned only once, in the PDF download
- No payment is sent or authorized by the system

This diagram is a simplified, high-level view. Hosts, ports, credentials, database schemas, deployment scripts and internal logic are deliberately left out.

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
