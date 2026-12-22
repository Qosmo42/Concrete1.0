---
title: PRD Supreme Roofing 03 - Posting Queue
type: prd-summary
status: active
area: supreme-roofing
created: 2026-12-20
updated: 2026-12-20
tags:
  - supreme-roofing
  - prd
  - queue
source: Desktop Supreme Roofing\studio\docs\prd\03-posting-queue.md
---

# PRD 03 — Posting queue

**Status:** shipped  
**UI:** `#/marketing/queue`  
**API:** `GET/POST /api/queue`, `POST /api/launch/due`, 30s scheduler  
Hub: [[Supreme Roofing Index]] · Blueprint: [[Blueprint - Supreme Roofing Studio]]

## Problem

Polar has N videos (about 6). They are already approved or discarded. Polar wants a **line**, a **timer**, to turn it on, and for n8n to post on that cadence. Already-posted items are marked and do not return to Ready.

## Contract

1. Only **approved** pieces, with media, not discarded, not already posted.
2. Interval 5–1440 minutes (presets 30m … 1d). Default 240 min.
3. `startAt` is interpreted as **America/Chicago**.
4. Born **Off**. Turn on arms n8n (`supreme_roofing.queue_armed`) and sets `autoPublish` on `schedule/*`.
5. Studio is the clock. Every 30s `runDueSchedules`. n8n is the arm that publishes.
6. Posted / handed_off to the router counts as **posted** (badge). Failed/blocked is visible. Discard removes from the line.
7. If `startAt` has already passed when the queue is turned on, remaining items are re-staggered from now (they are not dumped all at once).

## UI

- Left: Ready (Add / Discard) + Discarded.
- Center: line 01…N, thumbs, CT time, badge, ↑ ↓ Remove. Week board.
- Right: interval, first post, n8n status, Turn on / Pause, Save timer, Post due now.

## Data

`config/postingQueue` = `{ on, intervalMinutes, startAt, timezone, items[] }`  
`schedule/SCH-*` = slot with `dueAt`, `autoPublish`, `queue: true`.

## Post due now

`POST /api/launch/due` runs the tick immediately. Useful for tests. **Publishes for real** if something is due, the queue is On, and n8n Publish Router is connected.

## Acceptance

- [x] 1, 6, or N pieces.
- [x] Posted stays on the line, marked.
- [x] Pause stops `autoPublish` on `queue` items.
- [x] Invalid hash or discarded → blocked, no post.

See DEC-SR-003 in [[Supreme Roofing Decision Register]].
