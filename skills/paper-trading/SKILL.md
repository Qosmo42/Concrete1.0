---
name: paper-trading
description: How paper buys and sells are simulated and what they prove (and do not prove).
used_by: SNIPER, EXIT
---

# Paper Trading

## Commands
- `grokdesk paper buy <id>` - SNIPER only, once per approved ticket.
- `grokdesk paper sell <id> [--fraction 0.5] [--reason text]` - EXIT and RUG.
- `grokdesk portfolio` - paper cash, equity and marks.

## What a paper fill is
A fill priced on the live curve at the moment of the command, minus the fee assumption,
written to `var/ledger.sqlite` with `source = paper`. No transaction exists.

## What it does not prove
Paper fills skip competition, latency, priority fees and MEV. Real fills on pump.fun are
usually worse. Never present paper results as real profit or as a forecast.
