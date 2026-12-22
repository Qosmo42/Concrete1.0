# Research Plan — Hybrid RAG Engine (Project 1 of 3)

Status: COMPLETE (2026-12-20). Findings live in the numbered notes; each ends
with a source log. Next phase: design artifacts A1-A7 in docs/design/.

| Question | Findings file | State |
|----------|---------------|-------|
| R1 hybrid retrieval | 01-hybrid-retrieval.md | closed (3 open questions -> golden-set phase) |
| R2 reranking | 02-reranking.md | closed (latency/accuracy deltas -> spike + eval) |
| R3 vector store | 03-vector-store.md | closed with leaning (Qdrant vs pgvector -> spike + ADR) |
| R4 embeddings | 04-embeddings-chunking.md | closed (bge-m3 GGUF spike pending) |
| R5 chunking | 04-embeddings-chunking.md | closed (paragraph-group default candidate) |
| R6 evaluation | 06-evaluation-production.md | closed (metric plan set) |
| R7 production | 06-evaluation-production.md | closed (error taxonomy + log schema) |
Rule enforced: no architecture choice before evidence. Every decision in the ADRs
must cite a source from this research or an experiment we run ourselves.

## Questions to answer (each becomes an ADR input)

### R1. Hybrid retrieval: does it pay, and how do we fuse?
- When does BM25 + dense fusion beat dense-only? (query types: exact identifiers,
  rare terms, OOV vs semantic paraphrase)
- Fusion methods: Reciprocal Rank Fusion vs score normalization (min-max/z-score)
  vs learned combination. Trade-offs, defaults in the literature.
- Sources: Qdrant hybrid-search docs, Weaviate/Pinecone engineering posts,
  Anthropic "Contextual Retrieval", RRF original paper (Cormack et al. 2009),
  recent fusion-comparison evaluations.

### R2. Reranking: which stage, which model class?
- Cross-encoder vs ColBERT-style late interaction vs LLM reranker: accuracy gain
  vs latency/cost per stage.
- When is reranking NOT worth it (already-good retrieval, strict latency budget)?
- Open-weight reranker options and their license/size constraints for local dev.
- Sources: reranker model cards (HF), Cohere/Jina/Vespa docs, evaluation posts.

### R3. Vector store: which one, justified by requirements?
- Requirements to test candidates against: native hybrid (dense+sparse) support,
  payload filtering, Docker single-node ops, Python client, license, resource use.
- Candidates: Qdrant, pgvector (+ Postgres BM25 path), Chroma, Milvus/Qdrant-lite,
  Weaviate. No pre-picked winner.
- Sources: official docs per candidate (hybrid + filter features), comparison
  posts (treat vendor comparisons skeptically, prefer docs + own tests later).

### R4. Embeddings: local vs API, and which model?
- Constraint: dev default must run free/local (her llama.cpp at 127.0.0.1:8080 is
  the chat model; embeddings need their own endpoint/model).
- Candidates: bge-m3 (dense+sparse in one model), nomic-embed, snowflake-arctic,
  OpenAI text-embedding-3-small (cloud demo path).
- Criteria: MTEB retrieval scores (esp. non-English/multilingual), dim size,
  GGUF/sentence-transformers availability, hosting path for cloud demo.
- Sources: MTEB leaderboard, model cards, llama.cpp embedding support docs.

### R5. Chunking and context preparation
- Fixed-size vs structure-aware vs sentence-window vs late chunking; evidence of
  impact on retrieval quality; cost of each.
- Sources: Anthropic contextual retrieval (numbers), Jina late-chunking post,
  LlamaIndex chunking docs.

### R6. Evaluation: what do we measure and with what denominators?
- Retrieval: recall@k, MRR, nDCG@k — definitions and how golden sets are built.
- Generation: faithfulness/groundedness, answer relevancy, context precision/recall
  (RAGAS-style). LLM-as-judge: known biases, when acceptable.
- Our eval must be consumable by Project 3's shared framework later
  (interface seam decided now in A4).

### R7. Production engineering baseline (applies to all 3 projects)
- Idempotent ingestion (content-hash dedupe, resumable pipelines), retry/backoff,
  graceful degradation when LLM/embedding endpoint is down.
- Structured logging event schema, correlation IDs, cost+latency measurement
  points, integration-test strategy (fake LLM/embedder fixtures).
- Sources: structlog docs, 12-factor, FastAPI docs, Stripe-style idempotency
  key patterns.

## Method
- Local browser (Chrome) for all web research; each finding recorded with URL,
  date, and a one-line "what we take from it".
- Findings files: `docs/research/NN-<topic>.md` (one per question group).
- After research closes: A1 problem spec → A2 requirements → A3 threat model →
  A4 architecture + ADRs → A5 (n/a if no agent loop; documented why) → A6 eval
  plan → A7 implementation plan.
- Any disagreement between sources is logged in `docs/design/DESIGN.md` with the
  resolution rule (prefer: official docs > replicated experiments > vendor posts).

## Source log

Per-finding source logs live at the bottom of each numbered notes file
(01, 02, 03, 04, 06). No separate master log — one source of truth per topic.
