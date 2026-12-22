# PRD 04 — Marketing minds (n8n)

**Status:** shipped  
**UI:** `#/automation` (title **Marketing minds**)  
**API:** `/api/n8n/automate`, `/api/n8n/install`, `/api/n8n/wire`, `/api/ecosystem`, `/api/n8n/audit`, `/api/n8n/sight`, `/api/n8n/director`, `/api/n8n/gate`, `/api/n8n/learn`, `/api/n8n/roster`  
**Code:** `tools/n8n-templates.mjs`, `tools/n8n-bridge.mjs`, `tools/cognition.mjs`

## Problem

n8n already had Supreme Roofing workflows, but the operator could not see a **team**, did not know which mind does what, and had no button to create and wire them.

## Team (12)

Every mind receives the same ecosystem brief (`tools/cognition.mjs`): Palatine IL #104.018326, Plan → Build → Approve → queue Off, what the other eleven do, what **this** mind does. Function engine and Prompt Architect call **DeepSeek**. Quality gate runs Auditor + Sight + Director after Build.

| Mind | Does | Does not |
|---|---|---|
| Floor chief | Brief → interpret → produce → 14D → quality gate → Polar | Publish |
| Prompt architect | 14 fields for real TPO/EPDM/metal in Palatine | Skip approve; paint letters in the photo |
| Function engine | Cognitive DeepSeek functions (interpret, draft, revise…) | Store the book |
| Week desk | Monday 07:00 CT: week from approved pieces | Post |
| Publisher | IG / TT / YT | LinkedIn/FB/TG |
| Morning brief | 08:00 CT real calendar | Invent metrics |
| Sales handoff | SDR note onto the spine | SMS |
| Network reviewer | Thumbs, first frames, real views | Invent view counts |
| **Quality auditor** | Observer. Blocks deformed 14D, illegal claims, house-default dusk | Post |
| **Sight · OCR** | Looks at PNG/MP4: brightness, lettering, purpose | Post |
| **Creative director** | Hook, scripts, virality, what a facility director wants to see | Post |
| **Meta observer** | Learning loop from Approve/Discard → `memory/*` principles | Post; turn the queue on |

All carry tag `supreme-roofing`. The bridge rejects anything else.

## Automate

`POST /api/n8n/automate`:

1. Installs missing templates (does not overwrite existing ones unless `replace: true`).
2. Wires webhooks into `.env` (`PUBLISH_WEBHOOK_URL`, …, `WEEK_WEBHOOK_URL`).
3. If the queue is empty, lines up approved pieces (does not turn the timer on).
4. Returns the ecosystem snapshot.

UI: **Automate** button on Marketing, Queue, and Automation.

## How they talk

Studio → n8n: REST `X-N8N-API-KEY` (list/install) + POST to production webhooks.  
n8n → Studio: HTTP to `STUDIO_PUBLIC_URL` (in Docker: `http://host.docker.internal:9920`).

There is no MCP bus between Studio and the minds. MCP is an optional n8n socket for Cursor.

## Canvas

Automation opens `/n8n-live/workflow/:id?embed=1` for the selected mind. Right rail: does / talks / thinks, memory, `data/db.json` counts, MCP URL, last thoughts, executions.

**Run floor chief** fires `/api/n8n/orchestrate`.

## Acceptance

- [x] Twelve cards. Missing vs Live vs Off.
- [x] Auditor / Sight / Director / Meta. Quality gate on the piece. DeepSeek on cognitive functions.
- [x] Week desk exists and is tagged.
- [x] Automate does not publish.
- [x] Isolation by tag.
