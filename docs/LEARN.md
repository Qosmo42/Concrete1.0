# Learn by building: AgentInfra v0.1

The goal is not to memorize the repository. It is to explain and defend the trust boundary.

## Lesson 1 — Why an agent needs its own identity

Imagine employee-101 gives a procurement assistant permission to buy a desk chair for up to ₹10,000. If the purchase is performed using the employee's own credentials, a downstream system may not know which program acted. If the program uses only a machine account, it may not know which employee delegated the action.

The design separates the **subject** (employee-101) from the **actor** (procurement-agent-001). The agent also needs verifiable identity, not just a string such as "procurement-agent-001".

In `security.py`, start at `TrustStore.register`. It creates a random secret using Python's secrets module and stores only its SHA-256 digest. Authorization verifies the credential with a constant-time equality helper. This is a small educational credential registry, NOT an identity provider, an OAuth server, or a claim of proof-of-possession.

**Experiment:** `python3 -m agentinfra demo --scenario invalid_agent`. Why does naming the right agent fail?

## Lesson 2 — Identity is not authority

Knowing who the actor is does not imply permission to perform an action. The operator's synthetic grant records subject, agent, allowed actions, resource, expiration and total budget. The runtime passes these identifiers independently of the proposed tool arguments.

Read `TrustStore.grant` and `TrustStore.decide`. Think of them as a minimal policy data store and a deterministic policy decision function. The policy denies unknown identities and grants; it never allows by default.

**Experiment:** run `actor_mismatch`, `expired`, and `revoked`. What differs between authenticating an actor and validating its authority?

## Lesson 3 — Harness and model boundary

A model may propose a tool. A harness is the execution machinery that decides what to do with that proposal: discover tools, bound the number of steps, validate authorization, dispatch allowed calls, and record results. A planner is the decision-making component that proposes which action to attempt.

In `runtime.py`, `ScriptedPlanner.propose` emits reproducible fixture actions. It is deliberately not an LLM, so the security tests are free and deterministic. The same planner interface can later be backed by a local model. The current Python process is a trusted runtime: do not load malicious planner code into it.

Read `Harness.run`: follow one proposal from planner, to `store.decide`, to the MCP call. Runtime credentials are never supplied as planner input.

**Experiment:** run `normal` then `injection`. The latter is a scripted adversarial tool proposal, not a measured success rate against a live LLM.

## Lesson 4 — Why MCP integration matters

A runtime still needs integration with external tools. This demo intentionally runs a separate local MCP server. The client sends newline-delimited JSON-RPC over stdio. Follow `MCPClient.__enter__`, `tools`, and `call`.

- `initialize` negotiates a dated protocol version and tools capability.
- `notifications/initialized` marks initialization complete.
- `tools/list` discovers the synthetic catalog, purchase and restricted payroll tools.
- `tools/call` is dispatched only after an allowed decision.

The toy server validates its inputs, but trusts the local harness. It is not safe to expose directly to arbitrary clients. MCP is a tool protocol, not authorization by itself.

**Experiment:** compare the trace of `normal` with `over_budget`. Why does the latter show discovery but zero tool-call attempts?

## Lesson 5 — Governance and evals

A policy may permit a purchase below the limit but require operator approval above a threshold. The approval fixture is issued by the trusted scenario, bound to one exact tool and argument set. It cannot override the cumulative budget. The prototype does not implement a live approval UI or authenticate humans.

Read `approved`, `approval`, and `cumulative` scenarios; each evaluator checks the actual reason, resulting status, number of dispatch attempts and synthetic receipts. Run `python3 -m agentinfra eval` and then deliberately change an expected outcome locally. The evaluator must fail rather than report success based on the number of scenarios.

## Lesson 6 — Deployment, observability and reliability

Local deployment starts Python's HTTP server on the loopback address and spawns an MCP subprocess per run. No cloud service is required. Traces record stages, statuses, actor/subject context, tool results and elapsed time. No raw credential is exposed in the trace. Simulated model token use is zero.

A timeout stops execution and cleans up the MCP child. A purchase reserves the grant budget before dispatch; the harness does not automatically retry a potentially ambiguous write. In a real service, timeouts require reconciliation and idempotency, and budget reservation must be atomic and durable.

## Learning order and next milestone

1. Explain identity vs delegated authority without looking at the code.
2. Follow the authorized and denied tool path and explain where the trust decision lives.
3. Extend a scenario, run the test and verify the trace.
4. Replace the scripted planner with an optional local model adapter and add actual model evaluations.
5. Compare the grant representation with OAuth Token Exchange and Rich Authorization Requests.
6. Explore persistent lifecycle/approval workflows, service identities, and stronger enforcement boundaries.

**Architecture interview question:** If a model can call an accessible MCP server directly, can it bypass the authorization gate? What deployment restrictions and resource-side controls would enforce the boundary?
