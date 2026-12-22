# R2 — Reranking: Evidence Notes

Date: 2026-12-20. Local browser research.

## Source 1 — Nogueira & Cho, "Passage Re-ranking with BERT" (arXiv 1901.04085)

URL: https://arxiv.org/abs/1901.04085

- Foundational result: cross-encoder re-ranking of retrieved passages was SOTA
  on TREC-CAR and MS MARCO passage retrieval, outperforming previous SOTA by
  27% relative MRR@10 (2019).
- Mechanism: cross-encoder sees query AND passage jointly (full attention),
  unlike bi-encoders which embed them separately. Higher accuracy, higher cost
  per pair, must run per-candidate at query time.

Take:
- Reranking has a decade of evidence behind it; the accuracy/cost trade-off is
  the real question, not the concept.

## Source 2 — BAAI bge-reranker-v2-m3 model card (Hugging Face, official)

URL: https://huggingface.co/BAAI/bge-reranker-v2-m3

- License Apache-2.0; multilingual (xlm-roberta backbone, based on bge-m3).
- Cross-encoder: query+passage in -> relevance score out; sigmoid-normalizable
  to [0,1] (FlagEmbedding `normalize=True`).
- Family options (model card's own guidance):
  - bge-reranker-base / -large: zh+en, lightweight, fast inference.
  - bge-reranker-v2-m3: multilingual, lightweight.
  - bge-reranker-v2-gemma: LLM-based (gemma-2b), better quality, heavier.
  - bge-reranker-v2-minicpm-layerwise: layer-selectable output -> faster
    inference at lower layers, better at higher layers.
- fp16 inference recommended for speed with slight quality degradation.

Take:
- If we rerank locally, bge-reranker-v2-m3 is the Apache-2.0 multilingual
  default candidate; LLM-based rerankers are a quality upgrade with latency cost.
- Reranker must sit behind the same provider-agnostic boundary as the LLM
  (local now, API later) — A4 seam decision.

## Source 3 — Anthropic contextual retrieval (carried from R1)

- Their reranking step: retrieve top-150 -> rerank (Cohere API) -> keep top-20.
- Failure rate 2.9% -> 1.9% (-67% cumulative vs 5.7% baseline) across domains.
- Latency: reranker scores chunks in parallel; adds a small runtime step.
  Explicit trade-off: more candidates reranked = better accuracy, more
  latency/cost. Their advice: tune on your own eval.

## What we still must measure ourselves (no source substitutes)

- Latency of bge-reranker-v2-m3 on her hardware (CPU? GGUF via llama.cpp or
  sentence-transformers/FlagEmbedding via HF) for N=50/100/150 candidates.
- Accuracy delta of reranking on OUR golden set (recall@k / MRR before vs
  after) — this decides whether reranking is on by default or a toggle.
- Whether a cloud reranker (Cohere) is worth it for the "cloud demo" backend.

## Source log

| Date       | URL | Claim used |
|------------|-----|------------|
| 2026-12-20 | arxiv.org/abs/1901.04085 | cross-encoder reranking +27% rel. MRR@10 vs prior SOTA (2019) |
| 2026-12-20 | huggingface.co/BAAI/bge-reranker-v2-m3 | Apache-2.0 multilingual cross-encoder; model family trade-offs; sigmoid normalization |
| 2026-12-20 | anthropic.com/engineering/contextual-retrieval | top-150->rerank->top-20 pattern; parallel scoring latency note |
