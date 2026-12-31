---
name: ticket-lifecycle
description: The exact sequence every ticket follows, from lead to review, with the status at each step.
used_by: CHIEF, SNIPER, JOURNAL
---

# Ticket Lifecycle

## Statuses
`OPEN` -> `CLEARED` | `CONDITIONAL` | `KILLED` -> `APPROVED` -> `FILLED` -> `CLOSED`

| Step | Seat | Command | Result |
|------|------|---------|--------|
| 1 Lead | SCOUT | `grokdesk scout watch`, `grokdesk curve` | LEAD message |
| 2 Ticket | CHIEF | `grokdesk ticket new <mint> --size-sol <x>` | `OPEN`, id SOL-YYYYMMDD-NNN |
| 3 Evidence | WHALE, SHILL, SIGNAL | their own tools | reports to CHIEF + RISK |
| 4 Audit | RISK | `grokdesk audit <mint> --ticket <id>` | `CLEARED`, `CONDITIONAL` or `KILLED` |
| 5 Approval | human | `grokdesk ticket approve <id> --mint <mint> --size-sol <x> --by <name>` | `APPROVED` |
| 6 Entry | SNIPER | `grokdesk paper buy <id>` | `FILLED` |
| 7 Monitor | RUG, EXIT | `grokdesk monitor` | HOLD or SELL |
| 8 Exit | EXIT | automatic, or `grokdesk paper sell <id>` | `CLOSED` |
| 9 Review | JOURNAL | `grokdesk journal add --kind review` | review row |

## Guarantees enforced by the tool
- `KILLED` tickets cannot be audited again or approved.
- Approval needs an interactive terminal, the exact mint and size, and the typed phrase `approve <id>`.
- A buy needs `APPROVED` status and a verdict younger than 15 minutes.
- The database allows one BUY per ticket.
