# A2 — Requirements

Every row has a proof method. A requirement without one is deleted.

## Functional

| ID | Requirement | Priority | Proof (test / demo check) |
|----|-------------|----------|---------------------------|
| F1 | Ingest documents: normalize -> chunk (paragraph-aware, token-capped) -> embed -> index into the vector store | P0 | `test_ingest_idempotent`: ingest the same corpus twice, stored point count unchanged, no duplicate chunk ids |
| F2 | Chunk id is deterministic: SHA-256 of (normalized chunk text + embedding model id + chunker config) | P0 | `test_chunk_id_stable`: same input -> same id; changed model id -> different id |
| F3 | Hybrid retrieval: dense vector search + lexical (BM25 / learned-sparse) search, fused server-side into one ranked list | P0 | `test_hybrid_beats_dense_exact`: a query containing a rare identifier ranks its chunk in top-3 under hybrid, and the dense-only baseline is measured and recorded (ADR input) |
| F4 | Fusion method configurable (default RRF); weights tunable only via eval train/val split | P1 | `test_fusion_config`: switching fusion changes ranking deterministically; default == RRF |
| F5 | Reranking stage behind a flag; default on/off decided by eval numbers (A6), not preference | P1 | `test_rerank_toggle`: flag off -> no reranker call; flag on -> scores monotonic; eval report shows MRR delta |
| F6 | Generation with citations: every answer sentence cites >=1 retrieved chunk id; chunk ids in the answer must exist in the store | P0 | `test_citations_valid`: generated answer's cited ids all resolve; uncited-answer rate measured on golden set |
| F7 | Provider-agnostic LLM + embedding boundary: chat and embed calls go through one interface; backend switched only by `.env` | P0 | `test_backend_switch`: same query against a fake backend and the local backend produces identical call shapes; no provider import leaks above the boundary |
| F8 | Project-local eval harness runnable via `make eval`, emitting metrics with denominators | P0 | `make eval` exits 0 and writes `evals/results/latest.json` with recall@5, MRR, nDCG@5, faithfulness, cost, p95 |
| F9 | Structured logging: every LLM/embedding/retrieval call logs the fixed event schema (see A4 Part B) | P0 | `test_log_schema`: emitted log lines parse as the schema; include latency_ms, tokens, cost, error_type |
| F10 | Graceful degradation: if the LLM is unreachable, retrieval still returns chunks + an explicit "generation unavailable" marker; never a bare 500 | P0 | `test_llm_down_degrades`: fake LLM raises -> HTTP 200 with chunks + marker; if embedder down -> ingestion queues and resumes |
| F11 | Idempotent, resumable ingestion: a crash mid-ingest can be restarted without duplicates or lost chunks | P1 | `test_ingest_resume`: kill after k chunks, re-run, final state == full ingest |

## Non-functional

- **LLM unavailable** -> retrieval-only response (chunks + marker), ingestion
  persists and resumes. (Proven by F10 tests.)
- **Embedding model unavailable** -> ingestion pauses, work is queued/durable,
  resumes on restart. (F10, F11.)
- **Cost per query target:** <= $0.01 on the local backend (embedding + rerank
  are local; only the generator may be a paid API in cloud-demo mode). Measured
  by F8 eval (cost column).
- **Latency target:** p95 < 4s per query end-to-end on the local backend
  (retrieval + rerank + generation), measured by F8 eval (p95 column).
- **Correctness target vs golden set:** recall@5 >= 0.90 and MRR >= 0.70 on the
  frozen 40-query set; regression below target blocks the milestone (A6).
- **Reliability under retry:** transient errors (408/429/5xx/timeout) retried
  with exponential backoff + jitter + attempt cap; terminal errors (400/401/404/
  422) not retried. (Proven by `test_retry_classification` unit tests.)

*Gate check: every row F1-F11 and every NFR has a proof method. None deleted.*
