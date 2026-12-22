# Blueprint — Supreme Roofing Studio

Real system architecture as of 2026-12-20. This is not a Desk/Stage/Dispatch product: those surfaces were removed on purpose.

## 1. House view

```mermaid
flowchart LR
  subgraph operator [Polar]
    UI["Studio UI :9920\nGHL-shaped SPA"]
  end
  subgraph studio [Studio Node]
    HTTP["tools/preview.mjs"]
    CRM["tools/crm.mjs"]
    ENG["site/js/engine.js\ngovernance · visual · 14D"]
    LEADS["leads.mjs\nPlaywright / fetch"]
    DB[("data/db.json")]
    BLOB[("data/files blobs")]
  end
  subgraph n8nbox [n8n Docker :5678]
    MINDS["12 minds\ntag supreme-roofing"]
    MCP["/mcp-server/http"]
  end
  subgraph out [Outside]
    IG[Instagram]
    TT[TikTok]
    YT[YouTube]
    DS[DeepSeek / Perplexity]
  end
  UI --> HTTP
  HTTP --> CRM
  HTTP --> ENG
  HTTP --> LEADS
  HTTP --> DB
  HTTP --> BLOB
  LEADS -->|"cited public pages only"| HTTP
  HTTP -->|"webhooks + REST API key"| MINDS
  MINDS -->|"GET/POST studio HTTP"| HTTP
  MINDS --> DS
  MINDS -->|"Publish Router"| IG
  MINDS --> TT
  MINDS --> YT
  operator -.->|"optional; Studio is not an MCP client"| MCP
```

## 2. Processes

| Process | Port | Role |
|---|---|---|
| `node tools/preview.mjs` | `127.0.0.1:9920` | App + API + same-origin proxy `/n8n-live/` |
| n8n in Docker | `127.0.0.1:5678` | Workflows tagged `supreme-roofing` |
| Supreme Adjusting Marketing AI | 9910 / 9911 | **Isolated. Do not touch.** |

The Automation iframe does not open `:5678` raw (Firefox blocks it with XFO). Studio proxies at `/n8n-live/`.

## 3. Layers

### 3.1 Interface (`site/`)

- `index.html` — GHL shell (sidebar, toolbar, main).
- `js/crm-app.js` — hash routes, CRM, Leads, Marketing, queue, minds.
- `js/prompt-fields.js` — 14 fields (photo, layout, voice).
- `css/ghl.css` — one GHL chrome: light CRM, Marketing, Automation, and queue.
- `book.html` — public `/book` form.

UI language: English.

### 3.2 Server (`tools/preview.mjs`)

One HTTP server. Responsibilities:

- SPA + blobs `/_blob/`
- CRM via `tools/crm.mjs`
- Plan/Build (`/api/desk/run`)
- PNG/MP4 render
- Approval hash + memory
- Posting queue + 30s scheduler (Chicago)
- Ecosystem snapshot + Automate
- n8n bridge (`tools/n8n-bridge.mjs`)
- Templates (`tools/n8n-templates.mjs`)
- n8n embed proxy
- Lead sessions (`tools/leads.mjs` + Playwright/fetch)
- Network review + recut

### 3.3 Book (`data/db.json`)

One JSON file. Relevant collections:

| Prefix | What it is |
|---|---|
| `assets/` | Marketing pieces |
| `approvals/` | Decision + hash of approved content |
| `schedule/` | Queue slots |
| `config/postingQueue` | Line, interval, on/off |
| `memory/` | Keep / Reject (what the studio learns) |
| `kb/` | Verified facts (license, TPO, phone) |
| `distribution/` | Publish receipts |
| `audit/n8n/events/` | How n8n thought |
| `crm/contacts/` `crm/opportunities/` … | Commercial spine |
| `leads/sessions/` `leads/candidates/` | Public hunt; Accept copies into CRM |
| `crm/reports/` | Inspection photo reports (real photos + license pages) |

n8n is **not** the database. It reads with `GET /api/ecosystem`, `GET /api/n8n/context`, `GET /api/n8n/digest`.

### 3.4 n8n minds

Install: `POST /api/n8n/automate` (**Automate** button).

| Mind | Workflow | Talks to Studio |
|---|---|---|
| Floor chief | Orquestador Maestro | `/api/engine/run`, review, Architect |
| Prompt architect | AI Prompt Architect & Media Factory | `/prompt`, `/render`, approve |
| Function engine | Motor de Funciones IA | `/api/engine/run` |
| Week desk | Marketing Minds · Week Desk | `/api/ecosystem`, `/api/week/plan` |
| Publisher | Publish Router | called by Studio `/api/launch/publish` |
| Morning brief | Daily Launch Digest | `/api/n8n/digest` (cron 08:00 CT) |
| Sales handoff | CRM Handoff | called by Studio `/api/launch/crm` |
| Network reviewer | Network reviewer | `/api/network/review` |

Week desk: Monday 07:00 CT. **Does not publish.** Polar still approves and hits Turn on.

## 4. Clock and publish

```mermaid
sequenceDiagram
  actor Polar
  participant Q as Posting queue
  participant S as Studio scheduler 30s
  participant P as Publish Router n8n
  Polar->>Q: Approve pieces, Add to line, set interval
  Polar->>Q: Turn on
  Q->>P: event supreme_roofing.queue_armed
  loop every 30s America/Chicago
    S->>S: dueAt <= now AND queue on AND approved
    S->>P: executePublish
    P-->>S: receipt
    S->>Q: mark posted
  end
```

Timer source of truth: Studio, not n8n. n8n executes the post.

## 5. How a piece thinks

1. **Plan** — n8n Prompt Architect (`PROMPT_WEBHOOK_URL`) fills 14 fields. Studio never overwrites a completed n8n run with the local engine. Local engine only if n8n is unreachable. No art. Stage bar: Approve, Discard, Save copy, Run Prompt Architect, Refresh plan, New take, Delete, View full size. Each field: Keep / Refresh / Another / Undo. Caption: Refresh / Another / Undo. `POST /api/assets/:id/take` clones a new piece with a different angle.
2. **Build** — PNG compositor or MP4 + voice engine. Governance (IL #104.018326) can block claims.
3. **Approve** — cryptographic hash of the content. Writes `memory/*` kind `approved`.
4. **Discard** — leaves the line. `memory/*` kind `rejected`. Does not post.
5. **Queue** — `schedule/SCH-*` + `config/postingQueue`.
6. **Turn on** — `autoPublish` on those schedule rows.
7. **Publish** — n8n Publish Router webhook. Live channels: IG / TT / YT.

## 6. MCP

Studio is **not** an MCP client.

n8n 2.x exposes `/mcp-server/http`. Studio **probes** it (`GET /api/ecosystem` → `mcp`) and shows it on Automation. Cursor can attach to n8n MCP if it is enabled in n8n Settings. Marketing minds stay HTTP webhooks even if MCP is off.

## 7. Secrets

Keys live in `studio/.env` (this machine). Never in the repo, never in chat. n8n API key, DeepSeek, webhooks. Instagram / TikTok / YouTube tokens belong **inside n8n**, not in Studio.

## 8. Out of scope (by design)

- Payments / Stripe
- Live Twilio SMS or Gmail (messages are logged)
- Invented Google Business ratings
- Restoring Desk / Stage / Dispatch
- Crossing workflows with NOVA, Polarice, Martha, or Supreme Adjusting Marketing AI
