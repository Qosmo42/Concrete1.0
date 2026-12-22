# Token usage and cost report

## New-spend ledger (reset to zero by policy)

Only spend after the reset is charged to the current ledger. The $3.00 global and $1.50 per-run caps are enforced by reserving a call's conservative maximum before submission.

| Run | API calls | Prompt tokens | Completion tokens | Cache hits | Cost | Latency |
|---|---:|---:|---:|---:|---:|---:|
| Scored 500 | 500 | 2,481,317 | 113,371 | 0 | $0.440220 | 1,628.1 s |
| Structured judge (100 cases) | 100 | 602,106 | 10,806 | 0 | $0.096799 | 219.8 s |
| **Total since reset** | **600** | **3,083,423** | **124,177** | **0** | **$0.537020** | **1,847.9 s** |

End-of-run ledger: **$0.537020 / $3.00**. Both runs remained under the $1.50 per-run cap. The scored run had 0 deterministic cap completions; its output has 500 rows.

The five-request pilot previously projected about $0.601890 for 500, versus actual scored-run spend of $0.440220. The pilot projection was approximate; the full run was completed under the reset budget policy.

## Historical estimates (not charged to the reset ledger)

Older local artifacts report a 27-case GPT-5.4 tuning run at $3.189845 and a prior 500-request run at $1.803034. Earlier tuning/held-out/pilot replays cost $0.037715. These values remain for historical context only and were excluded when the new-spend ledger was reset to $0.

All calls after reset used `gpt-4o-mini`, at $0.15 per million input tokens and $0.60 per million output tokens. The alias is marked deprecated in [current OpenAI model documentation](https://developers.openai.com/api/docs/models/gpt-4o-mini); verify availability before future use. No API key or credential is included in the package.
