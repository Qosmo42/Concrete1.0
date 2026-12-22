# R3 — Vector Store: Evidence Notes

Date: 2026-12-20. Local browser research. Requirements-driven comparison;
no candidate pre-selected.

## Requirements the store must meet (draft, feeds A2)

1. Native hybrid retrieval in ONE query: dense vector + sparse/BM25, fused
   server-side (RRF/DBSF). Manual joins across two engines are a liability.
2. Payload filtering combined with vector search (filter by tenant/doc-type/
   date) without a separate pre/post filter step we must orchestrate.
3. Single-node, Docker-first ops (portfolio must run on one laptop).
4. Python client, Apache/BSD-class license, active project.
5. Path to a managed/cloud backend for the "cloud demo" story.

## Source 1 — EVAL #002, Ultra Dune (Mar 2026), independent 6-DB comparison

URL: https://buttondown.com/ultradune/archive/eval-002-vector-databases-in-2026-qdrant-vs

Comparison table (verbatim claims, treat vendor-neutral but single-source):

|                | Qdrant     | Pinecone   | Weaviate   | Chroma     | pgvector    | Milvus     |
|----------------|------------|------------|------------|------------|-------------|------------|
| Type           | purpose    | SaaS       | purpose    | embedded   | PG ext      | purpose    |
| License        | Apache 2.0 | proprietary| BSD-3      | Apache 2.0 | PostgreSQL  | Apache 2.0 |
| Self-host      | yes        | no         | yes        | yes        | yes (w/ PG) | yes        |
| Sparse vectors | yes        | yes        | yes (BM25) | no         | no (hacky)  | yes        |
| Hybrid search  | yes        | yes        | yes        | no         | manual joins| yes        |
| Quantization   | scalar+prod| built-in   | PQ+BQ      | no         | halfvec     | SQ+PQ      |
| p99 @1M vecs   | ~5ms       | ~10ms      | ~12ms      | ~25ms      | ~8ms HNSW   | ~4ms       |

Author's honest notes:
- Qdrant: "best all-around for control without sacrifice"; filtering
  "genuinely best-in-class" (filter during search, no perf penalty); collection
  aliases enable blue-green embedding-model swaps. Weakness: smaller ecosystem,
  more ops than Pinecone.
- Chroma: "SQLite of vector DBs" — unbeatable DX under ~1M vectors, but lacks
  sparse vectors + quantization; "if you start with Chroma and succeed you
  migrate." Recommends Chroma for local dev even when deploying elsewhere.
- pgvector: store vectors with your data, ACID, JOINs; hybrid = manual joins;
  sparse "hacky".
- Weaviate: built-in BM25+vector hybrid, batteries-included; GraphQL polarizing.
- Milvus: GPU + DiskANN; heavyweight ops.

## Source 2 — pgvector README (official, v1.0.0)

URL: https://github.com/pgvector/pgvector

- Postgres extension: exact + ANN (HNSW, IVFFlat), L2/IP/cosine/L1/Hamming/
  Jaccard, single/half/binary/sparse vectors, ACID, point-in-time recovery,
  JOINs, bulk COPY, upserts (ON CONFLICT).
- Confirms: no built-in BM25/lexical engine — lexical search would be Postgres
  FTS (tsvector) or an extension, fused by us in SQL/application code.

## Source 3 — Qdrant hybrid docs (carried from R1)

- Dense + BM25 + learned sparse + late-interaction rerank, all server-side via
  prefetch/fusion; score_threshold; graceful single-retriever degradation.

## Analysis against requirements

| Req | Qdrant | pgvector | Chroma | Weaviate | Milvus |
|-----|--------|----------|--------|----------|--------|
| 1 native hybrid one-query | yes | manual (FTS+vec) | no | yes | yes |
| 2 filtered vector search | yes (best-in-class) | yes (SQL WHERE) | limited | yes | yes |
| 3 single-node Docker | yes | yes (PG image) | yes (embedded) | yes | heavy |
| 4 Python + Apache/BSD | yes | yes (PG license) | yes | yes | yes |
| 5 managed/cloud path | yes (Qdrant Cloud) | many PG hosts | new hosted | WCS | Zilliz |

## Leaning (to be confirmed by an ADR + a spike, not by popularity)

- Qdrant is the strongest fit for req 1-5 as a purpose-built hybrid store.
- pgvector is the strongest fit IF we value "vectors live with your data +
  ACID + SQL joins" and accept building lexical fusion ourselves. This is the
  serious alternative, not a strawman — it matches the "enterprise DB" story.
- Chroma is a dev/test convenience, not the production store (per source).

## Open questions carried forward

- Q1: Run a 1-day spike: same tiny corpus into Qdrant vs pgvector(+PG FTS),
  measure hybrid recall and ops friction, then write ADR-R3.
- Q2: Does the job's Azure AI Search preference change the store choice, or do
  we prove the pattern on Qdrant/pgvector and map to Azure AI Search in the ADR?
- Q3: Learned-sparse (bge-m3 sparse / SPLADE) vs BM25 — decide together with
  R4 (embedding model), since one model may give both dense+sparse.

## Source log

| Date       | URL | Claim used |
|------------|-----|------------|
| 2026-12-20 | buttondown.com/ultradune/archive/eval-002-vector-databases-in-2026-qdrant-vs | 6-DB feature/perf table; Qdrant filtering; Chroma migrate-away; pgvector manual joins |
| 2026-12-20 | github.com/pgvector/pgvector | v1.0.0 capabilities; no built-in BM25; sparsevec present |
| 2026-12-20 | qdrant.tech/documentation/search/text-search/hybrid-search/ | server-side hybrid + fusion + threshold |
