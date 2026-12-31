---
name: journal-and-review
description: Keeping the append-only journal and writing daily reports and post-trade reviews.
used_by: JOURNAL, CHIEF
---

# Journal And Review

## Journal
`var/ledger.sqlite` has an append-only `journal` table: database triggers refuse UPDATE and
DELETE. The CLI writes a row for every ticket, verdict, approval, fill, halt and kill.
Add notes with `grokdesk journal add --actor <SEAT> --kind <note|review> --text "..." [--ticket <id>]`.

## Daily report
`grokdesk report daily` returns buys, sells, closed trades with P&L, win rate, cash, equity,
open positions and halt state for the current UTC day. State the window and that results are paper.

## Post-trade review
For each closed ticket: timeline, result, which evidence was right or wrong, and whether every
step of the lifecycle was followed.
