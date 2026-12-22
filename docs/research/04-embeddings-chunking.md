# R4 + R5 — Embeddings and Chunking: Evidence Notes

Date: 2026-12-20. Local browser research.

## R4 — Embedding model

### Source 1 — BGE-M3 paper (arXiv 2402.03216, v5 Dec 2025)

URL: https://arxiv.org/abs/2402.03216

- One model, three retrieval functionalities: dense retrieval, multi-vector
  (ColBERT-style) retrieval, AND sparse retrieval — trained via self-knowledge
  distillation across functional teachers.
- 100+ working languages; inputs from short sentences to 8,192-token documents.
- Reported SOTA on multilingual, cross-lingual and long-document retrieval
  benchmarks.
- MTEB leaderboard metadata (from search result, verify on leaderboard page):
  568M params, 1024-dim, open weights.

Take:
- bge-m3 can serve BOTH the dense and the learned-sparse leg of our hybrid
  retrieval from one model — fewer moving parts, one serving process.
- 568M params is heavy for CPU-only local dev; quantized GGUF or a smaller
  fallback (e.g. all-minilm) may be needed for the local default backend.
  MUST verify: does llama.cpp serve bge-m3 embeddings (--embeddings), and is a
  GGUF quantization available? (Implementation spike item.)
- Relevance to the job: multilingual matters for an India-based enterprise
  role; 8k context reduces aggressive chunking pressure.

### Source 2 — Cloud-side alternatives (from R1 Anthropic post)

- Their best embeddings in testing: Voyage and Gemini; OpenAI text-embedding-3-
  small is the cheap standard cloud option. These are the "cloud demo" backend
  candidates behind the same provider-agnostic interface.

## R5 — Chunking

### Source 1 — Shaukat et al., "A Systematic Investigation of Document Chunking
Strategies and Embedding Sensitivity" (arXiv 2603.06976, Mar 2026)

URL: https://arxiv.org/abs/2603.06976

- First large-scale cross-domain chunking study: 36 segmentation methods
  (fixed-size, semantic, structure-aware, hierarchical, adaptive, LLM-assisted)
  x 6 domains x 5 embedding models. Graded relevance from an LLM evaluator;
  primary metric nDCG@5, plus Hit@5 and MRR.
- Results:
  - Content-aware chunking significantly beats naive fixed-length splitting.
  - Best overall: Paragraph Group Chunking (mean nDCG@5 ~0.459, Precision@1
    ~24%, Hit@5 ~59%).
  - Worst: fixed-size character chunking (nDCG@5 < 0.244, Precision@1 ~2-3%).
  - Domain-specific: dynamic token sizing wins in biology/physics/health;
    paragraph grouping wins in legal/math.
  - Bigger embedding models raise absolute scores but remain sensitive to bad
    segmentation -> chunking and embeddings are complementary, not
    interchangeable.
  - Efficiency: more/smaller chunks grow index size and latency; dynamic
    chunking identified as the best effectiveness/efficiency balance.

### Source 2 — Anthropic contextual retrieval (carried from R1)

- Chunk boundaries matter (size, overlap affect retrieval).
- Contextualizing chunks (LLM-written 50-100 token prefix per chunk) cut
  retrieval failure 49% — bigger than most chunking-strategy differences.
- top-20 chunks into the prompt beat top-10/top-5 for generation.

## Combined implications (inputs to A4/A6, not yet decisions)

1. Default ingestion: paragraph/structure-aware grouping with token caps
   (evidence: 2603.06976), NOT fixed-character splitting.
2. Contextual chunk prefix: implement as an OPTIONAL ingestion stage behind a
   flag; measure its retrieval delta on our golden set before defaulting it on
   (evidence direction: strongly positive; cost: one-time LLM tokens).
3. Chunking strategy must be a config parameter our eval harness can A/B —
   the study shows the winner is domain-dependent.
4. Retrieval context budget: plan for ~20 chunks post-rerank (Anthropic),
   i.e. rerank top-N -> top-K where K~10-20; our latency budget decides N.

## Open questions carried forward

- Q1 (spike): bge-m3 GGUF + llama.cpp --embeddings on her hardware: latency,
  RAM, dense+sparse output quality. Fallback plan if too slow: smaller dense
  model + Qdrant BM25 for the lexical leg.
- Q2: our corpus will be small (docs + repo text). Which chunking winner
  transfers? Settle with the golden set, cite 2603.06976's domain caveat.

## Source log

| Date       | URL | Claim used |
|------------|-----|------------|
| 2026-12-20 | arxiv.org/abs/2402.03216 | bge-m3 dense+multi-vector+sparse, 100+ langs, 8192 tokens, SOTA multilingual retrieval |
| 2026-12-20 | arxiv.org/abs/2603.06976 | 36-method study: paragraph-group best (nDCG@5 0.459), fixed-char worst (<0.244); domain-dependent winners; chunking x embedding sensitivity |
| 2026-12-20 | anthropic.com/engineering/contextual-retrieval | contextualization -49% failure; top-20 context beats top-5/10 |
