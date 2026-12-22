---
title: PRD Supreme Roofing 01 - CRM Spine
type: prd-summary
status: active
area: supreme-roofing
created: 2026-12-20
updated: 2026-12-20
tags:
  - supreme-roofing
  - prd
  - crm
source: Desktop Supreme Roofing\studio\docs\prd\01-crm-spine.md
---

# PRD 01 — CRM spine

**Status:** shipped  
**Code:** `tools/crm.mjs` · `/api/crm/*` · UI `#/dashboard` … `#/opportunities` · `#/leads`  
Hub: [[Supreme Roofing Index]] · Product: [[PRD Supreme Roofing 00 - Product]]

## Problem

A commercial-roofing book is required (not insurance). The setter books inspections. DNC cannot fail open.

## Pipeline

New Lead → Attempted → Connected → Inspection Booked → Inspected → Report Sent → Quoted → Won | Lost.

## Call outcomes

`No answer`, `Voicemail`, `Callback`, `Not interested`, `Wrong number`, `Do not contact`, `Yes — inspection`.

Only **Yes — inspection** moves to Inspection Booked and creates an appointment. That is setter conversion.

## DNC

- Flag on the contact. Overrides tags, storms, nurture.
- Ambiguous scope → do not contact.
- `/book` with a DNC phone → HTTP 409.
- No Twilio SMS or Gmail send. Conversations **logs**.

## Lead sessions

`#/leads` hunts public commercial accounts. Accept creates `source: leads_session`. See [[PRD Supreme Roofing 06 - Lead Sessions]].

## Public intake

`GET /book` and `POST /api/v1/inspections` create a contact + Inspection Booked opportunity + appointment. No API key on the public form.

## Calendar

Timezone America/Chicago. Inspections are the calendar that matters. Completing an appointment as `showed` → Inspected. Contact → **Photo report** composes pages from real photos. See [[PRD Supreme Roofing 07 - Photo Report]].

## What is not here

Payments. Money forecast. Stripe. Google Business ratings (Reputation opens a real search; it does not invent stars).

## Acceptance

- [x] Unified spine (contact, opp, appointment, task, activity).
- [x] DNC fail-closed.
- [x] `#/payments` redirects to opportunities.
- [x] Handoff of an approved piece creates an opp on the spine (`/api/launch/crm`).

See [[Supreme Roofing Decision Register]] DEC-SR-005.
