# cmd0: features

[Summary](README.md) · [Overview](overview.md) · **Features** · [Architecture](architecture.md) · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

### Plan

- Planners turn a goal into a small graph of missions, each needing one capability
- Offline, heuristic and LLM-based planners

### Schedule and route

- Queue, dependency order, retries and dead-letter handling
- Routing by capability, not by hard-coded worker names

### Gate

- Deny-by-default policy gateway on every execution path
- Human-in-the-loop review for high-risk missions, with token and cost budgets

### Verify and learn

- Validation, confidence scoring and consensus before a result is accepted
- Lessons recorded only when backed by evidence

### Operate

- Command-line interface and a web control plane
- Event log and telemetry for every mission

## Technology stack

Python, pytest, uv, TypeScript, LLM orchestration, Multi-provider (OpenAI, NVIDIA, OpenRouter)

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
