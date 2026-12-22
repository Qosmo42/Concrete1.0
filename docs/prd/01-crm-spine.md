# PRD 01 — CRM spine

**Status:** shipped  
**Code:** `tools/crm.mjs` · routes `/api/crm/*` · UI `#/dashboard` … `#/opportunities`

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

`#/leads` hunts public commercial accounts (research API + Playwright/fetch on the cited page). **Accept into CRM** creates a contact `source: leads_session` (smart filter **Lead sessions**) and a New Lead opportunity. DNC and duplicate phones are not booked. See [PRD 06](06-leads.md).

## Public intake

`GET /book` and `POST /api/v1/inspections` create a contact + Inspection Booked opportunity + appointment. No API key on the public form.

## Calendar

Timezone America/Chicago. Inspections are the calendar that matters. Completing an appointment as `showed` → Inspected and opens the task **Send photo report to PM**. Contact → **Photo report** composes pages from real roof photos (license overlay). **Mark sent (log only)** → Report Sent. Nothing is emailed. See [PRD 07](07-photo-report.md).

## What is not here

Payments. Money forecast. Stripe. Google Business ratings (Reputation opens a real search; it does not invent stars).

## Acceptance

- [x] Unified spine (contact, opp, appointment, task, activity).
- [x] DNC fail-closed.
- [x] `#/payments` redirects to opportunities.
- [x] Handoff of an approved piece creates an opp on the spine (`/api/launch/crm`).
