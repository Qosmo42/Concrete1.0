# 0009. Diátaxis for documentation

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Docs mix tutorials, setup steps, reference tables and reasoning, and become hard to navigate as
they grow.

## Decision

Organize `docs/` with [Diátaxis](https://diataxis.fr): `tutorials/` (learning), `how-to/` (tasks),
`reference/` (facts), `explanation/` (understanding), plus `adr/` for decisions. Markdown only,
so it renders on GitHub with no tooling.

## Consequences

- Each page has one job, so it stays short and findable.
- New docs need a deliberate choice of folder; `docs/README.md` is the index.
- When behavior changes, update the reference first, then any how-to or tutorial that uses it.
