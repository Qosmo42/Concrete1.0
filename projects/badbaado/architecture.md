# Badbaado: high-level architecture

[Summary](README.md) · [Overview](overview.md) · [Features](features.md) · **Architecture** · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

A Django back end exposes a REST API and WebSocket feeds. A task queue runs the alert pipeline: find citizens in the radius, alert them, and notify authorities. A Next.js dashboard and a React Native app are the two front ends.

```mermaid
flowchart LR
  APP[Citizen app - React Native] -- report with photo and GPS --> API[Django REST API]
  API --> DB[(PostgreSQL + PostGIS)]
  API --> PIPE[Alert pipeline - Celery]
  PIPE --> FIND[Find citizens in radius]
  FIND --> PUSH[Push notifications]
  FIND --> SMS[SMS alerts]
  PIPE --> NOTIFY[Notify authorities]
  API --> WS[WebSocket feeds - Channels]
  WS --> DASH[Authority dashboard - Next.js]
  WS --> APP
```

## Design points

- Geospatial queries run in the database
- Alerts go out on several channels at once
- An immutable audit trail is written by signals on every change

This diagram is a simplified, high-level view. Hosts, ports, credentials, database schemas, deployment scripts and internal logic are deliberately left out.

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
