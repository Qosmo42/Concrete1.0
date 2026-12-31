---
name: momentum-scoring
description: The transparent 0-100 momentum score computed by grokdesk signal.
used_by: SIGNAL
---

# Momentum Scoring

## Formula
Each run records a curve snapshot. With at least two snapshots:
- 1-minute SOL inflow: up to 35 points (full at 1.5 SOL).
- 5-minute SOL inflow: up to 40 points (full at 5 SOL).
- Curve position: up to 25 points, highest at 50 % of the way to graduation.

Confidence: LOW under 3 snapshots, MEDIUM under 10, HIGH otherwise.

## Use
The score is evidence for CHIEF and RISK. It is not a buy signal and it never overrides a KILL.
Report every component so a human can check it.
