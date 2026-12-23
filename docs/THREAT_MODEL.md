# Threat model

## Assets and trust boundary

Only synthetic catalog data, synthetic receipts, an in-memory credential digest, a scenario-specific grant and ephemeral traces exist. The trusted operator fixture, Python harness and policy store form the control plane. The planner proposes data; it should not be trusted to authorize itself. The MCP stdio subprocess is launched by the trusted harness, not a network service.

## Demonstrated threats / controls

| Threat | Control in prototype |
|---|---|
| Impersonation or inactive agent | Random runtime credential and registry validation |
| Reuse of another agent's delegation | Actor and subject binding |
| Revoked/expired authorization | Policy check at every proposed call |
| Unauthorized tool/resource | Explicit allowed actions and resource |
| Excess or malformed amounts | Strict integer validation and cumulative limit |
| High-impact purchase | Trusted one-action approval fixture; budget still enforced |
| Scripted prompt injection | Reject attempted unauthorized tool before dispatch |
| Runaway model proposals | Step limit |
| Tool failure | Response timeout, subprocess cleanup, fail-stop; no blind retry of writes |

## Important limitations

- No real LLM or live refusal/attack benchmark. The adversarial tests are deterministic fixtures.
- The test operator supplies trusted synthetic grants and approval; there is no real end-user authentication, remote authorization or approval service.
- Credentials are educational random shared secrets, not OAuth access tokens or SPIFFE identities. Registry and delegation state are reset per run; the audit is not durable or tamper-evident.
- The MCP server trusts the harness and would answer direct local tool requests; it is not a resource-side authorization service. The demo does not isolate arbitrary Python planner code or untrusted subprocesses. A production system must enforce permissions at the resource or unbypassable gateway with separate privilege boundaries.
- The local server binds only to 127.0.0.1. The custom header/origin check is a convenience for the local demo, not robust user authentication or a complete browser security defense. Do not expose it on a network.
- Budget reservation is single-run and in memory. Real distributed concurrency requires transactional limits, idempotency, settlement/reconciliation and durable audit.
- A response timeout is not evidence that a side effect did not happen. The demo has no real purchases; it stops on failure and does not retry a write.
- No claim of full MCP conformance. It implements a dated stdio subset and tests against its own toy server, not third-party SDKs.
- No external accounts, payment systems, payroll or employer data are connected.
