# 0001. Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Projects built from this template will be maintained by small teams, often one person, over
years. The reasons behind choices like "why is there no backend server?" get lost, and later
changes undo them by accident.

## Decision

Record significant decisions as short Markdown files in `docs/adr/`, using the format in
[template.md](template.md) (based on Michael Nygard's ADRs).

## Consequences

- New contributors (and AI assistants) can read why things are the way they are.
- A decision is changed by adding a new ADR, so the history stays readable.
- Projects created from the template inherit these ADRs and add their own.
