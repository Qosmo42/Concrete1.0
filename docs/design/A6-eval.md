# A6 — Verification & Eval

**Golden dataset:** N = 40 hand-labeled queries in `evals/golden/queries.jsonl`,
each `{query_id, query, relevant_chunk_ids[]}`. Reference answers in
`evals/golden/answers/<query_id>.json` (kept out of anything the retriever
reads — enforced by `test_key_not_in_index`). Relevance map derived from the
ingested corpus so every `relevant_chunk_id` resolves.

The 40 queries are chosen to span the failure modes the research named:
- ~12 exact-identifier / rare-term queries (the BM25 leg's job; dense-only
  should visibly underperform — this is the hybrid justification).
- ~12 semantic-paraphrase queries (the dense leg's job).
- ~8 mixed / multi-hop queries.
- ~8 adversarial (injection-ish, ambiguous, or unanswerable-from-corpus).

**Metrics (always with denominators):**

Retrieval (deterministic, free, run in CI on every commit):
- `recall@5` = (relevant chunks in top-5) / (total relevant) per query, mean
  over 40. Target >= 0.90.
- `MRR` = mean of 1/rank(first relevant). Target >= 0.70.
- `nDCG@5` using graded relevance where labeled.
- `hybrid_vs_dense_delta` = recall@5(hybrid) - recall@5(dense-only). This is
  the number that justifies the hybrid architecture in the README. Reported,
  not thresholded (it is evidence, direction expected positive).
- `rerank_delta` = MRR(rerank on) - MRR(rerank off). Decides the F5 default.

Generation (LLM-as-judge, scheduled / on-demand, not every commit — cost):
- `faithfulness` = fraction of answer claims supported by cited chunks
  (RAGAS-style judge). Target >= 0.85 with the cloud judge; local judge is a
  weaker proxy and is reported but not gated.
- `answer_relevancy` = judge score. Reported.
- `citation_valid_rate` = fraction of cited ids that resolve (deterministic,
  CI). Target = 1.00.
- `uncited_answer_rate` = answers with zero citations. Reported.

Cost & latency (every run):
- `cost_per_query` (USD; 0.0 local). Target <= $0.01.
- `p95_latency_ms` end-to-end. Target < 4000.

**How it runs:** `make eval` executes the deterministic suite and writes
`evals/results/latest.json` (+ a dated copy). Regressions below target block
the milestone. The judge suite runs via `make eval-judge` (needs an LLM
endpoint). Results are committed.

*Gate check: README/LinkedIn claims cite `make eval` output only — the
`hybrid_vs_dense_delta`, `recall@5`, `MRR`, `cost_per_query`, `p95_latency_ms`
numbers come from committed results, never "I watched it work".*

**Project 3 reuse note:** the `Metric` protocol and the golden-dataset format
are frozen (A4 Part B) so `llm-eval-observability` can import them without
forking. This project's harness is the reference implementation.
