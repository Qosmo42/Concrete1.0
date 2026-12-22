# ADR-002 — Embedding backend: bge-m3 GGUF via llama-server

- Status: **Accepted** (local default; cloud embedder is the demo alternative
  behind the same `Embedder` protocol).
- Date: 2026-12-20
- Deciders: assistant (spike + evidence), owner review pending at milestone gate.
- Related: A4 Part B (LLM boundary), A2 F7, research `04-embeddings-chunking.md`.

## Context

The dev default must run free/local. The embedder must serve the dense leg of
hybrid retrieval and ideally the lexical/learned-sparse leg from one model. The
owner's hardware: RTX 5060 Ti (16 GB, mostly consumed by the running chat
model), 8+ CPU threads.

## Decision

**bge-m3** (BAAI), quantized **Q8_0 GGUF**, served by `llama-server` with
`--embeddings` on a separate port, behind the `Embedder` protocol
(`src/rag_engine/llm/`). CPU execution is the default (the GPU is occupied by
the chat model); the model is small enough that CPU is viable.

Serving command (documented in `scripts/serve-embedder.sh`, M2):

```
llama-server -m ~/models/bge-m3/bge-m3-Q8_0.gguf --embeddings \
  --host 127.0.0.1 --port 8081 -c 8192 -b 2048 -ub 2048 -t 8
```

## Evidence (this spike, 2026-12-20)

- Model: `gpustack/bge-m3-GGUF` `bge-m3-Q8_0.gguf` (634 MB), dim **1024**.
- Semantic sanity: similar pair cosine **0.86**, dissimilar pair **0.30**,
  vectors L2-normalized (norm 1.0). The UGM/BOS pitfall flagged in research
  (`06`, node-llama-cpp #683) did **not** materially degrade embeddings — the
  server logs a "vocab missing newline token" warning but similarity
  separation is clean.
- Latency (CPU, 8 threads, ~420-word / ~782-token chunk):
  - single chunk: median **53.6 ms** (min 53.3, max 66.1)
  - batch of 20: **873.8 ms** total → **43.7 ms/chunk**
- **Operational constraint found:** the default `n_batch`/`n_ubatch` (512)
  rejects inputs > 512 tokens with HTTP 500 ("input (782 tokens) is too
  large"). Fix: start the server with `-b 2048 -ub 2048` so the physical batch
  exceeds the longest chunk. This is recorded so the quickstart does not
  rediscover it.

## Why

- One model supplies dense **and** (via bge-m3's sparse head, M3) the learned
  lexical leg — fewer moving parts than dense-model + separate BM25.
- Multilingual (100+ languages) and 8k-token inputs reduce chunking pressure
  (research `04`).
- Q8_0 keeps quality close to FP16 for embeddings, where quantization hurts
  more than for chat.
- CPU-viable: the owner's GPU is busy with the chat model, and ~50 ms/chunk is
  well within the ingest and query budgets (A2 NFR).

## Rejected alternatives

- **Smaller dense-only model (e.g. all-minilm) + store BM25** — lighter and
  avoids the UGM concern, but English-centric, dense-only (the lexical leg then
  depends entirely on the store's BM25), and 384-dim. Kept as the **fallback**
  if bge-m3 proves flaky on other hardware. **Revisit trigger:** bge-m3 serving
  failures or CPU latency > ~200 ms/chunk on target hardware.
- **Cloud embedder (OpenAI text-embedding-3-small / Voyage)** — the cloud-demo
  backend behind the same protocol; not the local default (cost, network).
- **GPU-offloaded bge-m3** — would be faster but the GPU is occupied by the
  chat model in the default setup; revisit when a second GPU or a lighter chat
  model frees VRAM.

## Consequences

- + Free, local, multilingual, dense+sparse-capable embedder.
- + Measured latency fits the budget.
- − Requires a second `llama-server` process (documented; `scripts/`).
- − Q8_0 GGUF is a 634 MB download (documented in the quickstart).
- − Serving needs `-b/-ub` >= longest chunk (documented above).
