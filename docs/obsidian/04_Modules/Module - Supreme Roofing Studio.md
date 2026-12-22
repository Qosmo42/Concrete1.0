---
title: Module - Supreme Roofing Studio
type: module
status: active
area: supreme-roofing
created: 2026-12-20
updated: 2026-12-20
tags:
  - supreme-roofing
  - module
  - n8n
  - crm
  - marketing
aliases:
  - SR Studio
  - Supreme Roofing Studio
coding_relevance: high
---

# Module — Supreme Roofing Studio

Location OS for **Supreme Roofing LLC** (commercial roofing, Palatine IL). GHL-shaped SPA + piece engine + Chicago posting queue + **twelve** n8n minds + lead sessions.

Hub: [[Supreme Roofing Index]] · Blueprint: [[Blueprint - Supreme Roofing Studio]] · Manual: [[Supreme Roofing User Manual]]

## Runtime

| Service | Port | Path |
|---------|------|------|
| Studio HTTP | `:9920` | `Supreme Roofing\studio\tools\preview.mjs` |
| CRM | same process | `tools/crm.mjs` |
| n8n (shared Docker) | `:5678` | tag `supreme-roofing` only |
| Embed proxy | `/n8n-live/` | same-origin; do not iframe :5678 raw (Firefox XFO) |

Launch: `node tools/preview.mjs` from `studio`.

**Do not start** Supreme Adjusting Marketing AI (`marketing-ai`, 9910/9911).

## Key code

| File | Role |
|------|------|
| `tools/preview.mjs` | App + API + queue scheduler + ecosystem + Automate |
| `tools/crm.mjs` | Commercial spine |
| `tools/n8n-bridge.mjs` | REST + tag gate |
| `tools/n8n-templates.mjs` | Twelve mind templates |
| `tools/cognition.mjs` | Ecosystem brief, auditor, sight/OCR, director, learning loop |
| `tools/leads.mjs` | Lead hunt + Playwright/fetch fill |
| `tools/network-review.mjs` | Network reviewer + recut helpers |
| `tools/photo-report.mjs` | Inspection photo report (real photos, license overlay) |
| `site/index.html` | GHL shell |
| `site/js/crm-app.js` | Hash routes, Marketing, queue, minds |
| `site/js/prompt-fields.js` | 14 fields |
| `site/js/governance.js` | IL license / claim blocks |
| `site/css/ghl.css` | One GHL chrome (light CRM + Marketing + Automation) |
| `data/db.json` | The book |
| `studio/.env` | Keys — never commit, never paste in chat |

## Twelve minds (n8n)

Install: Marketing / Queue / Automation → **Automate** → `POST /api/n8n/automate` (`replace: false` keeps the original eight).

| Mind | Does | Does not |
|------|------|----------|
| Floor chief | Brief → piece → quality gate → Polar | Publish |
| Prompt architect | 14 fields for Palatine TPO/EPDM/metal | Skip approve; paint letters |
| Function engine | Cognitive DeepSeek functions | Store the book |
| Week desk | Monday 07:00 CT week board | Post |
| Publisher | IG / TT / YT | LinkedIn / FB / TG |
| Morning brief | 08:00 CT digest | Invent metrics |
| Sales handoff | SDR note onto CRM spine | SMS |
| Network reviewer | Craft score, issues | Invent views |
| Quality auditor | Blocks deformed 14D / illegal claims | Post |
| Sight · OCR | Brightness, lettering, purpose | Post |
| Creative director | Hook, scripts, lead-desire | Post |
| Meta observer | Learning loop from Approve/Discard | Post; turn the queue on |

Studio → n8n: REST `X-N8N-API-KEY` + production webhooks.  
n8n → Studio: `STUDIO_PUBLIC_URL` (`http://host.docker.internal:9920` from Docker).

## Clock

Studio is the timer (30s `runDueSchedules`, America/Chicago `dueAt`). n8n Publish Router is the arm. Queue is born **Off**.

## Isolation

Bridge rejects workflows without tag `supreme-roofing`. Shared n8n instance is **not** a shared product. See [[Supreme Roofing Decision Register]].

## Related

- [[PRD Supreme Roofing 00 - Product]]
- [[Feature - Supreme Roofing Studio]]
- [[Module - n8n Workflows]] — Quimera/NOVA license n8n; **do not mix tags**
- [[Module - NOVA Studio]] — different product (ComfyUI)
