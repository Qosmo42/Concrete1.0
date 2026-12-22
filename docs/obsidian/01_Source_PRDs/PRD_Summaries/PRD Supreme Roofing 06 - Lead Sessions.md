---
title: PRD Supreme Roofing 06 - Lead Sessions
type: prd-summary
status: active
area: supreme-roofing
created: 2026-12-20
updated: 2026-12-20
tags:
  - supreme-roofing
  - prd
  - leads
source: Desktop Supreme Roofing\studio\docs\prd\06-leads.md
coding_relevance: high
---

# PRD 06 — Lead sessions

**Status:** shipped (local)  
**UI:** `#/leads`  
**API:** `/api/leads`  
**Code:** `tools/leads.mjs`  
Hub: [[Supreme Roofing Index]] · Spine: [[PRD Supreme Roofing 01 - CRM Spine]]

## What it does

1. Polar writes a brief and/or pastes public company URLs.
2. Hunt uses the search/copy engine (Perplexity when the key is set).
3. Every candidate needs a public `sourceUrl`. No citation → dropped.
4. Playwright (Edge, then Chromium, then fetch) fills **empty** phone/email/address from that page.
5. DNC and existing CRM win. LinkedIn / Facebook / Maps are blocked.
6. **Accept into CRM** requires a public phone. Creates `source: leads_session`, tag Leads, New Lead.
7. Does not invent phones, people, or jobs.

Canonical: `studio/docs/prd/06-leads.md`.
