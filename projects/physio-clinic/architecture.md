# Physiotherapy Clinic Website & Patient Lessons: high-level architecture

[Summary](README.md) · [Overview](overview.md) · [Features](features.md) · **Architecture** · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

A server-rendered Django site with a small JSON endpoint for lesson quizzes.

```mermaid
flowchart LR
  PAT[Patient] --> WEB[Django site]
  STAFF[Clinic staff] --> ADMIN[Admin panel]
  ADMIN --> DB[(Database: services, lessons, progress, quizzes)]
  WEB --> DB
  WEB --> QZ[Quiz endpoint]
```

## Design points

- Lessons and progress are stored per patient

This diagram is a simplified, high-level view. Hosts, ports, credentials, database schemas, deployment scripts and internal logic are deliberately left out.

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
