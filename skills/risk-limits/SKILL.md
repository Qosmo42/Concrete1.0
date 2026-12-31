---
name: risk-limits
description: The numbers that bound the paper account: size, positions, trades per day, loss halts.
used_by: CHIEF, RISK, EXIT
---

# Risk Limits

## Defaults (override with GROKDESK_* env vars; see `.env.example`)
| Limit | Default | Env var |
|-------|---------|---------|
| Paper starting balance | 1 SOL | `GROKDESK_PAPER_START_SOL` |
| Max size per trade | 2 % of equity (hard cap 10 %) | `GROKDESK_MAX_TRADE_FRACTION` |
| Max open positions | 3 | `GROKDESK_MAX_OPEN_POSITIONS` |
| Max buys per UTC day | 20 | `GROKDESK_MAX_TRADES_PER_DAY` |
| Daily loss halt | 5 % of day-open equity | `GROKDESK_DAILY_LOSS_HALT_FRACTION` |
| Drawdown halt | 15 % from peak equity | `GROKDESK_DRAWDOWN_HALT_FRACTION` |
| Liquidity floor | curve SOL >= 10x size | `GROKDESK_LIQUIDITY_MULTIPLE` |
| Fee assumption | 1.25 % per side | `GROKDESK_FEE_BPS` |

## Halts
A halt latches in the ledger and blocks new tickets and buys. Exits still work. Only a human
clears it with `grokdesk halt clear` at a terminal. Check with `grokdesk halt status`.
