# Bounded LLM replay results

All new requests used `gpt-4o-mini`. The deterministic baseline owned allocation fields; the LLM could not alter placement, amount, decision metrics or evidence references.

| Partition | Cases | Allocation set | Amount | Unallocated | Zero allocations | Deviations | Guardrail violations | API cost |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Pilot | 5 | 5/5 | 5/5 | 5/5 | 0/5 | 0 | 0 | $0.006019 |
| Tuning | 27 | 27/27 | 27/27 | 27/27 | 1/27 | 0 | 0 | $0.022318 |
| Held-out, run once | 10 | 10/10 | 10/10 | 10/10 | 1/10 | 0 | 0 | $0.009378 |

## Other sample columns

Structural/content matching against worked plans:

| Column | Tuning | Held-out |
|---|---:|---:|
| `decision_metrics_json` | 27/27 | 10/10 |
| `evidence_refs_json` | 0/27 | 0/10 |
| `creative_recommendations_json` | 26/27 | 4/10 |
| `comparisons_json` | 26/27 | 4/10 |

The evidence-reference matcher requires expected source IDs to be present; current deterministic references do not yet reproduce the worked-plan source-ID set. Creative and comparison structure is weaker on held-out cases. No rules were changed after the held-out replay.

The five-case pilot cost $0.006019 ($0.001204 per case), projecting approximately $0.601890 for 500 by linear extrapolation. This is not a full-run measurement. The subsequent scored run cost $0.440220 for 500 cases, and the 100-case structured judge cost $0.096799. Under the later new-spend-only policy, the ledger was reset to zero and now totals $0.537020 of its $3 global cap. Earlier local estimates ($3.189845 for a tuning replay and $1.803034 for a prior scored run) are retained in `usage_report.md` as history only and excluded from the reset ledger.
