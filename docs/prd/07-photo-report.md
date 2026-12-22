# PRD 07 — Inspection photo report

**Status:** shipped (local)  
**UI:** Contact → **Photo report** (`#/contacts/:id`, tab Report)  
**API:** `GET/POST /api/crm/contacts/:id/report`, `POST .../report/compose`, `POST .../report/send`  
**Code:** `tools/photo-report.mjs` · compose in `tools/preview.mjs`

## Problem

Marking an inspection **Showed** already creates the task “Send photo report to PM” and moves the pipeline to Inspected. The inspector still had nowhere to put the roof photos. The book must not invent damage, leaks, or a dollar amount.

## What it does

1. Inspector uploads 1–8 real jobsite photos on the contact.
2. Optional caption and area (drain, HVAC curb, seam, flashing, parapet, membrane) — **operator text only**.
3. **Compose report** builds a cover (license IL #104.018326, address, Chicago date) plus one page per photo via the Edge compositor. If Edge is missing, pages are the original photos.
4. **Mark sent (log only)** advances Inspected → Report Sent, closes the task, and writes the thread. **Nothing is emailed** (Gmail is not connected).

## Honest gaps

- Not a PDF packet download (pages are PNG).
- Not a quote and not live email.
- Completing the old task without photos still advances the pipeline (existing CRM-09). The new Mark sent button requires composed pages.

## Acceptance

- [x] English UI on the contact.
- [x] No photo → cannot compose.
- [x] No composed pages → cannot Mark sent.
- [x] Disclaimer on the cover: condition as photographed; nothing invented.
- [x] Tests PR-01…03, CRM-10.
