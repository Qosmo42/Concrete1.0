# 02: Forge Remote Service, Auth & LiteLLM/Gemini Live Execution

**What to build:** Build the stateless Node/TypeScript Forge Remote HTTP service and Dockerized LiteLLM Gateway configuration so live **Agent Runs** execute asynchronously outside Forge's 25-second timeout (ADR-0002). Both Claude Agent SDK (`/v1/messages`) and Codex SDK (`/v1/responses`) route through LiteLLM backed by `GEMINI_API_KEY` by default while remaining drop-in ready for `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` (ADR-0003). Forge Remote verifies Atlassian Forge Invocation Token (FIT) JWTs on every inbound request, supports optional per-project local/repo workspace paths, sends HMAC-SHA256-signed completion callbacks back to Forge, and exposes a job-status endpoint so UI polling can reconcile results idempotently.

**Blocked by:** 01: Forge App Bootstrap & Simulated Agent Run on a Jira Issue

**Status:** resolved

- [x] Forge Remote verifies Atlassian FIT JWTs against Atlassian's JWKS endpoint and rejects missing or invalid tokens with HTTP 401
- [x] Starting a live **Agent Run** from Forge returns immediately with a `remote_job_id` and `RUNNING` state while Forge Remote executes the task asynchronously
- [x] LiteLLM Gateway config routes both Claude Agent SDK (`/v1/messages`) and Codex SDK (`/v1/responses`) to Gemini via `GEMINI_API_KEY` by default, and supports optional Anthropic/OpenAI keys without code changes
- [x] Forge Remote sends HMAC-SHA256-signed callbacks to Forge on completion or failure, and Forge rejects callbacks with invalid signatures
- [x] Finalization via callback or UI status polling is strictly idempotent: a completed **Agent Run** produces exactly one **Spend Entry** and one Jira comment
- [x] Completed live runs record **Actual** cost when confirmed by LiteLLM Gateway or **Estimated** cost (computed from real SDK tokens × active **Pricing Snapshot**) when gateway billing is unavailable, displaying both **Agent** and **Backing Model**
- [x] Provider secrets live strictly in Forge Remote / LiteLLM environment variables and never appear in frontend bundles or logs
- [x] Vitest HTTP-level tests cover FIT auth rejection, LiteLLM/SDK routing, fallback to **Estimated** cost, HMAC callback signing, and idempotent Forge reconciliation
