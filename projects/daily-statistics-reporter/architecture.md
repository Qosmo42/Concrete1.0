# Daily Statistics Reporter: high-level architecture

[Summary](README.md) · [Overview](overview.md) · [Features](features.md) · **Architecture** · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

A scheduled desktop tool: query the database, build the report, email it, and check for a newer version.

```mermaid
flowchart LR
  T[Daily run] --> Q[Query database functions]
  Q --> X[Build formatted Excel report]
  X --> M[Email with attachment]
  T --> U[Check for a newer version]
```

## Design points

- Database and email settings live in local configuration files that are not published

This diagram is a simplified, high-level view. Hosts, ports, credentials, database schemas, deployment scripts and internal logic are deliberately left out.

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
