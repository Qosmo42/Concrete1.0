# DESIGN.md — Hybrid RAG Engine

Decision log for this project. Process rules come from the owner's working
profile: design before code, evidence before design, and every assumption is
provisional with an owner and a validation condition.

## How decisions get made here

1. Research (`docs/research/`) answers the question with cited evidence.
2. Competing approaches get compared against written requirements (A2), not vibes.
3. The chosen approach is recorded as an ADR in `docs/design/adr/`
   (one paragraph: choice / why / rejected alternative / source links).
4. Where sources disagree, the disagreement is logged below and resolved by:
   official docs > replicated local experiment > vendor engineering post > blog.

## Standing assumption challenges

The owner's protocol is a two-agent review (owner takes assumptions to a second
adviser separately). For this build cycle the assistant performs the challenge
pass itself and logs it here; the owner reviews at milestone boundaries.

| # | Assumption | Challenge | Status |
|---|-----------|-----------|--------|
| 1 | One vector store is enough for the portfolio scale | At 100k+ chunks, single-node stores can bottleneck; but scale is not the goal — operability and evidence are | Accepted for scope; revisit if corpus > 500k chunks |
| 2 | Local llama.cpp default is representative | Local small model quality differs from cloud; mitigation = provider-agnostic client + eval numbers per backend | Accepted; eval must report per-backend numbers |
| 3 | Hybrid always beats dense-only | Literature says it depends on query mix; we must measure on our golden set, not assume | Open — R1/R6 must settle it with numbers |
| 4 | Reranking is worth its latency | Gains are query-mix dependent; must be measured, ADR required | Open — R2 must settle it with numbers |

## Decision log

| Date       | Decision | Artifact | Status |
|------------|----------|----------|--------|
| 2026-12-20 | Pipeline (not agent loop); agent design recorded as stage contracts | A5 | settled |
| 2026-12-20 | RRF fusion default; linear score combo rejected | A4 Part C | settled (research 01) |
| 2026-12-20 | Paragraph-aware chunking default; fixed-char rejected | A4 Part C | settled (research 05) |
| 2026-12-20 | Provider-agnostic ChatClient/Embedder boundary; frozen log + eval schemas | A4 Part B | settled |
| 2026-12-20 | Vector store = Qdrant (local + server modes); pgvector documented fallback | ADR-001 | ACCEPTED (spike: contract test green; pgvector not live-testable here — no Postgres, Docker unpermissioned) |
| 2026-12-20 | Embedding = bge-m3 Q8_0 GGUF via llama-server (CPU); small-dense+BM25 fallback | ADR-002 | ACCEPTED (spike: dim 1024, cos 0.86/0.30, ~54ms/chunk CPU; needs -b/-ub 2048) |
| 2026-12-20 | Reranker = bge-reranker-v2-m3, default on/off by eval | A4 / A6 | OPEN -> M6 `rerank_delta` |
| 2026-12-20 | Contextual prefixes optional, default OFF until measured | A4 | OPEN -> M6 A/B |

## Disagreement log

(empty — the two-agent challenge pass is performed by the assistant this cycle
per the standing-assumptions table above; disagreements with the owner are
recorded here when they arise.)

## Conversation log

| Stage | Questions covered | Agents used | Decision reached | Disagreement & resolution | Provisional assumptions (owner) | Artifact |
|-------|-------------------|-------------|------------------|---------------------------|----------------------------------|----------|
| Research R1-R7 | hybrid/fusion, rerank, store, embeddings, chunking, eval, prod | assistant (local browser) | evidence base for ADRs | none | store, embed backend (Grishma) | docs/research/* |
| Design A1-A7 | scope, requirements, threats, architecture, eval, plan | assistant | plan committed | none | store, embed, rerank default, contextual prefixes (Grishma) | A1-A7 |
