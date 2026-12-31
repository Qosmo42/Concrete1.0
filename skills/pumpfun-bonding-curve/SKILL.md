---
name: pumpfun-bonding-curve
description: How a pump.fun bonding curve works and how to read it with grokdesk curve.
used_by: SCOUT, WHALE, SIGNAL
---

# Pumpfun Bonding Curve

## The curve
Every pump.fun coin starts on a constant-product bonding curve owned by program
`6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`. The curve account is a PDA of
`["bonding-curve", mint]`. It stores virtual and real reserves of SOL and tokens.

- Price = virtual SOL / virtual tokens. A fresh curve starts near 0.000000028 SOL per token.
- Buying adds SOL and removes tokens, so price rises along the curve.
- When all ~793.1M curve tokens are sold the curve is `complete` and the coin graduates.
  Grok Trading Desk does not trade graduated coins.

## Reading it
`grokdesk curve <mint>` returns reserves, `spot_price_sol_per_token`,
`graduation_progress` (0-1), `complete`, the creator, and the pump.fun link.

## Paper fills
Paper buys and sells use the same constant-product formula with the fee in
`GROKDESK_FEE_BPS`. They ignore slippage from other traders between quote and fill, so real
results would be worse. Say so whenever you report paper results.
