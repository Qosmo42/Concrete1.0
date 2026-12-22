# Run agents asynchronously on Forge Remote with signed callbacks and UI polling

Forge resolvers time out after 25 seconds, whereas real Claude and Codex agent runs can take 30–180+ seconds. Forge validates permissions and budgets, records a `RUNNING` agent run with a budget hold in Forge SQL, and invokes Forge Remote to start the job and return a job ID immediately; completion is delivered via a signed callback to Forge with UI status polling as a fallback.

## Considered Options

- **Synchronous `invokeRemote` wait**: Simpler request flow, but guaranteed to hit Forge's 25-second timeout on non-trivial coding tasks.
- **Forge Async Events queue only**: Extends timeout to 55 seconds, which is still too short for multi-turn agent executions.

## Consequences

- Both callback delivery and poll-triggered reconciliation must be idempotent so a completed run is never double-counted in the ledger or double-posted to Jira.
- Stale `RUNNING` runs must expire their budget holds automatically (e.g., after 15 minutes) so crashed remote jobs do not permanently lock budgets.
