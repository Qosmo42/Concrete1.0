---
title: PRD Supreme Roofing 04 - Marketing Minds
type: prd-summary
status: active
area: supreme-roofing
created: 2026-12-20
updated: 2026-12-21
tags:
  - supreme-roofing
  - prd
  - n8n
source: Desktop Supreme Roofing\studio\docs\prd\04-n8n-marketing-minds.md
---

# PRD 04 — Marketing minds (n8n)

**Status:** shipped  
**UI:** `#/automation` (title **Marketing minds**)  
**API:** `/api/n8n/automate`, `/api/n8n/install`, `/api/n8n/wire`, `/api/ecosystem`, `/api/n8n/audit`, `/api/n8n/sight`, `/api/n8n/director`, `/api/n8n/gate`, `/api/n8n/learn`, `/api/n8n/roster`  
**Code:** `tools/n8n-templates.mjs`, `tools/n8n-bridge.mjs`, `tools/cognition.mjs`  
Hub: [[Supreme Roofing Index]] · Module: [[Module - Supreme Roofing Studio]]

## Problem

n8n already had Supreme Roofing workflows, but the operator could not see a **team**, did not know which mind does what, and had no button to create and wire them. Function workflows were not cognitive. Deformed work could pass.

## Team (12)

Every mind receives the same ecosystem brief. Function engine and Prompt Architect call **DeepSeek**. Quality gate runs Auditor + Sight + Director after Build.

| Mind | Does | Does not |
|------|------|----------|
| Floor chief | Brief → interpret → produce → 14D → quality gate → Polar | Publish |
| Prompt architect | 14 fields for real TPO/EPDM/metal in Palatine | Skip approve; paint letters |
| Function engine | Cognitive DeepSeek functions | Store the book |
| Week desk | Monday 07:00 CT: week from approved pieces | Post |
| Publisher | IG / TT / YT | LinkedIn/FB/TG |
| Morning brief | 08:00 CT real calendar | Invent metrics |
| Sales handoff | SDR note onto the spine | SMS |
| Network reviewer | Thumbs, first frames, real views | Invent view counts |
| Quality auditor | Observer. Blocks deformed 14D, illegal claims | Post |
| Sight · OCR | Looks at PNG/MP4: brightness, lettering, purpose | Post |
| Creative director | Hook, scripts, virality, lead-desire | Post |
| Meta observer | Learning loop from Approve/Discard | Post; turn the queue on |

All carry tag `supreme-roofing`. The bridge rejects anything else.

These are **not** Quimera 12 LLMs and **not** Sports 12 mentes.

## Automate

`POST /api/n8n/automate` with `replace: false` installs the missing four without overwriting the original eight. Wires `AUDITOR_WEBHOOK_URL`, `SIGHT_WEBHOOK_URL`, `DIRECTOR_WEBHOOK_URL`, `META_WEBHOOK_URL`. Does not turn the timer on.

## Acceptance

- [x] Twelve cards. Missing vs Live vs Off.
- [x] Auditor / Sight / Director / Meta. Quality gate on the piece.
- [x] DeepSeek on cognitive functions.
- [x] Automate does not publish.
- [x] Isolation by tag.

See DEC-SR-001 in [[Supreme Roofing Decision Register]]. Do not mix with [[Module - n8n Workflows]] (NOVA license stack).
