# ADR-001 — Vector store: Qdrant (local + server modes)

- Status: **Accepted** (provisional store choice confirmed by spike; pgvector
  remains the documented fallback).
- Date: 2026-12-20
- Deciders: assistant (spike + evidence), owner review pending at milestone gate.
- Related: A4 Part B (store seam), A2 F1/F3, research `03-vector-store.md`.

## Context

The engine needs a store that supports hybrid retrieval (dense + lexical in one
query), filtered vector search, single-node Docker/local ops, a Python client,
and a path to a managed backend. Candidates from research: Qdrant, pgvector,
Weaviate, Milvus, Chroma.

## Decision

**Qdrant**, via the `QdrantStore` adapter (`src/rag_engine/store/qdrant_store.py`)
behind the `VectorStore` protocol. Two deployment modes, one adapter:

- **local mode** — `QdrantClient(path=...)`: embedded, persistent, no server,
  no Docker. Used for tests and single-node dev.
- **server mode** — `QdrantClient(url=...)`: Qdrant server (Docker / cloud) for
  deployment.

Point ids are deterministic UUIDs derived from `chunk_id` (first 32 hex digits);
the full `chunk_id` is kept in the payload so `exists`/`get` stay exact.

## Evidence (this spike, 2026-12-20)

- Qdrant local mode exercised by the shared contract test
  (`tests/test_store_contract.py`, parametrized fake + qdrant): upsert,
  idempotent re-upsert, `exists` partial overlap, `count`, `get` round-trip,
  dense nearest-neighbour ordering. All green.
- Qdrant natively provides dense + BM25/learned-sparse hybrid with server-side
  RRF/DBSF fusion (research `01`, `03`) — the hybrid requirement (A2 F3) maps
  onto prefetch queries without app-side joins.
- pgvector: **not live-tested** in this environment — no Postgres installed and
  Docker socket is not permissioned for this user (sudo requires a password).
  Its capabilities are documented from the official README (research `03`):
  vectors live with Postgres data, ACID, JOINs, but lexical fusion is manual.

## Why

- Native hybrid + filtered search in one query removes the largest operational
  liability (app-side fusion) for the least effort.
- Local mode gives a zero-infrastructure dev/test path; server mode gives a
  clean deploy path. The adapter isolates both behind one protocol (A4 seam).
- Apache-2.0, active project, strong Python client.

## Rejected alternatives

- **pgvector** — attractive "vectors live with your data + ACID + SQL" story,
  but hybrid lexical fusion is manual (Postgres FTS + app join), which is the
  exact liability A2 F3 warns about. Kept as the documented fallback if a
  Postgres-only deployment is ever required. **Revisit trigger:** an
  environment with Postgres where the enterprise-DB story outweighs fusion
  convenience.
- **Weaviate / Milvus / Chroma** — Weaviate (batteries-included, GraphQL
  overhead), Milvus (heavy ops, GPU-oriented), Chroma (no sparse vectors /
  quantization; migrate-away risk per research `03`). None beat Qdrant on the
  stated requirements.

## Consequences

- + Hybrid retrieval and filtering are server-side; less app code.
- + Zero-infra dev/test via local mode.
- − One more service to run in server mode (acceptable; Docker in M7).
- − pgvector path is documented but unimplemented; the adapter protocol is the
  seam that would carry it.
