---
name: holder-analysis
description: Reading holder concentration and creator holdings for a pump.fun coin.
used_by: RISK, WHALE
---

# Holder Analysis

## Method
`grokdesk audit <mint>` reports `top10_concentration` and `creator_holdings`.
- The bonding curve's own token account holds most of the supply early on. The tool excludes it.
- Holder data comes from `getTokenLargestAccounts` (top 20 accounts). A creator outside the
  top 20 is reported as "below the top-20 list".

## Reading the result
- Top 10 >= 20 %: a few wallets can crash the price; CONDITIONAL at best.
- Creator >= 5 %: the creator can dump into buyers; flag it.
- Many top holders created in the same minute or funded from one wallet: likely a bundle.
  Report it with the source you used.
