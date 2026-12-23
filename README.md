# AgentInfra

**An independent, local-first research lab for trustworthy AI agent execution.**

An agent can propose an action. The runtime, not the agent, must decide whether the action is authorized. AgentInfra v0.1 demonstrates this principle with a synthetic procurement agent, from identity registration through delegated authority, execution, MCP tools, audit traces and automated evaluations.

No cloud service, API key, external Python dependency, paid LLM call or real purchase is needed.

## Start here: reproducible local demo

Requires Python 3.10+ and Git.

```bash
git clone https://github.com/lachwaninitin/agentinfra.git
cd agentinfra
python3 -m agentinfra demo
python3 -m agentinfra demo --scenario injection
python3 -m agentinfra eval
python3 -m unittest discover -s tests -v
python3 -m agentinfra serve
```

Open **http://127.0.0.1:8765** in a browser. Select a scenario, click **Run scenario**, and inspect the trace. Compare the authorized purchase with the over-budget, revoked or simulated prompt-injection scenarios. Click **Run all evaluations** to verify the full regression suite. Ctrl-C stops the local dashboard. No hosting is configured.

## Architecture

```mermaid
flowchart TD
    U[Demo operator and delegated user] --> R[In-memory identity registry]
    U --> D[Delegation grant]
    R --> H[Bounded execution harness]
    D --> H
    P[Scripted planner: proposes actions] --> H
    H --> A{Trust policy}
    A -->|allow| M[Local MCP client]
    A -->|deny| T[Audit trace]
    M --> S[Separate stdio MCP server]
    S --> T
    T --> E[Scenario evaluator]
```

The planner proposes tool calls but has no role in issuing credentials or authority. The policy checks the authenticated agent, the grant's subject and actor, revocation, expiry, permitted tool, resource, integer amount, cumulative spending limit and approval requirement. A denied call never reaches the MCP tools/call dispatch through the harness. The toy MCP server is **not** an independent network security boundary.

## Eight disciplines, one vertical slice

| Area | Implemented in v0.1 | Not yet implemented |
|---|---|---|
| Agent engineering | Deterministic scenario planner and structured proposals | Live LLM reasoning, multi-agent planning |
| Harness engineering | Bounded execution loop, tool discovery, error stopping and response timeout | Durable checkpoints, general-purpose retries |
| Identity and security | Runtime-issued random credentials; hash verification; ownership, grants and revocation | Real IdP, tokens, workload attestation, OAuth |
| AI infrastructure | Local Python runtime, process lifecycle and loopback dashboard | Containers/orchestration and persistent service |
| AI evals | 13 deterministic scenario checks for reason, status, dispatch count and receipt count | Real-model quality/adversarial statistical evaluation |
| Observability and reliability | Structured trace, latency, tool counts, failure-stop and no unsafe write retry | Persistent traces, distributed telemetry, SLOs |
| MCP integration | Actual JSON-RPC initialize, initialized notification, tools/list and tools/call via stdio | Full SDK conformance, remote OAuth transport |
| Governance | Owner grants, suspension, expiry, revocation and exact synthetic approval fixture | Real operator authentication, approval workflows, policy history |

## Read the code with the learning guide

- [First-principles walkthrough](docs/LEARN.md) — WHY, design, trace and exercises.
- [Threat model and limitations](docs/THREAT_MODEL.md) — trust boundaries and missing controls.
- [Demo script](docs/DEMO.md) — reproduce the portfolio demonstration.
- `agentinfra/security.py` — independent authorization rules.
- `agentinfra/runtime.py` — agent proposals, orchestration, authorization and audit.
- `agentinfra/mcp_client.py`, `agentinfra/mcp_server.py` — stdio protocol.
- `agentinfra/dashboard.py`, `agentinfra/dashboard.html` — loopback control plane.
- `tests/test_agentinfra.py` — automated regression tests.
- `python3 -m agentinfra eval` — evaluate the named scenarios.

## References

- [MCP 2025-06-18 lifecycle](https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle), [transports](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports) and [tools](https://modelcontextprotocol.io/specification/2025-06-18/server/tools). The implementation intentionally targets this dated subset, not a claim of latest or complete interoperability.
- [RFC 8693: OAuth Token Exchange](https://www.rfc-editor.org/rfc/rfc8693.html) — useful next research step for expressing delegated actor and subject. Our grant is not an OAuth token.
- [RFC 9396: Rich Authorization Requests](https://www.rfc-editor.org/rfc/rfc9396.html) — a future comparison point for fine-grained authorization.

**Status:** educational reference implementation, synthetic data only. The local app uses a deterministic planner, not a live LLM. Do not use this code to authorize real-world actions. License selection is pending; no open-source license has yet been assigned.
