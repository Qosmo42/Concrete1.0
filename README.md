# Hybrid RAG Engine

> Production-grade retrieval-augmented generation: paragraph-aware ingestion,
> **dense + lexical hybrid retrieval with RRF fusion**, optional cross-encoder
> reranking, **cited** generation, and an eval harness that reports its own
> numbers. Python 3.12+, FastAPI, any OpenAI-compatible LLM (local or cloud).

<!-- CI badge: finalized on repo push (M7). -->
[![CI](https://github.com/grishmaaa/hybrid-rag-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/grishmaaa/hybrid-rag-engine/actions/workflows/ci.yml)

**Status:** M0 (engineering baseline). Design artifacts A1–A7 and the research
evidence base are in [`docs/`](docs/). Eval numbers are added in M6 and are the
only claims this README makes.

## Why this exists

Naive "find similar text" RAG misses exact identifiers (error codes, part
numbers), rare terms, and paraphrased questions, and it rarely shows its work.
This engine retrieves with **both** a dense semantic leg and a lexical leg,
fuses them with Reciprocal Rank Fusion, optionally reranks, and returns an
answer whose every claim cites a retrievable chunk. The design and every
architectural choice are backed by cited research — see
[`docs/research/`](docs/research/) and the ADRs in
[`docs/design/adr/`](docs/design/adr/).

## Architecture

```mermaid
flowchart TD
  subgraph Ingestion
    DOC[Source documents] --> NORM[Ingest Coordinator]
    NORM --> CH[Chunker: paragraph-aware, token cap]
    CH -.->|optional| CX[Contextualizer]
    CH --> EMB[Embedding Service]
    CX --> EMB
    EMB --> IDX[(Vector Store)]
  end
  subgraph Query
    Q[Query] --> RET[Retrieval: dense + lexical]
    RET --> IDX
    RET --> FUSE[Fuse: RRF]
    FUSE -.->|flag| RR[Reranker]
    RR --> PA[Prompt Assembler]
    PA --> GEN[Generator]
    GEN --> VAL[Validate + Citations]
    VAL --> ANS[Answer + citations]
  end
```

Full component diagram, frozen seams, and the backend-switch table are in
[`docs/design/A4-architecture.md`](docs/design/A4-architecture.md).

## Quickstart

```bash
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env          # point at your LLM + embedder endpoints
make check                    # ruff + mypy (strict) + pytest
make eval                     # deterministic retrieval suite (M6)
```

Run the API locally (M5):

```bash
uvicorn rag_engine.api.app:app --reload
```

## Backend switch (only `.env` changes)

| Setting | Local dev (default, $0) | Cloud demo |
|---------|-------------------------|------------|
| `LLM_BASE_URL` | `http://127.0.0.1:8080/v1` | `https://api.openai.com/v1` |
| `LLM_CHAT_MODEL` | `qwen4-35b-a3b` | `gpt-4o-mini` |
| `LLM_EMBED_MODEL` | `bge-m3` (GGUF) | `text-embedding-3-small` |
| `VECTOR_STORE` | `qdrant` | `qdrant` |

## Evaluation

`make eval` writes `evals/results/latest.json` with recall@5, MRR, nDCG@5, the
hybrid-vs-dense delta, cost per query, and p95 latency — each with its
denominator. README claims cite only these committed numbers (A6 gate).

## Design process

Design-before-code. Seven artifacts (A1 problem → A7 plan) live in
[`docs/design/`](docs/design/); the literature review and evidence base live in
[`docs/research/`](docs/research/). Decisions and their sources are logged in
[`docs/design/DESIGN.md`](docs/design/DESIGN.md).

## License

MIT (see LICENSE).
