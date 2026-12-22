# A7 — Implementation Plan

Built from A1-A6. Every item cites the artifact section that justifies it.
Learning split: this build cycle is **ASSIST** (assistant writes, Grishma
reviews and can explain every line) per the owner's explicit "finish everything"
instruction; milestones marked (L?) are the ones she may optionally type
herself for practice.

**Design budget:** ~1 day (<= ~15% of the build cycle). Spent on research
(5 commits) + A1-A7 (this set). When exhausted, remaining open items stay
provisional with owners (see Risks) and building proceeds.

**Verification command for every milestone:** `make check` (ruff + mypy strict
+ pytest) green, plus the milestone's own acceptance test.

---

## M0 — Engineering baseline  (small)
**Goal:** a repo that runs `make check` and `make eval` (eval stub) on an empty
skeleton, with CI. (Justifies: A1 constraints, skill M0.)
**Scope:** `pyproject.toml`, `Makefile`, `.github/workflows/ci.yml`, `README.md`
skeleton, `.env.example`, `src/rag_engine/__init__.py`, `tests/test_smoke.py`.
**Acceptance criteria:**
- [ ] `make check` green on a clean clone.
- [ ] `make eval` runs a stub and exits 0.
- [ ] CI workflow runs `make check`.
- [ ] `.env.example` documents every setting in the A4 backend-switch table.
**Learning:** ASSIST.

## M1 — Ingestion pipeline  (medium) (L? chunker)
**Goal:** documents -> idempotent, resumable indexed chunks. (F1, F2, F11; A4
data model; research 05 chunking.)
**Scope:** `src/rag_engine/ingest/` (normalizer, chunker, coordinator),
`src/rag_engine/models.py` (Chunk, chunk-id), fakes for embedder/store.
**Acceptance criteria:**
- [ ] `test_ingest_idempotent`, `test_chunk_id_stable`, `test_ingest_resume`
      pass.
- [ ] Chunker is paragraph-aware with a token cap; strategy is config.
- [ ] Oversized-file rejection test (A3) passes.
**Learning:** ASSIST (chunker core logic is L? if Grishma wants to type it).

## M2 — Vector store spike + adapter  (medium)
**Goal:** pick the store with evidence; land the adapter interface. (A4 seam +
ADR; research 03; resolves provisional Qdrant/pgvector + bge-m3 questions.)
**Scope:** `src/rag_engine/store/` (adapter protocol, Qdrant impl, pgvector
impl), `docs/design/adr/ADR-001-vector-store.md`, spike script + notes.
**Acceptance criteria:**
- [ ] Spike: same tiny corpus into both stores; record hybrid recall + ops
      friction; ADR-001 written and committed (choice/why/rejected).
- [ ] `test_store_adapter` passes against both impls (shared contract test).
- [ ] bge-m3-GGUF via llama-server measured (RAM/latency/BOS pitfall) OR the
      fallback (small dense + BM25) chosen, recorded in the ADR.
**Learning:** ASSIST.

## M3 — Hybrid retrieval + fusion + rerank  (medium) (L? fusion)
**Goal:** one ranked list from dense + lexical, fused, optionally reranked.
(F3, F4, F5; research 01/02.)
**Scope:** `src/rag_engine/retrieval/` (hybrid query, RRF fusion, reranker
wrapper), `tests/`.
**Acceptance criteria:**
- [ ] `test_hybrid_beats_dense_exact`, `test_fusion_config`, `test_rerank_toggle`,
      `test_rerank_cap` pass.
- [ ] `hybrid_vs_dense_delta` computed on the golden set (even if golden is
      provisional) and recorded.
**Learning:** ASSIST (RRF fusion is L? — it is the clearest "learn it" core).

## M4 — LLM boundary + generation + citations  (medium)
**Goal:** provider-agnostic generate-with-citations + graceful degradation.
(F6, F7, F10; A3; research 07 retry taxonomy.)
**Scope:** `src/rag_engine/llm/` (ChatClient/Embedder protocols, local + fake
impls, retry/backoff/classifier, redaction), `src/rag_engine/generate/`
(prompt assembler, generator, validator, citation resolver), `tests/`.
**Acceptance criteria:**
- [ ] `test_backend_switch`, `test_retry_classification`, `test_retry_cap`,
      `test_429_no_retry_after`, `test_secret_redaction`,
      `test_llm_down_degrades`, `test_malformed_output`,
      `test_injection_via_chunk`, `test_injection_via_query`,
      `test_citations_valid` pass.
**Learning:** ASSIST.

## M5 — FastAPI service + observability  (medium)
**Goal:** thin API over the components + fixed-schema structured logging.
(F9; A4 log schema; A1 non-goal "no UI".)
**Scope:** `src/rag_engine/api/` (`/ingest`, `/query`, `/health`),
`src/rag_engine/observability/` (log schema emitter), `tests/` (httpx ASGI).
**Acceptance criteria:**
- [ ] `test_log_schema`, `test_api_query_happy_path`, `test_api_llm_down` pass.
- [ ] `/health` reports store + embedder + LLM reachability.
**Learning:** ASSIST.

## M6 — Eval harness + golden set + benchmark  (medium) (L? metrics)
**Goal:** `make eval` produces committed metrics; benchmark decides rerank
default and records the hybrid justification. (F8; A6; resolves F5 default.)
**Scope:** `evals/golden/` (40 queries + answers + relevance map),
`src/rag_engine/eval/` (Metric protocol, retrieval metrics, judge metrics),
`evals/results/`, benchmark script.
**Acceptance criteria:**
- [ ] `make eval` writes `evals/results/latest.json` with all A6 metrics +
      denominators; committed.
- [ ] `test_key_not_in_index`, `test_eval_metrics_denominators` pass.
- [ ] Rerank default (on/off) recorded from `rerank_delta`.
**Learning:** ASSIST (metric math is L? — good practice).

## M7 — Package, Docker, docs, ship  (medium)
**Goal:** deployable + presentable. (A1; skill Ship section.)
**Scope:** `Dockerfile`, `docker-compose.yml` (app + qdrant/pgvector),
`README.md` (CI badge, mermaid diagram, quickstart, backend-switch table, eval
numbers), `demo/SCRIPT.md`, `marketing/` entries, repo topics.
**Acceptance criteria:**
- [ ] `docker compose up` brings up the stack; `/query` answers end-to-end.
- [ ] README claims cite only `make eval` numbers.
- [ ] Demo script + Upwork/LinkedIn entries drafted.
**Learning:** ASSIST.

---

## Risks + provisional assumptions (owner: Grishma unless noted)

| Risk / open item | Provisional assumption | Validation |
|------------------|------------------------|------------|
| Vector store choice | Qdrant (native hybrid) | M2 spike -> ADR-001 |
| Embedding backend | bge-m3-GGUF via llama-server | M2 spike (RAM/latency/BOS) -> fallback small-dense+BM25 |
| Hybrid beats dense on OUR corpus | yes, direction positive | M3/M6 `hybrid_vs_dense_delta` |
| Rerank worth its latency | unknown | M6 `rerank_delta` sets the default |
| Contextual prefixes worth ingest cost | unknown | M6 A/B on golden set |
| Local CPU latency misses p95 | acceptable, cloud = fast demo | M6 benchmark |
| bge-m3 UGM/BOS pitfall | embeddings may be subtly wrong | M2 sanity vs sentence-transformers reference |

**Design review gate:** assistant produced this plan; every item traces to
A1-A6 or a research note. Per the owner's "finish everything / you can start"
instruction, implementation proceeds after these design artifacts are
committed; Grishma reviews at milestone boundaries and may reclaim any (L?)
milestone.
