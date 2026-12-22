# Cmd0clip: features

[Summary](README.md) · [Overview](overview.md) · **Features** · [Architecture](architecture.md) · [Roadmap](roadmap.md)  
[← All projects](../../PROJECTS.md)

### Plan-gated delegation

- No agent can hand work to another until a plan is approved
- Plan approval reserved for the CEO agent or the human board, with a guard against removing blockers to skip ahead

### Closed wake loopholes

- An agent cannot wake another through a comment, an @mention or an addressed question without an accepted plan
- Every refused wake is logged

### Reliable hand-offs

- A wake is retried while the previous agent process is still exiting, so reviewer hand-offs are not lost

### Operating the company

- Seven agent role definitions
- Export and import of the whole agent company without secrets
- An unattended mission driver, backup and restore scripts, and CI for the server test suite

### Honest mission log

- Every mission is recorded with its interventions; after a deadlock fix, a forced-repair mission finished in 33 minutes with no human help

## Technology stack

TypeScript, Node.js, PostgreSQL, Multi-agent orchestration, Claude and Codex agents, GitHub Actions

> Presentation material only. The source code of this project is private and is not published here. See [LICENSE](../../LICENSE).
