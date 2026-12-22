# SlopWatcher — Enterprise AI Spend Management for Jira & Confluence

Built for **Atlassian Codegeist 2026**, **SlopWatcher** helps organizations monitor, control, and report AI expenditure across employees, autonomous **Agents** (`Claude` and `Codex`), **Projects**, and individual **Jira Issues**—natively inside Jira and Confluence.

> **Domain Glossary & Architecture Decisions:** See [GLOSSARY.md](GLOSSARY.md) and the ADRs in [docs/adr/](docs/adr/).

---

## Key Features

- **Jira Issue Panel (`jira:issuePanel`)**
  - Select **Agent** (`Claude` or `Codex`), **Backing Model**, deliverable style (`Implementation Plan`, `Code Diff`, `Technical Review`), optional operator instructions, and **Execution Mode** (`Simulated` or `Live`).
  - Displays applicable **Budgets**, utilization progress bars, soft warning banners (`80%+`), pre-flight hard-cap block messages, and active **Budget Holds**.
  - Posts deliverables back to the Jira Issue as **rich Atlassian Document Format (ADF v1)** comments (headings, bold text, inline code, bullet/ordered lists, and syntax-tagged code blocks) alongside token breakdown (`input`, `output`, `cached`), USD cost, and **Cost Basis** badge.
- **Global & Project Dashboards (`jira:globalPage` & `jira:projectPage`)**
  - Executive KPI cards: **Total Real Spend**, **Active Agent Runs**, **Total Tokens**, **Estimated Cache Savings**, and **Active Budget Alerts**.
  - Interactive SVG **Spending Trend** chart across `7d`, `30d`, `90d`, and `Custom` date ranges.
  - Breakdowns by **Agent**, **Backing Model**, **Project**, and **Cost Basis**.
  - **Employee Rankings** leaderboard with Role-scoped privacy (Members see only their own rank).
  - Filterable **Task-Level Spending** table and a default-OFF **`Include Simulated`** toggle.
- **Budgets, Holds & Hard-Cap Enforcement**
  - Four **Budget Scopes**: `Jira Issue` (lifetime cap) and `Employee`, `Agent`, `Project` (calendar-monthly UTC caps).
  - Strictest-limit-wins evaluation (`available = limit - period_spend - active_holds`) with temporary **Budget Holds** (15-minute stale expiry) to prevent concurrent overspending.
  - Configurable soft warning thresholds (default `80%`) and runtime **Effective Ceiling** propagation to LiteLLM (`max_budget`) and Claude Agent SDK (`maxBudgetUsd`).
- **Governance, Admin Settings & Audit Trail**
  - Server-enforced **Roles** (`Admin`, `Manager`, `Member`) mapped from Jira permissions with explicit `Admin`-managed **Role** overrides.
  - Versioned **Pricing Snapshots** (per-1M input, output, cached token rates) without mutating historical **Spend Entries**.
  - Optional per-project repo workspace paths, LiteLLM/Gemini gateway connectivity status (booleans only—never leaks secrets), and one-click **Load Demo Data / Clear Demo Data** (`demo-` prefixed IDs so clearing never deletes real user data).
  - Searchable, append-only **Audit Event** log (`run.*`, `budget.*`, `pricing.updated`, `role.*`, `settings.updated`, `report.published`).
- **On-Demand Confluence Spend Reports**
  - Admins and Managers publish formatted Confluence Storage Format **Spend Reports** to any Confluence Space via Confluence REST API v2 from the single Jira Forge app, recording a `report.published` **Audit Event**.

---

## Cost Basis Transparency

Every **Spend Entry** displays both the **Agent** (`claude` / `codex`) and its honest **Backing Model** (for example, `gemini/gemini-3.5-flash-lite`), tagged with an explicit **Cost Basis** badge:

| Cost Basis | Meaning | Included in Real Spend Totals? |
| --- | --- | --- |
| **`Actual`** | Confirmed by LiteLLM Gateway (`x-litellm-response-cost` header or response cost field) | Yes |
| **`Estimated`** | Computed from real SDK or Direct Gemini token counts × active versioned **Pricing Snapshot** | Yes |
| **`Simulated`** | Deterministic dry-run execution with synthetic tokens and cost for safe demos | **No** (excluded by default behind `Include Simulated`) |

---

## Architecture

```text
Jira (Issue Panel / Global Page / Project Page)
  └── React + Vite Custom UI (@forge/bridge)
        └── Atlassian Forge Backend (Resolvers + Callback Webtrigger)
              ├── Forge SQL (TiDB / MySQL) — Spend Ledger [ADR-0001]
              ├── Confluence REST API v2 — On-Demand Spend Reports
              ├── Forge Remote Execution Service — Async Claude & Codex Runs [ADR-0002]
              │     └── LiteLLM Gateway (/v1/messages & /v1/responses) [ADR-0003]
              │           └── Gemini (default) / optional Anthropic / OpenAI
              └── Direct Gemini Fallback (generativelanguage.googleapis.com)
                    └── Encrypted Forge GEMINI_API_KEY (gemini-3.5-flash-lite / gemini-3.5-flash)
```

- **Forge SQL Ledger ([ADR-0001](docs/adr/0001-forge-sql-as-spend-ledger.md)):** Single-statement queries via `sql.prepare().execute()` for DML and `sql.executeDDL()` for schema creation (`agent_runs`, `spend_entries`, `budgets`, `pricing_snapshots`, `audit_events`, `app_settings`). Application code enforces referential integrity.
- **Async Forge Remote Execution ([ADR-0002](docs/adr/0002-async-remote-execution-with-callback-and-poll.md)):** Verifies Atlassian FIT JWTs on inbound requests, signs completion callbacks with HMAC-SHA256 (`X-SlopWatcher-Signature: sha256=<hex>`), and reconciles idempotently via callback or UI polling.
- **LiteLLM Gateway + Gemini Default ([ADR-0003](docs/adr/0003-litellm-gateway-with-gemini-default.md)):** Routes both Claude (`/v1/messages`) and Codex (`/v1/responses`) through LiteLLM backed by a single `GEMINI_API_KEY` (with optional native `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` entries in `litellm/config.yaml`). When Forge Remote is unreachable (e.g., local demo before deploying a remote container), live runs seamlessly fall back to Direct Gemini (`gemini/gemini-3.5-flash-lite` or `gemini/gemini-3.5-flash`) using your encrypted Forge `GEMINI_API_KEY`, recording **`Estimated`** cost honestly.

---

## Security & Credentials

- Provider secrets (`GEMINI_API_KEY`, optional `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `LITELLM_MASTER_KEY`, `CALLBACK_HMAC_SECRET`) live **only** in encrypted Forge variables or Forge Remote / LiteLLM server environment variables—never in frontend code, Jira storage, or logs.
- All `.env` files are gitignored; [.env.example](.env.example) contains safe placeholders only.
- `GET /health` returns boolean connectivity flags only, and proxy/HTTP failures are summarized cleanly without leaking raw HTML or upstream secrets.
- Server-side **Role** enforcement guards every resolver (`Admin`, `Manager`, `Member`).

---

## Local Development & Tests

**65 automated tests** across 3 packages:

```powershell
# 1. Forge backend (42 tests)
npm install
npm run typecheck
npm test

# 2. React Custom UI (16 tests + Vite production build)
npm --prefix static/ui install
npm --prefix static/ui run typecheck
npm --prefix static/ui test
npm --prefix static/ui run build

# 3. Forge Remote execution service (7 tests + TypeScript build)
npm --prefix remote install
npm --prefix remote run typecheck
npm --prefix remote test
npm --prefix remote run build
```

---

## Deployment

### A. Atlassian Forge (Jira + Confluence)

```powershell
# Register once in your Developer Space (replaces app.id in manifest.yml)
forge register SlopWatcher

# Store your Gemini API key securely (piped via stdin, never printed)
"your-gemini-api-key" | forge variables set --environment development --encrypt GEMINI_API_KEY --read-secret-value

# Optional: shared HMAC secret for Forge Remote callbacks
"your-long-random-secret" | forge variables set --environment development --encrypt CALLBACK_HMAC_SECRET --read-secret-value

# Validate, deploy, and install into both Jira and Confluence
forge lint
forge deploy -e development --approve MAJOR_VERSION_RULE
forge install --site <your-site>.atlassian.net --product jira --environment development
forge install --site <your-site>.atlassian.net --product confluence --environment development
```

### B. Optional LiteLLM Gateway + Forge Remote (Docker Compose)

> Required for **`Actual`** gateway billing and virtual-key `max_budget` enforcement. Direct Gemini (`Estimated`) and `Simulated` modes work without Docker.

```powershell
Copy-Item .env.example .env
# Edit .env with GEMINI_API_KEY, LITELLM_MASTER_KEY, CALLBACK_HMAC_SECRET, FORGE_APP_ID
docker compose up --build
```

Expose `forge-remote` (`:8080`) over HTTPS and update `remotes[0].baseUrl` in [manifest.yml](manifest.yml).

---

## Codegeist 2026 Demo Script

1. **Populate Team Demo Data:** Open **SlopWatcher** in Jira → **Settings** → click **Load Demo Data** (seeds 5 employees across `KAN` and `PLAT`, `Actual`/`Estimated`/`Simulated` runs, 2 active `RUNNING` jobs, 2 budget alerts, cache savings, and audit events—clearable anytime via **Clear Demo Data**).
2. **Explore Dashboards & Isolation:** Open **Dashboard** → review Real Spend KPIs, Spending Trend, Cache Savings, Employee Rankings, and Task-Level Spending → toggle **`Include Simulated`** ON to see simulated entries appear cleanly separated.
3. **Inspect Budget Controls:** Open **Budgets** → see the Warning (`Priya Sharma`, `90%`) and Exhausted (`PLAT-102`, `100%`) hard-cap alerts.
4. **Run a Live Gemini Agent on a Jira Issue:** Open any task (e.g. `KAN-4`) → **SlopWatcher** Issue Panel → pick `Claude`, `gemini/gemini-3.5-flash-lite`, `Implementation Plan`, **`Live`** mode → click **Run Agent** → inspect the rich ADF Jira comment, `Estimated` badge, and updated real spend on the Dashboard.
5. **Audit & Confluence Report:** Filter governance logs under **Audit Events** → return to **Dashboard** → click **Publish Report** → publish to a Confluence Space and open the generated report page directly from the link.

---

## Project Structure

```text
manifest.yml            # Forge app manifest (modules, SQL, egress, scopes)
GLOSSARY.md             # Canonical domain vocabulary
docs/adr/               # Architecture Decision Records (0001–0003)
src/
  shared/types.ts       # Shared TypeScript contracts
  db/                   # Forge SQL client (DDL/DML routing), migrations, memorySql double
  services/             # runService, budgetService, analyticsService, roleService,
                        # settingsService, pricingService, auditService, confluenceService,
                        # jiraClient, remoteClient, geminiDirectRunner, demoDataService
  resolvers/            # Forge resolver handlers & HMAC-verified callback webtrigger
static/ui/              # React 18 + Vite Custom UI bundle & Vitest/RTL tests
remote/                 # Stateless Forge Remote service, FIT auth, LiteLLM client & Dockerfile
litellm/config.yaml     # LiteLLM proxy routing config (Gemini default, optional Anthropic/OpenAI)
docker-compose.yml      # Local/container orchestration for LiteLLM + Forge Remote
tests/backend/          # Backend integration & regression Vitest suites
```

## License

MIT
