# MiniLLM — Chapters

A step-by-step, diagram-first walkthrough of **this** project: every folder, every file, why it exists and
how it works. Read the chapters in order. Each builds on the previous one.

```
                         HOW THE CHAPTERS FIT TOGETHER

   PART A  ORIENTATION         PART B  DATA                PART C  MODEL
   ┌──────────────────┐       ┌──────────────────┐       ┌──────────────────┐
   │ 01 Big picture   │       │ 04 Tokenizer     │       │ 09 Embeddings    │
   │ 02 Project layout│ ────► │ 05 Raw data      │ ────► │ 10 Attention     │
   │ 03 Config/device │       │ 06 Chat template │       │ 11 Blocks/params │
   └──────────────────┘       │ 07 Synthetic data│       └────────┬─────────┘
                              │ 08 Batches       │                │
                              └──────────────────┘                ▼
   PART F  WRAP-UP             PART E  APPLICATION         PART D  LEARNING
   ┌──────────────────┐       ┌──────────────────┐       ┌──────────────────┐
   │ 19 Runbook       │       │ 14 Tools         │       │ 12 Training loop │
   │ 20 Debug stories │ ◄──── │ 15 Agent loop    │ ◄──── │ 13 Inference     │
   │ 21 Experiments   │       │ 16 Backend API   │       └──────────────────┘
   └──────────────────┘       │ 17 Frontend      │
                              │ 18 Tests         │
                              └──────────────────┘
```

| # | chapter | main files |
|---|---|---|
| 01 | [The big picture](01-the-big-picture.md) | whole system |
| 02 | [Starting point & project layout](02-project-layout.md) | every folder, `requirements.txt`, `Makefile`, `.gitignore` |
| 03 | [Configuration & device](03-configuration-and-device.md) | `minillm/config.py`, `config/default.json`, `minillm/device.py` |
| 04 | [The tokenizer](04-tokenizer.md) | `minillm/tokenizer/bpe.py` |
| 05 | [Raw data & file formats](05-raw-data-and-formats.md) | `data/raw/*`, `minillm/data/formats.py` |
| 06 | [The chat template & loss mask](06-chat-template.md) | `minillm/chat_format.py` |
| 07 | [Synthetic data & the knowledge base](07-synthetic-data.md) | `minillm/data/synthetic.py`, `minillm/tools/knowledge.py` |
| 08 | [From documents to training batches](08-dataset-and-batches.md) | `minillm/data/prepare.py`, `minillm/data/dataset.py` |
| 09 | [Model I: embeddings & tensor shapes](09-model-embeddings.md) | `minillm/model/transformer.py` |
| 10 | [Model II: causal self-attention](10-model-attention.md) | `CausalSelfAttention` |
| 11 | [Model III: blocks, head, init, parameters](11-model-blocks-and-parameters.md) | `TransformerBlock`, `MiniGPT` |
| 12 | [The training loop](12-training-loop.md) | `minillm/training/*`, `scripts/train.py` |
| 13 | [Checkpoints & inference](13-inference.md) | `minillm/inference/engine.py` |
| 14 | [Tools & the registry](14-tools-registry.md) | `minillm/tools/registry.py` |
| 15 | [The agent loop (function calling)](15-agent-loop.md) | `minillm/tools/agent.py` |
| 16 | [The backend API](16-backend-api.md) | `api/*` |
| 17 | [The frontend](17-frontend.md) | `frontend/*` |
| 18 | [Tests](18-tests.md) | `tests/*` |
| 19 | [Runbook: running everything](19-runbook.md) | `scripts/*`, `Makefile` |
| 20 | [Debugging stories from this build](20-debugging-stories.md) | real bugs we hit |
| 21 | [Experiments & next steps](21-experiments.md) | — |

### How each chapter is organised

```
  ┌─ Goal ──────────────── one sentence: what you will understand
  ├─ Where we are ──────── the system map with this chapter highlighted
  ├─ Files ─────────────── which files, and why each one exists
  ├─ How it works ──────── diagrams first, then the key code
  ├─ Try it ────────────── commands you can run right now
  └─ Check yourself ────── short questions; answers are in the chapter
```

All numbers in these chapters (token IDs, losses, timings, parameter counts) come from the real run of this
project on an Apple M1. Your numbers will be very close if you use the same seed.
