# A5 — Agent Design

**This project is a deterministic pipeline, not an agent loop.** There is no
open-ended tool-calling cycle: ingestion is a fixed sequence and a query runs
retrieve -> fuse -> (rerank) -> generate -> validate once. The multi-agent
orchestration, tool-calling and HITL lives in Project 2
(`agentic-workflow-engine`), which consumes this project's retrieval as a tool.

Why record A5 anyway: the stage contracts below are the "loop-free" equivalent
of an agent design, and Project 2 will wrap them as typed tools. Documenting
them here keeps the seam honest.

## Pipeline stage contracts (typed, Pydantic)

| Stage | Input contract | Output contract | Calls |
|-------|----------------|-----------------|-------|
| Ingest | `IngestRequest{source_path, chunker_config}` | `IngestResult{doc_id, chunk_ids[], skipped[], cost}` | Chunker, Embedder, VectorStore |
| Retrieve | `QueryRequest{text, top_k, rerank: bool, filters?}` | `RetrievalResult{chunks: RetrievedChunk[], fusion: str, latency_ms}` | Embedder, VectorStore, (Reranker) |
| Generate | `GenerationInput{query, chunks: RetrievedChunk[]}` | `GenerationOutput{answer, citations: str[], grounded: bool}` | ChatClient |
| Validate | `GenerationOutput` | `ValidatedAnswer{answer, citations[], verified: bool}` | CitationResolver |

## Critic step

The Validator is the independent check: it re-resolves every cited chunk id
against the store and flags answers whose citations do not verify
(`grounded=False`). The generator's own claim of being grounded is never
evidence — A6 decides. (Mirrors the A5 gate.)

## Budgets (mandatory, even without a loop)

- Max rerank candidates per query: 50 (configurable).
- Max generation tokens per query: 700.
- Max ingest tokens per document: configurable per-file cap.
- Max retry attempts per LLM call: 4 (backoff + jitter), single retry layer.
- Per-query cost budget recorded; over-budget is logged, not silently allowed.

## Failure behavior

- Provider down -> retrieval-only response (chunks + "generation unavailable"),
  never a bare 500 (F10).
- Malformed output -> Pydantic reject -> one repair retry -> degrade (F10, A3).
- Budget exhausted -> stop, log, return best-effort with the marker.

**Termination policy:** the pipeline always terminates — there is no loop to
stop. Each stage is single-pass; retries are bounded by the attempt cap.

*Gate check: success is never the generator's own claim — A6 decides.*
