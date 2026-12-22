# A4 — Architecture

Evidence base: `docs/research/01..06`. Responsibilities first, technology
second. Only retrofit-expensive seams are decided here; everything else gets an
ADR-lite paragraph.

## Part A — Responsibilities (no product names yet)

| Component | Responsibility |
|-----------|----------------|
| Ingest Coordinator | Normalize source docs, split into chunks, dispatch embed + index. Idempotent, resumable. Owns the chunk-id scheme. |
| Chunker | Paragraph/structure-aware splitting with a token cap. Config-parameterized so eval can A/B strategies. |
| Contextualizer (optional) | Ask the LLM for a 50-100 token situating prefix per chunk (Anthropic method). Behind a flag; cost measured. |
| Embedding Service | Turn chunk text (+ optional context prefix) into dense and lexical/sparse representations via the provider-agnostic embedder. |
| Vector Store Adapter | Persist points (vector(s) + payload) and answer hybrid queries. Hides the concrete store behind one interface. |
| Retrieval Engine | Run dense + lexical sub-queries, fuse (RRF default), optionally rerank, return a ranked list with scores. |
| Reranker | Score (query, chunk) pairs for true relevance. Behind a flag; candidate-capped. Provider-agnostic. |
| Prompt Assembler | Build the generation prompt: system instructions + delimited retrieved chunks + query. Enforces the data/instruction trust boundary. |
| Generator | Call the LLM for a grounded, cited answer. Structured output validated by Pydantic. |
| Citation Resolver | Verify every cited chunk id exists; drop/repair uncited claims. |
| LLM Boundary | The single provider-agnostic client for chat + embeddings. Owns retry/backoff/classification, timeouts, redaction. Nothing above it imports a provider SDK. |
| Eval Harness | Run the golden set, compute metrics with denominators, write `evals/results/latest.json`. Metric interface stable for Project 3 reuse. |
| Observability | Emit the structured log event schema; record cost + latency per call. |
| API Layer | FastAPI endpoints: `/ingest`, `/query`, `/health`, `/eval` trigger. Thin over the components above. |

## Part B — Retrofit-expensive seams (decide now)

| Seam | Decision | Why expensive to retrofit |
|------|----------|---------------------------|
| Data model — what is a Chunk | `{chunk_id, doc_id, ord, text, context_prefix?, token_count, embedding_model_id, chunker_config_id, content_hash}`. `chunk_id = sha256(text ‖ model_id ‖ chunker_config_id)`. | Changing the id scheme later re-indexes everything; changing the payload shape migrates every stored point. |
| Data model — what is a Query result | `RetrievedChunk{chunk_id, score, rank, source_retriever, rerank_score?}`. | Callers (eval, API, Project 2) bind to this shape. |
| LLM boundary | Two protocols: `ChatClient.complete(messages, *, json_schema?) -> ChatResult` and `Embedder.embed(texts) -> list[Embedding]` (+ `embed_sparse` when the model provides it). Concrete impls: `LocalOpenAICompatChat`, `LocalOpenAICompatEmbed`, `FakeChat`, `FakeEmbed`. Selected by `.env`. | Every component above the boundary assumes this shape; leaking a provider SDK upward is the costly mistake. |
| Eval harness | `Metric` protocol: `run(golden, system) -> MetricResult{name, value, denominator, details}`. Golden dataset = `{queries.jsonl, answers/*.json, relevance_map.json}`. Format frozen for Project 3. | Project 3 imports these; a format change forks the framework. |
| Logging event structure | Fixed JSON schema (below). Frozen so Project 3 can aggregate across projects. | Log consumers (and Project 3) break if fields move. |

**Logging event schema (frozen):**
```
{ "event": str,            // ingest.chunk|ingest.point|retrieve.query|rerank.score|generate.call|embed.call|eval.run|error
  "request_id": str,       // correlation id, one per /query
  "stage": str,
  "provider": str,         // local|openai|anthropic|...
  "model": str,
  "latency_ms": int,
  "tokens_in": int, "tokens_out": int,
  "cost_estimate": float,  // USD, 0.0 for local
  "error_type": str|null, "status": int|null,
  "ts": str }
```

## Part C — Other technology choices (ADR-lite)

- **Vector store: Qdrant (provisional) / pgvector (fallback).**
  Why: Qdrant gives dense+lexical+sparse hybrid and fused ranking server-side
  (research 03), best-in-class filtered vector search, Apache-2.0, single-node
  Docker. Rejected alternative: pgvector — vectors live with Postgres data and
  it is the "enterprise DB" story, but lexical fusion is manual (FTS + app-side
  join), which is exactly the liability the hybrid requirement warns about.
  **Status: PROVISIONAL — confirmed or reversed by the M2 spike (same corpus,
  both stores, measure hybrid recall + ops friction). Owner: Grishma.**
- **Fusion: Reciprocal Rank Fusion (RRF), k=2 default.**
  Why: Qdrant docs name plain RRF the safe default when no eval-set tuning is
  done; linear score combination is explicitly unreliable without
  normalization. Rejected alternative: DBSF (needs trust in raw score
  calibration) and alpha-weighted linear fusion (scale mismatch). Weighted RRF
  becomes eligible only after eval train/val tuning. (research 01)
- **Embedding model: bge-m3 (dense + sparse from one model), provisional.**
  Why: one model serves both hybrid legs; multilingual; 8k tokens reduces
  chunking pressure (research 04). Rejected alternative: a smaller dense-only
  model + separate BM25 (more moving parts). **Status: PROVISIONAL — the M2
  spike measures bge-m3-GGUF via llama-server on the owner's hardware (RAM,
  latency, BOS/UGM pitfall). Fallback if too slow: small dense model + store
  BM25. Owner: Grishma.**
- **Chunking: paragraph/structure-aware grouping with a token cap (default
  ~400 tokens, overlap 0).**
  Why: the 36-method study found content-aware chunking ~2x nDCG@5 over
  fixed-char, with paragraph grouping best overall (research 05). Rejected
  alternative: fixed-character splitting (worst in study). Strategy is a config
  parameter the eval can A/B.
- **Contextual chunk prefix: optional flag, default OFF until eval proves it.**
  Why: Anthropic shows a large retrieval win (-49% failure) but it costs LLM
  tokens at ingest; default-on only after our golden set confirms the delta on
  our corpus. Rejected alternative: always-on (unmeasured cost).
- **Reranker: bge-reranker-v2-m3 (Apache-2.0, multilingual cross-encoder),
  toggleable; default on/off decided by A6 numbers.**
  Why: decade of reranking evidence + a permissively-licensed multilingual
  model (research 02). Rejected alternative: LLM-based reranker (heavier;
  revisit for the cloud demo). Candidate cap default 50.
- **Web framework: FastAPI + Pydantic v2.** Why: owner's stack default; async,
  typed, OpenAPI for free. Rejected alternative: Flask (no native async/typing).
- **Retry: exponential backoff + jitter + attempt cap, single retry layer,
  retryable={408,429,5xx,timeout}, terminal={400,401,404,422}; 429-without-
  Retry-After treated as quota (research 07).**

## Diagram

```mermaid
flowchart TD
  subgraph Ingestion
    DOC[Source documents] --> NORM[Ingest Coordinator\nnormalize + chunk-id]
    NORM --> CH[Chunker\nparagraph-aware, token cap]
    CH -.->|optional flag| CX[Contextualizer\nLLM prefix]
    CH --> EMB[Embedding Service]
    CX --> EMB
    EMB --> IDX[(Vector Store Adapter\nQdrant provisional)]
  end
  subgraph Query path
    Q[User query] --> RET[Retrieval Engine\ndense + lexical]
    RET --> IDX
    RET --> FUSE[Fuse RRF]
    FUSE -.->|flag| RR[Reranker\nbge-reranker-v2-m3]
    RR --> PA[Prompt Assembler\nchunks = data, delimiters]
    PA --> GEN[Generator\nLLM via LLM Boundary]
    GEN --> VAL[Pydantic validate + Citation Resolver]
    VAL --> ANS[Answer + citations]
  end
  subgraph Cross-cutting
    LB[LLM Boundary\nretry/backoff/redaction]
    OBS[Observability\nfixed log schema, cost+latency]
    EV[Eval Harness\nmake eval]
  end
  GEN --> LB
  EMB --> LB
  RET -.-> OBS
  GEN -.-> OBS
  EV -.-> RET
  EV -.-> GEN
```

## Backend-switch table (only `.env` changes)

| Setting | Local dev (default, $0) | Cloud demo |
|---------|-------------------------|------------|
| `LLM_BASE_URL` | `http://127.0.0.1:8080/v1` | `https://api.openai.com/v1` (or Anthropic-compat) |
| `LLM_CHAT_MODEL` | `qwen4-35b-a3b` | `gpt-4o-mini` / `claude-...` |
| `LLM_EMBED_BASE_URL` | `http://127.0.0.1:8081/v1` (llama-server --embeddings) | provider embed endpoint |
| `LLM_EMBED_MODEL` | `bge-m3` (GGUF) | `text-embedding-3-small` |
| `RERANK_ENABLED` | `true` (local cross-encoder) | `true` (local or API) |
| `VECTOR_STORE` | `qdrant` (docker) | `qdrant` (same) |
| `COST_TRACKING` | on | on |

Everything above the LLM Boundary is backend-agnostic; switching backends never
touches application code (proven by F7 test).
