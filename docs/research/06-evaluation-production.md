# R6 + R7 — Evaluation and Production Engineering: Evidence Notes

Date: 2026-12-20. Local browser research.

## R6 — Evaluation

### Source 1 — RAGAS docs, "Available Metrics" (official)

URL: https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/

RAG metric families (official list):
- Retrieval/context: Context Precision, Context Recall, Context Entities
  Recall, Noise Sensitivity.
- Generation: Response Relevancy, Faithfulness (+ multimodal variants).
- Agent/tool-use (relevant to Project 2): Topic Adherence, Tool Call
  Accuracy, Tool Call F1, Agent Goal Accuracy.
- Reference-free vs reference-based: some metrics need a ground-truth answer,
  some do not. LLM-based metrics consume LLM calls (cost!) per evaluation run.
- Non-LLM options: Exact Match, string similarity, BLEU/ROUGE/CHRF, semantic
  similarity, rubrics/aspect-critics.

Take:
- Metric plan for this project: retrieval leg = recall@k + MRR + nDCG@k against
  a golden relevance map (deterministic, free, fast — run in CI);
  generation leg = faithfulness + response relevancy via LLM-as-judge
  (RAGAS-style) on a schedule, not on every commit (cost control).
- The eval interface must accept pluggable backends (local judge model vs
  cloud judge) — same provider-agnostic rule as everything else.
- Project 3 will generalize these into the shared framework; keep metric
  definitions and golden-dataset format importable/stable from day one.

### Source 2 — Shaukat et al. (carried from R5)

- Used nDCG@5 (primary), Hit@5, MRR with graded relevance from an LLM
  evaluator. Validates this metric triad as current practice for chunking/
  retrieval comparisons.

### Classic IR definitions (reference, no fetch needed)

- recall@k = |retrieved_k ∩ relevant| / |relevant|; MRR = mean of 1/rank of
  first relevant doc; nDCG@k = graded-gain DCG divided by ideal DCG.
  Denominators are explicit per query — every eval number we publish must
  state its denominator (e.g. "recall@5 across 40 golden queries").

## R7 — Production engineering baseline

### Source 1 — MLflow, "API Error Handling for LLM Apps" (Nov 2026)

URL: https://mlflow.org/articles/api-error-handling-llm/

Error classification (their table, aligned with Google/Fireworks/Anthropic
guidance):
- Retryable: 408, timeouts, 429 (rate limit), 500, 502, 503, 504, Anthropic
  529 (overload), socket timeouts, TCP disconnects.
- Terminal (fix, don't retry): 400, 401, 404, 422.
- The 429 trap: rate-limit 429 vs spending-cap 429 (no Retry-After, persists
  until quota resets). Rule: 429 surviving the full retry budget without
  Retry-After -> quota problem -> alert + fallback, not a longer wait.
- Retry policy: exponential backoff + jitter + hard attempt cap + honor
  Retry-After. Retry in ONE layer only (avoid multiplicative retries).
- Timeouts per workload class: interactive chat vs agent loop vs batch.
- Idempotency makes retries safe; fallback model for sustained failures;
  degrade gracefully when everything is down.
- Trace every attempt: error type, status code, latency, request ID —
  "a retry you cannot see is a retry you cannot tune".
- Parse structured error bodies (error.type, request_id), not just status.

Take (becomes A2 non-functional requirements + A4 logging schema):
- LLMClient boundary: retry classifier, backoff+jitter, attempt cap,
  single retry layer, per-workload timeout config.
- Structured log event schema from day one: {event, request_id, stage,
  provider, model, latency_ms, tokens_in, tokens_out, cost_estimate,
  error_type, status}. Cost/latency measurement points wrap every LLM call.
- Graceful degradation: if embeddings endpoint is down -> ingestion queue
  persists and resumes; if LLM is down -> retrieval-only endpoint still
  answers (return chunks + "generation unavailable" marker), never 500 the
  whole request.

### Source 2 — Idempotent ingestion (pattern, standard practice)

- Content-hash (SHA-256 of normalized chunk text + model id + chunker config)
  as point id / dedupe key; re-ingesting the same corpus is a no-op or an
  update, never duplicates. Upsert semantics (ON CONFLICT DO UPDATE in
  pgvector; point id upsert in Qdrant) make the pipeline resumable after
  crashes.

## Implementation-verification results (same session, local browser)

- bge-m3 GGUF exists and is maintained: gpustack/bge-m3-GGUF,
  lm-kit/bge-m3-gguf, myllmbox/bge-m3-GGUF (Hugging Face).
- llama-server serves OpenAI-compatible /v1/embeddings when started with the
  --embeddings flag (llama.cpp examples/embedding; multiple guides, Feb 2026).
- Known pitfall (node-llama-cpp issue #683, Oct 2026): UGM-vocab models
  (bge-m3 included, XLM-RoBERTa conversion) may need BOS prepended for
  correct embeddings — verify embedding quality against sentence-transformers
  reference during the spike; do not assume.
- Concurrency note (myllmbox repo guidance): keep ~4 requests in flight per
  llama-server (slots/-np default 4); fewer leaves capacity unused.

## Open questions carried forward

- Q1 (spike): bge-m3 GGUF via llama-server on her hardware — measure
  embeddings latency for 512-token chunks, RAM footprint, and dense-vector
  sanity vs a sentence-transformers reference. Decide local default embedding
  backend (bge-m3 GGUF vs smaller model) from numbers.
- Q2: Does Qdrant's in-server inference path (its own embedding API) or our
  own embedder service win? Leaning: our own embedder service (provider-
  agnostic, testable with fakes) — record in ADR.

## Source log

| Date       | URL | Claim used |
|------------|-----|------------|
| 2026-12-20 | docs.ragas.io/en/stable/concepts/metrics/available_metrics/ | RAG + agent metric families; LLM-judge cost note |
| 2026-12-20 | mlflow.org/articles/api-error-handling-llm/ | retryable vs terminal table; 429 trap; backoff+jitter+cap; per-workload timeouts; trace-every-attempt |
| 2026-12-20 | huggingface.co/gpustack/bge-m3-GGUF (+ lm-kit, myllmbox) | bge-m3 GGUF availability |
| 2026-12-20 | github.com/ggml-org/llama.cpp (examples/embedding) | llama-server /v1/embeddings via --embeddings flag |
| 2026-12-20 | github.com/witchcatai/node-llama-cpp/issues/683 | UGM-vocab BOS pitfall for bge-m3 |
