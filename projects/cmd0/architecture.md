# cmd0: high-level architecture

[Summary](README.md) · [Overview](overview.md) · [Features](features.md) · **Architecture** · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

A layered mission kernel: think (plan), schedule, do (execute) and gate (policy, validation, confidence and consensus). Workers are reached through capabilities, and optional external workers plug in over HTTP.

```mermaid
flowchart TD
  G[Operator goal] --> PL[Planner: goal to missions]
  PL --> SC[Scheduler: order, queue, retries]
  SC --> RT[Router: capability to executor]
  RT --> PG{Policy gate: allow, deny, human review, budget}
  PG -- allowed --> EX[Executor]
  PG -- needs approval --> H[Human review]
  H --> EX
  EX --> VF[Verify: independent evidence]
  VF -- accepted --> AC[Accepted result + event log]
  VF -- rejected --> SC
  AC --> LN[Learning: evidence-gated lessons]
```

## Design points

- Immutable mission specs, with run state owned by the scheduler
- Versioned event bus as the record of everything that happened
- Retry limits and circuit breakers around every worker

This diagram is a simplified, high-level view. Hosts, ports, credentials, database schemas, deployment scripts and internal logic are deliberately left out.

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
