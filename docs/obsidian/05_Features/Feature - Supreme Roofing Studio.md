---
title: Feature - Supreme Roofing Studio
type: feature
status: active
area: supreme-roofing
created: 2026-12-20
updated: 2026-12-20
tags:
  - supreme-roofing
  - feature
  - marketing
  - crm
---

# Feature — Supreme Roofing Studio

Shipped locally (2026-12-20). Hub: [[Supreme Roofing Index]] · Module: [[Module - Supreme Roofing Studio]]

## Map

| Feature | PRD | Status |
|---------|-----|--------|
| English GHL-shaped OS | [[PRD Supreme Roofing 00 - Product]] | ✅ |
| CRM spine + DNC fail-closed | [[PRD Supreme Roofing 01 - CRM Spine]] | ✅ |
| Plan / Build / 14 fields | [[PRD Supreme Roofing 02 - Marketing Studio]] | ✅ |
| Posting queue + Chicago timer | [[PRD Supreme Roofing 03 - Posting Queue]] | ✅ |
| Twelve n8n minds + quality gate + DeepSeek cognition | [[PRD Supreme Roofing 04 - Marketing Minds]] | ✅ |
| Memory + book + MCP probe | [[PRD Supreme Roofing 05 - Data Memory MCP]] | ✅ |
| Lead sessions (API + Playwright) | [[PRD Supreme Roofing 06 - Lead Sessions]] | ✅ |
| Recut from reviewer | [[PRD Supreme Roofing 02 - Marketing Studio]] | ✅ |
| Inspection photo report | [[PRD Supreme Roofing 07 - Photo Report]] | ✅ |

## Requirement IDs

Prefix `REQ-SR-*`. Details live in the PRDs.

| ID | Requirement | Status |
|----|-------------|--------|
| REQ-SR-001 | UI in English | ✅ |
| REQ-SR-002 | DNC fail-closed | ✅ |
| REQ-SR-003 | Publish only IG/TT/YT via Publish Router | ✅ |
| REQ-SR-004 | Approval hash; changed piece must re-approve | ✅ |
| REQ-SR-005 | Queue `dueAt` Chicago; posted marked; discard removes | ✅ |
| REQ-SR-006 | Automate installs/wires tag `supreme-roofing` | ✅ |
| REQ-SR-007 | Week desk does not publish | ✅ |
| REQ-SR-008 | Memory on Approve/Discard | ✅ |
| REQ-SR-009 | n8n embedded same-origin `/n8n-live/` | ✅ |
| REQ-SR-010 | Setter conversion = `Yes — inspection` only | ✅ |
| REQ-SR-011 | Queue born Off; Automate does not Turn on | ✅ |
| REQ-SR-012 | Do not invent customers / reviews / jobs / revenue | ✅ |
| REQ-SR-013 | Recut from reviewer notes; no auto-render | ✅ |
| REQ-SR-014 | Lead sessions: citation, Playwright/fetch, DNC | ✅ |
| REQ-SR-015 | Photo report from real inspection photos; log-only send | ✅ |

## Non-features

Stripe, live SMS/email, GBP ratings, Desk/Stage/Dispatch UI, LinkedIn/Facebook/Telegram, mixing n8n with other Polarice products.

## Related

- [[Feature - Marketing Automation]] — NOVA Telegram/Discord crons. **Different product.**
- [[Supreme Roofing Decision Register]]
