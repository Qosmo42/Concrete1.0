---
title: Blueprint - Supreme Roofing Studio
type: blueprint
status: active
area: supreme-roofing
created: 2026-12-20
updated: 2026-12-20
tags:
  - supreme-roofing
  - blueprint
  - n8n
  - architecture
coding_relevance: critical
aliases:
  - SR Blueprint
---

# Blueprint — Supreme Roofing Studio

Real architecture as of 2026-12-20. Desk / Stage / Dispatch were removed on purpose.

Hub: [[Supreme Roofing Index]] · Module: [[Module - Supreme Roofing Studio]] · PRD: [[PRD Supreme Roofing 00 - Product]]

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
    DS[DeepSeek]
  end
  UI --> HTTP
  HTTP --> CRM
  HTTP --> ENG
  HTTP --> DB
  HTTP --> BLOB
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
|---------|------|------|
| `node tools/preview.mjs` | `127.0.0.1:9920` | App + API + same-origin `/n8n-live/` |
| n8n in Docker | `127.0.0.1:5678` | Workflows tagged `supreme-roofing` |
| Supreme Adjusting Marketing AI | 9910 / 9911 | **Isolated. Do not touch.** |

## 3. Layers

### Interface (`site/`)

`index.html` GHL shell · `js/crm-app.js` routes · `js/prompt-fields.js` 14 fields · `css/ghl.css` · `book.html` public form. UI English.

### Server (`tools/preview.mjs`)

SPA, blobs `/_blob/`, CRM, Plan/Build, PNG/MP4, approval hash + memory, posting queue + 30s Chicago scheduler, ecosystem snapshot, Automate, n8n bridge/templates, embed proxy.

### Book (`data/db.json`)

| Prefix | What |
|--------|------|
| `assets/` | Marketing pieces |
| `approvals/` | Decision + content hash |
| `schedule/` | Queue slots |
| `config/postingQueue` | Line, interval, on/off |
| `memory/` | Keep / Reject |
| `kb/` | Verified facts |
| `distribution/` | Publish receipts |
| `audit/n8n/events/` | How n8n thought |
| `crm/…` | Commercial spine |

n8n is **not** the database. It reads `GET /api/ecosystem`, `/api/n8n/context`, `/api/n8n/digest`.

### Seven minds

| Mind | Talks to Studio |
|------|-----------------|
| Floor chief | `/api/engine/run`, review, Architect |
| Prompt architect | `/prompt`, `/render`, approve |
| Function engine | `/api/engine/run` |
| Week desk | `/api/ecosystem`, `/api/week/plan` — Mon 07:00 CT, **does not publish** |
| Publisher | called by `/api/launch/publish` |
| Morning brief | `/api/n8n/digest` 08:00 CT |
| Sales handoff | called by `/api/launch/crm` |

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

Timer source of truth: Studio. n8n executes the post.

## 5. How a piece thinks

1. **Plan** — 14 fields, no art.
2. **Build** — PNG or MP4 + voice. Governance (IL #104.018326) can block claims.
3. **Approve** — hash. `memory/*` kind `approved`.
4. **Discard** — leaves the line. `memory/*` kind `rejected`.
5. **Queue** — `schedule/SCH-*` + `config/postingQueue`.
6. **Turn on** — `autoPublish` on those rows.
7. **Publish** — Publish Router. Live channels: IG / TT / YT.

## 6. MCP (honest)

Studio is **not** an MCP client or server. n8n 2.x exposes `/mcp-server/http`. Studio probes it for the Automation rail. Production minds are HTTP webhooks even if MCP is off.

## 7. Secrets

`studio/.env` on this machine. Instagram / TikTok / YouTube tokens belong **inside n8n**.

## 8. Out of scope

Payments / Stripe · live Twilio SMS or Gmail · invented GBP ratings · restoring Desk/Stage/Dispatch · crossing NOVA, Polarice, Martha, or Supreme Adjusting Marketing AI.

Full PRDs: [[PRD Supreme Roofing 00 - Product]] … [[PRD Supreme Roofing 05 - Data Memory MCP]]
