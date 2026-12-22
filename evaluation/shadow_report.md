# Bounded shadow run

Run ID: `20261213T073806Z-shadow`
Cases requested: 100; output rows: 100; fresh trace directory: `C:\Users\abc\Downloads\hackerrank-orchestrate-december26\code\traces\20261213T073806Z-shadow`
Model: pinned `gpt-4o-mini-2024-07-18`; prompt version: `campaign-planner-v4-candidate-tools`
Cost: $0.197387; cost/case: $0.001974; API attempts: 439; successful responses: 414; cache hits: 47; tokens: 1065892 prompt + 62505 completion (161299 cached prompt + 19176 cached completion); latency: 1107.7s.
LLM/baseline allocation and amount disagreements: 0/100; unallocated matches: 100/100; zero allocations: 6/100; guardrail violations: 0; baseline-only validation failures: 0; deterministic budget fallbacks: 8.
Per case: 4.39 API attempts; 4.14 successful model responses; 2.51 model-dispatched tools; 5.51 model + deterministic bootstrap tool calls; 3.96 post-plan verification queries. Explicitly rejected over-cap tool requests: 34.

## Errors

{"budget cap reached":8}

## Ablation

Deterministic rule-only plan validation failures: 0; agent plus guardrail validation failures: 0. Baseline evidence references are counted as returned deterministic tool evidence.

## Largest allocation disagreements

None; all 100 final plans matched baseline allocation pairs and amounts.
