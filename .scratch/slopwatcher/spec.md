# SlopWatcher — Enterprise AI Spend Management for Jira

Status: ready-for-agent

## Problem Statement

Engineering teams are rapidly adopting autonomous AI **Agents** (such as Claude and Codex) to plan, review, and implement **Jira Issues**, yet organizations have almost no visibility or financial governance over this spend inside Jira. Engineering leaders cannot see how much AI spend is attributed to each **Employee**, **Agent**, **Project**, or **Jira Issue**; developers can accidentally trigger runaway loops with no pre-flight or runtime spending ceilings; concurrent runs can race past monthly limits; and finance or leadership teams lack trustworthy, auditable cost reports that clearly separate confirmed gateway billing (**Actual**) from local token estimates (**Estimated**) and dry-run demos (**Simulated**).

## Solution

**SlopWatcher** is a native Atlassian Forge application for Jira that brings end-to-end AI execution, token accounting, **Budget** enforcement, analytics, and on-demand Confluence **Spend Reports** directly into the Jira workflow. From any **Jira Issue**, a user selects an **Agent** (Claude or Codex), chooses a **Backing Model** and execution mode (live or **Simulated**), checks or assigns a **Budget**, and launches an asynchronous **Agent Run** executed via Forge Remote and routed through LiteLLM Gateway (backed by Gemini by default, with drop-in support for Anthropic and OpenAI keys). Forge SQL serves as the authoritative ledger for every **Spend Entry**, **Budget**, **Budget Hold**, **Pricing Snapshot**, and **Audit Event**, powering three unified Jira views—an Issue Panel, a Global Dashboard, and a Project Dashboard—alongside on-demand Confluence report publishing.

## User Stories

### Task Execution & Jira Workflow

1. As a Member, I want to open the SlopWatcher panel directly on any Jira Issue, so that I can run an Agent without leaving my normal Jira workflow.
2. As a Member, I want to choose between the Claude Agent and the Codex Agent on a Jira Issue, so that I can pick the right autonomous runner for the task.
3. As a Member, I want to choose the Backing Model available through the configured gateway (defaulting to Gemini via LiteLLM, or native Claude/OpenAI models when configured), so that I can balance quality and cost.
4. As a Member, I want to see the Jira Issue's title, description, comments, and acceptance criteria automatically supplied as context to the Agent Run, so that I do not have to copy-paste issue details manually.
5. As a Member, I want to optionally provide additional instructions or choose a deliverable style (implementation plan, code diff, or technical review) before starting an Agent Run, so that the Agent produces the exact artifact I need.
6. As a Member, I want to toggle between Live mode and Simulated mode before starting an Agent Run, so that I can dry-run budget checks, dashboards, and workflows without spending real money.
7. As a Member, I want an Agent Run to start asynchronously and return immediately with live progress status, so that long-running coding tasks (30–180+ seconds) never fail due to Forge's 25-second resolver timeout.
8. As a Member, I want the completed deliverable from an Agent Run to be posted automatically as a formatted comment on the Jira Issue (including token counts, Backing Model, USD cost, and Cost Basis), so that my team has a permanent record on the ticket.
9. As a Manager or Admin, I want to optionally configure a local or git repository workspace path on Forge Remote for a Jira Project, so that Agents can perform full code-editing runs when desired while still working out of the box on Jira-only projects.
10. As a Member, I want clear error messages when an Agent Run fails, times out, or is aborted by a gateway cap, so that I understand what happened and whether any partial cost was incurred.

### Token Accounting & Cost Transparency

11. As a Member, I want every completed Agent Run to record an immutable Spend Entry with input tokens, output tokens, cached tokens, Backing Model, USD cost, and Cost Basis, so that spend is transparent down to the token level.
12. As an Admin, I want every Spend Entry to be explicitly badged as Actual (confirmed by LiteLLM Gateway), Estimated (computed from real SDK token usage and a Pricing Snapshot), or Simulated (synthetic dry-run data), so that financial reporting never confuses real spend with estimates or demos.
13. As an Admin, I want dashboards and Spend Reports to exclude Simulated Spend Entries from real spend totals by default while offering an explicit toggle to include them, so that demo runs never pollute real accounting numbers.
14. As an Admin, I want every Spend Entry to display both the Agent (Claude or Codex) and the Backing Model (such as Gemini 2.5 Flash or Gemini 2.5 Pro), so that protocol-translated runs through LiteLLM are reported honestly.
15. As an Admin, I want to view and update versioned Pricing Snapshots (per-million input, output, and cached token rates per Backing Model), so that Estimated costs stay accurate as vendor pricing changes without mutating historical Spend Entries.
16. As a Member, I want to inspect the full history of Agent Runs and Spend Entries on a specific Jira Issue, so that I can see how much AI budget a ticket has consumed over time.

### Budgets, Warnings & Enforcement

17. As an Admin, I want to create, update, and deactivate Budgets across all four Budget Scopes (Jira Issue, Employee, Agent, and Project), so that I can control spend at every organizational layer.
18. As a Manager, I want to create and adjust Project and Jira Issue Budgets for projects I administer, so that I can manage my team's spend autonomously without waiting for an Admin.
19. As a Member, I want Jira Issue Budgets to act as lifetime caps while Employee, Agent, and Project Budgets reset automatically on a calendar-monthly cycle, so that recurring and one-off limits behave intuitively.
20. As an Admin, I want SlopWatcher to enforce strictest-limit-wins whenever multiple Budgets apply to an Agent Run, so that a generous Project Budget never overrides a tighter Employee, Agent, or Jira Issue cap.
21. As a Member, I want a pre-flight check to block an Agent Run before it starts if any applicable hard-capped Budget is already exhausted, showing exactly which Budget blocked the run, so that I never exceed hard limits.
22. As an Admin, I want the Effective Ceiling (the lowest remaining hard-cap across all applicable Budgets) to be passed dynamically to LiteLLM virtual-key caps and Claude Agent SDK runtime ceilings, so that hard limits are enforced during execution wherever supported.
23. As an Admin, I want each Budget to support a configurable soft warning threshold (defaulting to 80%), so that users see an in-app warning banner and an Audit Event is logged before hitting 100%.
24. As an Admin, I want SlopWatcher to place a temporary Budget Hold in Forge SQL while an Agent Run is in progress and subtract active Budget Holds from available funds, so that two simultaneous runs cannot race past a hard cap.
25. As an Admin, I want Budget Holds to be released automatically when an Agent Run completes, fails, or exceeds a stale timeout (15 minutes), so that a crashed remote process never permanently locks a Budget.

### Analytics, Dashboards & Rankings

26. As an Admin, I want a Global Dashboard in Jira displaying KPI summary cards (total real spend, active Agent Runs, total tokens, cache hit savings, and active Budget alerts), so that I can assess AI expenditure at a glance.
27. As an Admin, I want interactive spending trend charts over selectable date ranges (7 days, 30 days, 90 days, or custom) broken down by Agent, Backing Model, Project, and Cost Basis, so that I can spot cost spikes and optimization opportunities.
28. As an Admin or Manager, I want an Employee Rankings leaderboard showing total spend, run count, average cost per Jira Issue, and Budget utilization per employee within my authorized scope, so that I can identify power users and coaching opportunities.
29. As a Member, I want to see my own personal spend, Budget utilization, and own rank without seeing other employees' individual spend, so that employee spending data remains private.
30. As a Manager, I want a Project Dashboard pre-filtered to my active Jira Project, so that I can monitor project-level trends, top-cost Jira Issues, and team Budgets in one place.
31. As an Admin or Manager, I want to filter analytics and task-level spending tables by date range, Project, Agent, Backing Model, Cost Basis, and status, so that I can drill down into any cost anomaly.

### Governance, Security & Auditability

32. As an Admin, I want a three-tier Role model (Admin, Manager, Member) mapped from Jira permissions with optional per-user SlopWatcher Role overrides, so that sensitive controls and rankings are properly restricted.
33. As an Admin, I want every governance and spend action (Agent Run start/completion/failure, Budget create/update, warning threshold breach, hard-cap block, Pricing Snapshot edit, Role override, and Spend Report publication) recorded as an append-only Audit Event, so that we maintain a complete compliance trail.
34. As an Admin, I want to search, filter, and inspect Audit Events by actor, event type, date range, and Jira Issue or Project, so that I can investigate incidents or answer finance audits quickly.
35. As an Admin, I want all provider API keys (Gemini, optional Anthropic, optional OpenAI, and LiteLLM master key) to reside strictly in Forge Remote and LiteLLM server environment variables and never appear in the Jira frontend or logs, so that credentials remain secure.
36. As an Admin, I want Forge Remote to verify Atlassian Forge Invocation Token (FIT) JWTs on every inbound request and Forge to verify HMAC-SHA256 signatures on every inbound remote callback, so that no unauthenticated caller can trigger Agent Runs or spoof Spend Entries.

### Confluence Spend Reports

37. As an Admin or Manager, I want to publish an on-demand Spend Report directly to a chosen Confluence Space from the SlopWatcher dashboard, so that leadership can review AI spend in Confluence without needing Jira dashboard access.
38. As an Admin or Manager, I want to configure the Spend Report's date range, scope (organization-wide or a specific Jira Project), target Confluence Space, and whether to include Simulated runs before publishing, so that every report fits its audience.
39. As an Admin or Manager, I want the published Confluence page to include executive KPIs, Cost Basis breakdown (Actual vs Estimated vs Simulated), top Projects, top Agents and Backing Models, Employee Rankings (respecting Role scope), Budget status and alerts, and a link back to the generated Confluence page, so that reports are immediately presentation-ready.

### Deployment & Operations

40. As an Admin or evaluator, I want clear deployment instructions and a container-ready local/remote setup for LiteLLM Gateway and Forge Remote (requiring only a single Gemini API key for live runs, or zero keys for Simulated mode), so that SlopWatcher can be deployed and demonstrated reliably for Codegeist 2026.

## Implementation Decisions

### Architectural Modules & Boundaries

- **Single Jira Forge App with Three Custom UI Entry Points**: One Forge app exposes three Jira modules—Issue Panel, Global Page, and Project Page—served from a single React + Vite Custom UI bundle that switches views using the Forge view context.
- **Forge Backend (Resolvers & Callback Webtrigger)**: Owns all authorization checks, **Budget** evaluation, **Budget Hold** management, **Forge SQL** persistence, Jira issue context fetching, Jira comment posting, and Confluence REST API v2 **Spend Report** publishing.
- **Forge Remote Execution Service (Stateless Node/TypeScript HTTP Service)**: Receives async run requests from Forge, verifies Atlassian Forge Invocation Token (FIT) JWTs against Atlassian's JWKS endpoint, invokes either the Claude Agent SDK or Codex SDK (or the deterministic **Simulated** runner), and posts HMAC-SHA256-signed completion payloads back to Forge. It also exposes a job-status endpoint so Forge can reconcile results via UI polling if a callback is delayed.
- **LiteLLM Gateway (Default Routing Layer)**: Sits in front of model providers per ADR-0003. Routes Claude Agent SDK (`/v1/messages`) and Codex SDK (`/v1/responses`) to Gemini (`GEMINI_API_KEY`) by default, while remaining drop-in compatible with `ANTHROPIC_API_KEY` and `OPENAI_API_KEY`. Issues per-run or scoped virtual keys with `max_budget` set to the run's **Effective Ceiling** and metadata tags (`user`, `team_id`, `issueKey`, `agent`).

### Data Model & Forge SQL Ledger (ADR-0001)

- **Forge SQL (managed TiDB)** is the single source of truth for five core tables: `agent_runs`, `spend_entries`, `budgets`, `pricing_snapshots`, and `audit_events`, plus a lightweight `app_settings` table for **Role** overrides, optional per-project repo paths, and default Confluence space configuration.
- Because Forge SQL does not support foreign key constraints or multi-statement SQL batches, application code enforces referential integrity and executes each SQL statement individually.
- `spend_entries` is strictly append-only and stores `run_id`, `cloud_id`, `account_id`, `project_key`, `issue_key`, `agent`, `backing_model`, `input_tokens`, `output_tokens`, `cached_tokens`, `cost_usd`, `cost_basis` (`actual`, `estimated`, `simulated`), `pricing_snapshot_id`, and `created_at`.
- `agent_runs` tracks lifecycle state (`RUNNING`, `COMPLETED`, `FAILED`, `CAPPED`, `EXPIRED`), `remote_job_id`, `reserved_usd` (the active **Budget Hold**), `effective_ceiling_usd`, `execution_mode`, and `expires_at` (15-minute stale hold expiry).
- Idempotency: finalization of an **Agent Run** (from either signed callback or poll-triggered reconciliation) transitions the row from `RUNNING` to a terminal state exactly once, preventing duplicate **Spend Entries** or duplicate Jira comments.

### Budget Evaluation & Enforcement Rules

- Applicable **Budgets** for a run are queried across all four **Budget Scopes** (`issue`, `employee`, `agent`, `project`), computing current period spend (`calendar month` in UTC for recurring scopes; `lifetime` for `issue`) plus active non-expired **Budget Holds**.
- **Strictest-limit-wins**: if any applicable hard-capped **Budget** has `available <= 0`, the run is blocked pre-flight and an **Audit Event** (`budget.blocked`) is recorded. Otherwise, `effective_ceiling_usd` is the minimum remaining hard cap across all applicable hard-capped **Budgets** (or null if only soft-warning budgets apply).
- Crossing a **Budget**'s warning threshold (default 80%) triggers a warning banner in the UI and records a `budget.warning` **Audit Event**.
- **Simulated** runs do not deduct from real **Budget** utilization unless the user explicitly runs a simulated budget test, and **Simulated** **Spend Entries** are excluded from real spend aggregations by default.

### Security, Authentication & Roles

- **Role** resolution checks Jira permissions (Site/Org Admin → `Admin`; Project Admin → `Manager`; otherwise → `Member`) combined with explicit `Admin`-managed overrides stored in Forge SQL.
- All backend resolvers enforce **Role** checks server-side (e.g., `Member` cannot query other employees' rankings, modify org budgets, or view org-wide audit logs; `Manager` is scoped to projects they administer).
- Provider secrets (`GEMINI_API_KEY`, optional `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `LITELLM_MASTER_KEY`, callback HMAC secret) live exclusively in Forge Remote / LiteLLM environment variables and Forge encrypted environment variables—never in client bundles or logs.

### Confluence Reporting (Single Jira App)

- Uses Confluence REST API v2 from the single Jira Forge app (`write:page:confluence` and `read:space:confluence` scopes) to list available Confluence Spaces and create formatted XHTML storage-format **Spend Report** pages on demand, returning the published page URL and logging a `report.published` **Audit Event**.

## Testing Decisions

### What Makes a Good Test

- Tests verify **external behavior and contracts** at the highest deployable boundaries—never private helper internals or brittle implementation details.
- Every critical business invariant (strictest-limit-wins, concurrent **Budget Hold** race protection, stale-hold expiry, idempotent callback/poll reconciliation, **Cost Basis** isolation of `Simulated` entries, **Role**-based visibility, and FIT/HMAC authentication rejection) is asserted through observable inputs and outputs.

### Test Seams & Modules Covered

1. **Forge Backend Seam (Resolvers & Callback Webtrigger)**:
   - Tested through the top-level resolver functions and callback handler using an in-memory SQL test double (matching Forge SQL's single-statement behavior) and stubbed Jira, Confluence, and Forge Remote clients.
   - Covers: starting/completing/failing an **Agent Run**, concurrent **Budget Hold** blocking, 15-minute stale hold expiry, warning threshold and hard-cap enforcement, **Pricing Snapshot** estimation, **Simulated** toggle filtering, **Role** authorization boundaries, idempotent callback vs poll finalization, and Confluence **Spend Report** generation.
2. **Forge Remote HTTP Seam**:
   - Tested via real HTTP requests against the Forge Remote server with stubbed JWKS/FIT verifier and fake LiteLLM/SDK responders.
   - Covers: rejecting invalid/missing FIT JWTs, routing Claude (`/v1/messages`) and Codex (`/v1/responses`) through LiteLLM with `max_budget` and metadata, **Simulated** deterministic execution, graceful fallback to **Estimated** cost when gateway billing is absent, and HMAC-SHA256-signed callback delivery.
3. **React Custom UI Seam**:
   - Tested via component/screen rendering tests with a mocked Forge bridge.
   - Covers: Issue Panel run flow and live status display, Global and Project Dashboard views, **Cost Basis** badges (`Actual` / `Estimated` / `Simulated`), default exclusion and explicit toggle of `Simulated` spend, budget warning/block alerts, and `Member` vs `Manager` vs `Admin` UI gating.

### Prior Art

- This is a greenfield repository with no existing test suite yet; Vitest (with Testing Library for React) will establish the standard test harness across the Forge backend, Forge Remote service, and Custom UI packages.

## Out of Scope

- Scheduled/recurring Confluence digests (reports are on-demand only).
- Cross-product Confluence UI macros or dedicated Confluence Forge pages (Confluence integration is REST API v2 page publishing from the Jira app).
- Automatic git branch pushing or pull request creation on external GitHub/Bitbucket hosts (optional local/repo workspace execution on Forge Remote is supported, but automated PR management is out of scope).
- Multi-currency billing or invoice generation (all spend and budgets are denominated in USD).
- External database persistence on Forge Remote for spend records (Forge SQL is the sole spend ledger per ADR-0001).

## Further Notes

- **Domain Glossary**: All domain terminology in this spec aligns with `GLOSSARY.md`.
- **Architecture Decision Records**: Implements `ADR-0001` (Forge SQL ledger), `ADR-0002` (async Forge Remote execution with signed callbacks and UI polling), and `ADR-0003` (LiteLLM Gateway with Gemini as default backing provider).
- **Verified API Constraints**: Official Atlassian Forge documentation confirms Forge SQL limits (1 GiB prod / 128 MiB dev, no foreign keys, single-statement queries) and Forge resolver timeouts (25s). Official LiteLLM, Claude Agent SDK, and Codex SDK documentation confirms `/v1/messages` and `/v1/responses` protocol translation to Gemini models, virtual-key `max_budget` enforcement, and Claude Agent SDK's `maxBudgetUsd` and client-side `total_cost_usd` estimation semantics.
- **Target Development Site**: Ready for deployment to `https://shivamsworkspace-45851633.atlassian.net` (Jira + Confluence enabled; Forge CLI `16.2.0` authenticated).
