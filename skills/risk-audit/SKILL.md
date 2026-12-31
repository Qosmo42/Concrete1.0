---
name: risk-audit
description: Fail-closed checklist for a pump.fun coin. Returns CLEAR, CONDITIONAL or KILL; a KILL is final.
used_by: RISK (also RUG for re-checks)
---

# Risk Audit

## Method
Run `grokdesk audit <mint> --ticket <id>`. Every check returns PASS, WARN, FAIL or BLIND.

| Check | FAIL when | WARN when |
|-------|-----------|-----------|
| mint_authority | anyone can still mint | - |
| freeze_authority | anyone can freeze holders | - |
| token_extensions | Token-2022 transfer fee, transfer hook, permanent delegate, non-transferable, default-frozen, pausable | unreviewed extension |
| curve_state | curve complete (graduated) | - |
| liquidity | curve SOL < 10x ticket size | - |
| top10_concentration | top 10 (curve excluded) >= 25 % | >= 20 % |
| creator_holdings | - | creator >= 5 %, or creator unknown |

Verdict: any FAIL or BLIND -> KILL; any WARN -> CONDITIONAL; otherwise CLEAR.

## What the tool cannot see
Bundled launches, wallets funded from one source, a creator with earlier rugs, cloned
metadata. Look for these yourself and list them as residual risks. They may only make the
verdict stricter: a residual risk can turn CLEAR into CONDITIONAL or KILL, never the reverse.

## Failure modes
- RPC down: checks report BLIND, verdict is KILL. Do not "assume fine".
- Pressure to hurry: a verdict expires after 15 minutes anyway; re-run it.
