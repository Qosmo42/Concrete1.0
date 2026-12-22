# R1 — Hybrid Retrieval: Evidence Notes

Date: 2026-12-20. Method: local browser research. Every claim below carries its
source URL. "Take" lines are candidate inputs to ADRs, not decisions yet.

## Source 1 — Anthropic, "Introducing Contextual Retrieval" (Sep 2024)

URL: https://www.anthropic.com/engineering/contextual-retrieval

Measured results (top-20 retrieval failure rate, averaged across codebases,
fiction, ArXiv, science papers; metric = 1 - recall@20):

| Configuration                          | Failure rate | Change |
|----------------------------------------|--------------|--------|
| Standard embeddings                    | 5.7%         | base   |
| + Contextual Embeddings                | 3.7%         | -35%   |
| + Contextual Embeddings + Contextual BM25 | 2.9%      | -49%   |
| + reranking (Cohere, top-150 -> top-20)   | 1.9%      | -67%   |

Other findings:
- BM25 succeeds where dense fails on exact identifiers/technical terms
  (their example: query "Error code TS-999").
- Contextual Retrieval = LLM prepends 50-100 tokens of chunk-specific context
  to each chunk BEFORE embedding and before BM25 indexing.
- Cost with prompt caching: $1.02 per million document tokens (one-time,
  assumes 800-token chunks, 8k-token docs).
- top-20 chunks beat top-10 and top-5 for generation context.
- Reranking pattern: retrieve top-150 -> rerank -> keep top-20. Reranker scores
  chunks in parallel; adds small latency. Trade-off: more reranked chunks =
  better accuracy, more latency/cost.
- If the whole KB fits in ~200k tokens, skip RAG entirely.
- Their caveat: gains are dataset-dependent; "always run evals".

Take:
- Hybrid (dense+BM25) has measured support, but the biggest single win here
  came from CONTEXTUALIZING chunks, not from fusion alone. Our pipeline should
  treat contextual chunk prep as a first-class, measurable ingestion stage.
- The 49%/67% numbers are from their corpus with their models; we must
  reproduce direction (not exact numbers) on our own golden set before claiming
  anything in the README.

## Source 2 — Qdrant docs, "Hybrid Search" (official, current)

URL: https://qdrant.tech/documentation/search/text-search/hybrid-search/

- Hybrid = dense vector query + BM25 full-text index on a payload field,
  executed as one request via `prefetch`, combined by a fusion method.
- Fusion options: RRF (default), DBSF. Also supports: multiple lexical queries
  across fields, learned sparse vectors (SPLADE++, miniCOIL) instead of BM25,
  and prefetch-then-rerank with late-interaction embeddings.
- `score_threshold` on the semantic sub-query filters weak matches; if only one
  retriever matches, its results still return (graceful degradation built in).

Take:
- Qdrant natively covers dense + BM25 + learned sparse + rerank-in-query.
  Candidate for R3 but not yet decided.

## Source 3 — Qdrant docs, "Hybrid Queries" (fusion mechanics, official)

URL: https://qdrant.tech/documentation/search/hybrid-queries/

- RRF: score(d) = sum over retrievers of 1/(k + rank(d)); Qdrant default k=2
  (zero-based ranks), weights default 1.0 per retriever (weighted RRF since
  v1.17). k configurable since v1.16.
- DBSF (since v1.11): keeps raw scores, normalizes each retriever's score
  distribution (mean, sample std, 3-sigma endpoints), then sums. Stateless,
  per-query normalization; outliers in a small top-k can skew it.
- Docs' own guidance (verbatim intent):
  - Have an eval set -> tune weighted RRF weights on a train/val split.
  - Trust raw scores, no eval set -> DBSF.
  - Neither -> plain RRF as safe default.
  - "Alpha-weighted linear combination" of raw dense+BM25 scores is
    UNRELIABLE without normalization (different scales, per-query shifts).
  - Retune weights when retrievers change or corpus drifts.
- Multi-stage pattern: cheap representation first (large candidate list),
  then rescore with the expensive one.

Take:
- Default fusion for our build: RRF (safe default per vendor docs), with
  weights tunable ONLY via our eval harness (train/val split rule adopted).
- Fusion choice becomes an ADR with a measurement plan, not a popularity pick.
- Naive score-weighted fusion is explicitly warned against — good material for
  the ADR's "rejected alternative".

## Open questions carried forward

- Q1: Does hybrid beat dense-only ON OUR corpus/query mix? (R6 golden set must
  answer with recall@k numbers; assumption #3 in DESIGN.md stays open.)
- Q2: Learned sparse (SPLADE/bge-m3 sparse) vs plain BM25 for our stack?
  (feeds R4 embedding-model decision.)
- Q3: Is the contextual-chunks stage worth its ingestion cost at portfolio
  scale? (measure ingestion time + token cost; make it a toggle, evaluate both.)

## Source log

| Date       | URL | Claim used |
|------------|-----|------------|
| 2026-12-20 | anthropic.com/engineering/contextual-retrieval | 35/49/67% failure-rate reductions; top-20 > top-10/5; $1.02/Mtok contextualization; rerank top-150->20 |
| 2026-12-20 | qdrant.tech/documentation/search/text-search/hybrid-search/ | prefetch fusion; SPLADE++/miniCOIL; score_threshold degradation behavior |
| 2026-12-20 | qdrant.tech/documentation/search/hybrid-queries/ | RRF formula/k=2; DBSF mechanics; linear-combo warning; weighted-RRF tuning rule |
