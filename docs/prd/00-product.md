# PRD 00 — Supreme Roofing Studio (product)

**Status:** shipped (local)  
**Date:** 2026-12-20  
**Owner:** Polar  
**App:** http://127.0.0.1:9920/

## Problem

Supreme Roofing LLC (Palatine, IL) needs an office OS: capture commercial inspections, keep the pipeline, and produce real marketing pieces (TPO/EPDM/metal) that can be approved and published to IG / TikTok / YouTube **without inventing** jobs, reviews, or money. n8n already runs in shared Docker: this product must live there with its own tag, not mixed with other businesses.

## What it is

A GHL-shaped studio + piece engine + Chicago-timer queue + **twelve** n8n minds + lead sessions. One book (`data/db.json`). One brand. Quality gate (auditor, sight/OCR, creative director) plus a meta learning loop. DeepSeek for cognitive functions.

## Users

| Role | Internal id | What they do |
|---|---|---|
| Polar | `u_polar` | Owner. Approves, discards, turns the queue on, installs minds. |
| Setter | `u_setter` | Calls. Only `Yes — inspection` counts as conversion. |
| Inspector | `u_inspector` | Closes the appointment as showed → Inspected. |

No multi-tenant login. This is a location OS on this machine.

## Goals

1. An operator understands **what is connected**, **where memory lives**, **who thinks**, and **when posts go out**.
2. Plan writes fields; Build makes art; Approve/Discard is the gate; the queue posts on cadence.
3. n8n executes; Studio stores.
4. IL #104.018326 compliance in copy and in publish.

## Non-goals

- Funnel builder, payments, connected Google Business.
- Live transactional SMS/email.
- Restoring Desk/Stage/Dispatch UI.
- Publishing to LinkedIn, Facebook, or Telegram.
- Inventing pipeline revenue.

## Surfaces

See [INDEX](../INDEX.md). Marketing and Automation are the creative core. Dashboard–Opportunities are the commercial spine. **Leads** hunts public accounts. Sites is `/book`. **Connectors** is the API panel.

## Acceptance criteria

- [x] UI in English.
- [x] DNC fail-closed.
- [x] Publish only IG/TT/YT via n8n Publish Router.
- [x] Approval hash; a changed piece must be re-approved.
- [x] Queue with Chicago `dueAt`; posted is marked; discard removes from the line.
- [x] Automate installs/wires minds tagged `supreme-roofing`.
- [x] Week desk does not publish.
- [x] Memory in `memory/*` on approve or discard.
- [x] n8n embedded same-origin.
- [x] Recut from reviewer notes (no auto-render).
- [x] Lead sessions: citation required, Playwright/fetch fill, DNC wins.
- [x] Inspection photo report from real photos; no invented damage; log-only send.

## Risks

| Risk | Mitigation |
|---|---|
| Accidental post | Queue is born **Off**. Automate does not Turn on. |
| Mixing businesses in n8n | Tag `supreme-roofing` + bridge rejects everything else. |
| Illegal claims | `governance.js` + Publish Router gate. |
| Firefox vs n8n | Proxy `/n8n-live/`. |
