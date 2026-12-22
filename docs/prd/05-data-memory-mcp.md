# PRD 05 — Data, memory, MCP

**Status:** shipped  
**API:** `GET /api/ecosystem`, `GET /api/memory`, `POST /api/week/plan`

## Where the book lives

File: `studio/data/db.json`.  
Media blobs: ids `FILE_*` served at `/_blob/`.  
Keys: `studio/.env` (do not version).

n8n does not clone this file. It asks.

Lead sessions also live here: `leads/sessions/*` and `leads/candidates/*`. Accept copies a candidate into `crm/contacts/*`.  
Photo reports: `crm/reports/*` plus composed page blobs in `data/files`.

## Memory

Collection `memory/MEM-*`:

| Field | Use |
|---|---|
| `kind` | `approved` (Keep) or `rejected` (Reject) |
| `text` | Title + note |
| `assetId` | Piece |
| `at` | ISO |

Written on Approve and Discard. The engine and Week desk read it (ecosystem + `serverMemory()`). This is **Polar’s taste** memory, not a vector store.

## Thought (audit)

`audit/n8n/events/*`: action (`asset.create`, `approval.approved`, …), by (`n8n-orchestrator`, `Polar`). The **Last thoughts** rail shows this. It is not the LLM chain-of-thought; it is the book’s trail.

## KB

`kb/*` verified facts (license, phone, roof systems). Governance and n8n Architect tools consult this. A case study is not invented.

## MCP

| Question | Honest answer |
|---|---|
| Is Studio an MCP server? | No. |
| Is Studio an MCP client? | No. |
| Does n8n have MCP? | Yes, route `/mcp-server/http`. Studio probes it. |
| Do the minds depend on MCP? | No. They are webhooks. |

If Polar connects Cursor to n8n MCP, that is **extra**, not the production path.

## Ecosystem snapshot

`GET /api/ecosystem` is the photo the operator sees: pills, minds, week, queue, memory, database groups, thinking, mcp. One call. Marketing, Queue, and Automation use it.

## Week plan

`POST /api/week/plan` `{ slots: [{ assetId, channel, ymd, hm, why }] }` or `{ fallback: true }` (lines up approved). Approved only. Does not set `on: true`.

## Acceptance

- [x] Operator can say in one sentence where memory is and where the DB is.
- [x] MCP is not faked as the production cable.
- [x] Approve/Discard leave a memory trail.
