# Chapter 02 — Starting Point & Project Layout

**Goal:** know every folder and file: what it is, why it exists, and in which order we built them.

---

## 2.1 The starting point

We started with an **empty folder** and these tools:

```
  macOS on Apple M1
   ├── Python 3.11 (Homebrew)      system Python 3.9 was too old for modern typing
   ├── Node.js 22 + npm            for the Next.js frontend
   └── nothing else                no model, no dataset, no API keys
```

First command of the project:

```bash
python3.11 -m venv .venv                    # private Python environment for this project
.venv/bin/pip install -r requirements.txt   # torch, fastapi, uvicorn, pydantic, matplotlib, pytest, httpx
```

**Why a virtual environment (`.venv/`)?** Every project gets its own isolated set of packages, so versions don't
clash between projects. This is also why `uvicorn` was "command not found" until you ran
`source .venv/bin/activate`: it lives only inside `.venv/`.

## 2.2 The full tree

```
large-language-model-from-scratch/
│
├── README.md                 main documentation: concepts + quick start
├── requirements.txt          Python dependencies
├── Makefile                  short commands: make train, make api, make test …
├── .gitignore                which files are generated (not source)
│
├── config/
│   └── default.json          ALL hyper-parameters in one editable file
│
├── minillm/                  ◄── THE LIBRARY (the actual LLM)
│   ├── __init__.py           marks a Python package; version number
│   ├── config.py             dataclasses describing every setting
│   ├── device.py             choose MPS / CUDA / CPU
│   ├── chat_format.py        conversation → one token stream + loss mask
│   ├── tokenizer/
│   │   ├── __init__.py
│   │   └── bpe.py            byte-level BPE tokenizer (from scratch)
│   ├── data/
│   │   ├── __init__.py
│   │   ├── formats.py        read .txt / .jsonl / .json into "documents"
│   │   ├── synthetic.py      generate thousands of tool-calling examples
│   │   ├── prepare.py        documents → train.pt / val.pt
│   │   └── dataset.py        random (x, y) batches for training
│   ├── model/
│   │   ├── __init__.py
│   │   └── transformer.py    the Transformer: attention, MLP, LayerNorm, MiniGPT
│   ├── training/
│   │   ├── __init__.py
│   │   ├── trainer.py        the training loop
│   │   ├── pipeline.py       data → tokenizer → dataset → train, in one call
│   │   └── plot.py           draw loss.png
│   ├── inference/
│   │   ├── __init__.py
│   │   └── engine.py         load weights, sample tokens
│   └── tools/
│       ├── __init__.py
│       ├── knowledge.py      course list + blockchain facts (tool data)
│       ├── registry.py       the 3 tools, their schemas, argument validation
│       └── agent.py          the function-calling loop
│
├── scripts/                  ◄── COMMAND-LINE ENTRY POINTS (thin wrappers)
│   ├── generate_data.py      python -m scripts.generate_data
│   ├── train_tokenizer.py    python -m scripts.train_tokenizer
│   ├── prepare_data.py       python -m scripts.prepare_data
│   ├── train.py              python -m scripts.train
│   ├── chat.py               python -m scripts.chat
│   ├── complete.py           python -m scripts.complete "text"
│   └── plot_loss.py          python -m scripts.plot_loss
│
├── api/                      ◄── BACKEND (FastAPI)
│   ├── main.py               HTTP endpoints
│   ├── schemas.py            request validation (Pydantic)
│   └── state.py              loaded model + background training thread
│
├── frontend/                 ◄── WEB APP (Next.js)
│   ├── app/                  page.tsx, layout.tsx, globals.css
│   ├── components/           ChatPanel, AssistantMessage, TokenStream, …
│   ├── lib/                  api.ts (HTTP calls), types.ts (data shapes)
│   └── package.json …        frontend dependencies & config
│
├── data/
│   ├── raw/                  ◄── SOURCE DATA (hand-written, edit me)
│   ├── generated/            ◄── made by synthetic.py      (generated)
│   └── processed/            ◄── token IDs as tensors      (generated)
│
├── artifacts/tokenizer.json  ◄── trained tokenizer         (generated)
├── checkpoints/              ◄── trained model + metrics   (generated)
│
├── tests/                    one test file per module
├── docs/MODULES.md           per-module reference
└── chapters/                 this walkthrough
```

## 2.3 Source vs. generated

The most important distinction in the tree:

```
     YOU WRITE (source)                       THE PROGRAM WRITES (generated)
  ┌───────────────────────┐                 ┌───────────────────────────────┐
  │ minillm/  api/        │   python -m     │ data/generated/*.jsonl        │
  │ scripts/  frontend/   │ ─────────────►  │ data/processed/*.pt           │
  │ config/   data/raw/   │   scripts.train │ artifacts/tokenizer.json      │
  │ tests/                │                 │ checkpoints/*.pt *.json *.png │
  └───────────────────────┘                 └───────────────────────────────┘
    keep in git                               listed in .gitignore
                                              delete them any time and
                                              re-create with one command
```

## 2.4 Why the code is split this way

```
   ONE RESPONSIBILITY PER FOLDER              DEPENDENCIES ONLY POINT DOWN

   tokenizer/  text ⇄ numbers                 api ──────► tools/agent ──► inference
   data/       files → batches                  │                             │
   model/      numbers → predictions            └──► training ──► data ──┐    │
   training/   make predictions better                    │              ▼    ▼
   inference/  use predictions                            └────────►   model
   tools/      safe actions                                              │
   api/        HTTP                                                  tokenizer
   frontend/   pixels
```

Benefits for students:
* You can read `model/transformer.py` without knowing anything about FastAPI.
* You can swap the tokenizer and nothing above it changes.
* Every folder has its own test file in `tests/`.

### `minillm/` vs `scripts/` vs `api/`

```
   minillm/      = the "engine"   (functions & classes, no command-line parsing)
   scripts/      = the "keys"     (parse arguments, call minillm, print results)
   api/          = the "dashboard"(HTTP in, call minillm, JSON out)
```

`scripts/train.py` and `POST /train` both call the **same** `run_pipeline()` function. Only the entry point
differs.

## 2.5 The small top-level files

| file | why it is needed |
|---|---|
| `requirements.txt` | the exact list of Python packages; `pip install -r requirements.txt` recreates the environment on any machine |
| `Makefile` | shortcuts so students don't memorise long commands (`make train`, `make api`, `make web`, `make test`) |
| `.gitignore` | stops `.venv/`, `node_modules/`, checkpoints and generated data from being committed |
| `README.md` | concepts + quick start: the first thing anyone reads |
| `__init__.py` files | turn a folder into an importable Python package, and choose what it exports (e.g. `from minillm.model import MiniGPT`) |

**What's in `requirements.txt` and why:**

```
torch       the neural-network library: tensors, autograd (backprop), GPU/MPS
fastapi     web framework for the backend
uvicorn     the server that runs FastAPI
pydantic    validates request data (types, ranges)
matplotlib  draws checkpoints/loss.png
pytest      runs the tests
httpx       lets the tests call the API in-process
```

There is **no** `transformers`, `openai`, `anthropic` or `tokenizers` package. Everything model-related is
written by hand.

## 2.6 The order we built it (and why that order)

```
 step  built                              because it needs…
 ────  ─────────────────────────────────  ──────────────────────────────────────
  1    config.py, device.py               nothing: everything else reads config
  2    tokenizer/bpe.py                   nothing: text → IDs comes first
  3    chat_format.py                     tokenizer (special tokens)
  4    tools/knowledge.py, registry.py    nothing (pure Python functions)
  5    data/raw/* sample data             –
  6    data/synthetic.py                  tools (runs them to make real results)
  7    data/formats.py, prepare.py,       tokenizer + chat_format
       dataset.py
       ── test: run data pipeline ──
  8    model/transformer.py               config
  9    training/trainer.py, pipeline.py   model + data
       ── test: 60-step smoke training ──
 10    inference/engine.py                model + tokenizer
 11    tools/agent.py                     inference + registry
       ── start 2,000-step training in the background ──
 12    api/*                              agent + training
 13    frontend/*                         api
 14    tests/*, README, docs              everything
```

**Lesson:** build bottom-up and **run something after every step**. We ran the data pipeline before
writing the model, and a 60-step training before writing the API. Mistakes are cheapest when found early.

---

### Try it
```bash
ls minillm/*/                 # see the packages
make help                     # see the shortcuts
cat requirements.txt
```

### Check yourself
1. You delete `checkpoints/`. What breaks, and how do you fix it? *(Chat has no model; run `python -m scripts.train`.)*
2. Where would you add a new tool? *(`minillm/tools/registry.py`, plus training data in `synthetic.py`.)*
3. Why does `scripts/` contain almost no logic? *(It is only an entry point; the logic lives in `minillm/` so the API can reuse it.)*

**Next:** [Chapter 03 — Configuration & device](03-configuration-and-device.md)
