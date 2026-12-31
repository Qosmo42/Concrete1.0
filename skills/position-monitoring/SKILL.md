---
name: position-monitoring
description: Watching open paper positions and applying exit and rug rules with grokdesk monitor.
used_by: RUG, EXIT
---

# Position Monitoring

## Exit rules (checked in this order)
1. `graduated` - the curve completed.
2. `rug_alert_curve_drained` - curve SOL fell 50 % from its peak since entry.
3. `stop_loss` - value down 30 % from cost.
4. `take_profit` - value up 120 % from cost.
5. `trailing_stop` - value down 35 % from its peak (once in profit).
6. `max_hold` - held for 1 hour.

Thresholds come from `GROKDESK_STOP_LOSS_PCT`, `GROKDESK_TAKE_PROFIT_PCT`,
`GROKDESK_TRAILING_STOP_PCT`, `GROKDESK_MAX_HOLD_SECONDS`.

## Method
Run `grokdesk monitor` every 1-5 minutes while positions are open. Each pass returns HOLD,
SELL (with the rule) or BLIND per position. A BLIND position is escalated, never ignored.
