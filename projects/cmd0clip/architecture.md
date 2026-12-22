# Cmd0clip: high-level architecture

[Summary](README.md) · [Overview](overview.md) · [Features](features.md) · **Architecture** · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

Paperclip provides the agent manager, the issue board and the agent runtime. Cmd0clip adds a plan gate in front of delegation, a wake guard on every way one agent can start another, and two verification stages before a result is accepted.

```mermaid
flowchart LR
  OBJ[Objective from the owner] --> CEO[CEO agent]
  CEO --> PLAN[Plan]
  PLAN --> GATE{Plan approved by CEO or board?}
  GATE -- no --> CEO
  GATE -- yes --> LEAD[Specialist lead]
  LEAD --> ENG[Engineer agent]
  ENG --> RV[Requirements verifier]
  RV -- rejected --> ENG
  RV -- approved --> TV[Technical verifier]
  TV -- rejected --> ENG
  TV -- approved --> DONE[Result counts as done]
  WG[Wake guard: comments, mentions and questions need an accepted plan] -.-> ENG
```

## Design points

- Agent role definitions are kept private and are not published here
- Runs in local trusted mode on one computer; sign-in is not enabled yet

This diagram is a simplified, high-level view. Hosts, ports, credentials, database schemas, deployment scripts and internal logic are deliberately left out.

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
