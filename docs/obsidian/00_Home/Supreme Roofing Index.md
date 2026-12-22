---
title: Supreme Roofing Index
type: index
status: active
area: supreme-roofing
created: 2026-12-20
updated: 2026-12-20
tags:
  - supreme-roofing
  - index
  - polarice
aliases:
  - SR Studio
  - Supreme Roofing Studio
---

# Supreme Roofing Studio — vault hub

Product **apart** from Quimera MT5, NOVA Sports Edition, NOVA Studio, and **Supreme Adjusting Marketing AI**.

**Company:** Supreme Roofing LLC · Palatine, IL · IL #104.018326 · (847) 787-7363  
**Timezone:** America/Chicago  
**Canonical folder:** Desktop `Supreme Roofing\studio`  
**App:** http://127.0.0.1:9920/  
**n8n:** http://127.0.0.1:5678/ — tag **`supreme-roofing` only**  
**Book:** `studio/data/db.json`  
**Repo docs:** `studio/docs/` · zip snapshot `Desktop\ezantips.zip`

Operator: Polar. UI language: **English**.

---

## Start here

| Doc | Role |
|-----|------|
| [[Supreme Roofing User Manual]] | Day-to-day operator |
| [[Blueprint - Supreme Roofing Studio]] | Architecture, clock, MCP honesty |
| [[Module - Supreme Roofing Studio]] | Runtime, ports, minds, isolation |
| [[PRD Supreme Roofing 00 - Product]] | What it is / is not |
| [[PRD Supreme Roofing 01 - CRM Spine]] | Contacts, DNC, inspections |
| [[PRD Supreme Roofing 02 - Marketing Studio]] | Plan / Build / 14 fields |
| [[PRD Supreme Roofing 03 - Posting Queue]] | Line, Chicago timer, posted |
| [[PRD Supreme Roofing 04 - Marketing Minds]] | Twelve n8n minds |
| [[PRD Supreme Roofing 05 - Data Memory MCP]] | db.json, memory, MCP |
| [[PRD Supreme Roofing 06 - Lead Sessions]] | Hunt + Playwright fill |
| [[PRD Supreme Roofing 07 - Photo Report]] | Inspection photos → report |
| [[Supreme Roofing Decision Register]] | Isolation + non-goals |
| [[Feature - Supreme Roofing Studio]] | Feature map |

## Canonical marketing flow

Plan → Build → Approve or Discard → Posting queue → Automate (n8n minds) → **Turn on**.

Nothing publishes until Turn on. Automate does not arm the timer.

## Isolation (always)

| Do | Do not |
|----|--------|
| n8n workflows tagged `supreme-roofing` | Touch `Supreme Adjusting\marketing-ai` (9910/9911) |
| Same Docker n8n :5678 | Mix Quimera / Sports / NOVA Studio workflows |
| Live publish IG / TT / YT | LinkedIn / Facebook / Telegram |
| Real facts (license, phone, TPO) | Invent customers, reviews, jobs, revenue |
| Queue born Off | Restore Desk / Stage / Dispatch |

## Ports

| Process | Port |
|---------|------|
| Studio (`node tools/preview.mjs`) | `127.0.0.1:9920` |
| Shared n8n Docker | `127.0.0.1:5678` |
| Supreme Adjusting Marketing AI | **9910 / 9911 — leave alone** |

## App map

| Route | Screen |
|-------|--------|
| `#/dashboard` | Dashboard |
| `#/conversations` | Conversations (log only) |
| `#/calendars` | Calendars |
| `#/contacts` | Contacts + DNC |
| `#/leads` | Lead sessions (public hunt) |
| `#/opportunities` | Opportunities |
| `#/marketing` | Marketing Plan/Build/week/Recut |
| `#/marketing/queue` | Posting queue |
| `#/automation` | Marketing minds |
| `#/sites` | `/book` |
| `#/reputation` | Reputation (GBP not connected) |
| `#/reporting` | Reporting |
| `#/connectors` | Connectors (keys, custom APIs) |

## Semantic warning

| Term | Means | Does not mean |
|------|-------|----------------|
| **12 minds** | n8n workflows tagged `supreme-roofing` (auditor, sight, director, meta + original 8) | Quimera 12 LLMs · Sports 12 mentes |
| **Studio** | This GHL-shaped app on :9920 | [[Module - NOVA Studio]] (ComfyUI :8190) |
| **Book** | `data/db.json` | n8n as database |
| **MCP** | Optional n8n `/mcp-server/http` probe | Production cable (production = webhooks) |

*Vault sync: 2026-12-20*
