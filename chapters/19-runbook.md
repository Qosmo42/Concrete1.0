# Chapter 19 — Runbook: Running Everything

**Goal:** every command in the project, in the order you'd use it, with what it produces.

## 19.1 The scripts

```
scripts/
├── generate_data.py     data/raw  ──► data/generated/{tool_calls,qa_augmented}.jsonl
├── train_tokenizer.py   all data  ──► artifacts/tokenizer.json   (prints an example encoding)
├── prepare_data.py      tokenizer ──► data/processed/{train,val}.pt + meta.json
├── train.py             ALL OF THE ABOVE + training ──► checkpoints/
├── chat.py              checkpoints/ ──► interactive terminal chat with tools
├── complete.py          checkpoints/ ──► raw text continuation
└── plot_loss.py         checkpoints/metrics.json ──► checkpoints/loss.png
```

Always run them as **modules from the project root**: `python -m scripts.train`, not `python scripts/train.py`.
The `-m` form puts the project root on the import path so `import minillm` works.

## 19.2 First-time setup

```bash
cd ~/Downloads/large-language-model-from-scratch
python3.11 -m venv .venv
source .venv/bin/activate          # ← every new terminal needs this line
pip install -r requirements.txt
cd frontend && npm install && cd ..
```

```
  "(.venv)" at the start of your prompt  =  environment active  =  python, uvicorn, pytest available
```

## 19.3 Daily use: two terminals

```
  ┌──────────── terminal 1: backend ──────────────┐   ┌──────────── terminal 2: frontend ───────────┐
  │ cd ~/Downloads/large-language-model-from-scratch│   │ cd ~/Downloads/…/frontend                    │
  │ source .venv/bin/activate                      │   │ npm run dev                                  │
  │ uvicorn api.main:app --port 8000               │   │                                              │
  │                                                │   │ ✓ Ready  → http://localhost:3000             │
  │ [api] model loaded from …/best.pt              │   │                                              │
  └────────────────────────────────────────────────┘   └──────────────────────────────────────────────┘
                              open http://localhost:3000 in the browser
```

Stop a server with **Ctrl + C** in its terminal.

## 19.4 Step by step (to see each stage)

```bash
python -m scripts.generate_data       # 1. ~1 s    → 5,150 + 541 conversations
python -m scripts.train_tokenizer     # 2. ~0.3 s  → 2,334 merges, vocab 2,599
python -m scripts.prepare_data        # 3. ~5 s    → 584,761 train tokens
python -m scripts.train               # 4. ~11 min → checkpoints/best.pt  (also re-runs 1–3 if needed)
python -m scripts.plot_loss           # 5.          → checkpoints/loss.png
python -m scripts.chat                # 6. chat
```

## 19.5 Quick quality check after training

```bash
for q in "What is 20% off \$150?" "What courses do you offer?" "Explain proof of stake." \
         "How much does Smart Contract Security cost with a 25% discount?" \
         "How do I prevent reentrancy attacks?" "Tell me about Kubernetes."; do
  python -m scripts.chat --temperature 0 --prompt "$q"
done
```

## 19.6 Makefile shortcuts

```
  make setup        venv + pip install + npm install
  make data         steps 1–3
  make train        full training
  make train-quick  300 steps
  make chat         terminal chat
  make api          backend with auto-reload
  make web          frontend
  make test         pytest
```

## 19.7 Common problems

```
  symptom                                         cause → fix
  ──────────────────────────────────────────────  ─────────────────────────────────────────────────────
  zsh: command not found: uvicorn                 venv not active → source .venv/bin/activate
  [Errno 48] address already in use (8000)        a backend is already running → use it, or
                                                  lsof -nP -iTCP:8000 -sTCP:LISTEN  then  kill <PID>
  "Port 3000 is in use … Another next dev server" same for the frontend → kill <PID>, or use the one running
  UI: "Cannot reach the API"                      backend not running, or on another port
  /chat → 503 "No trained model is loaded"        python -m scripts.train
  "Tokenizer and checkpoint vocab sizes differ"   mixed files from different runs → retrain
  ModuleNotFoundError: minillm                    not in the project root, or ran python scripts/x.py
                                                  instead of python -m scripts.x
  MPS error on an old macOS                       python -m scripts.train --device cpu
```

## 19.8 Keeping a good model

Every training run (CLI **or** the UI button) overwrites `checkpoints/`.

```bash
cp -R checkpoints checkpoints_2000steps                   # save
python -m scripts.chat --checkpoint checkpoints_2000steps  # use it
```

**Next:** [Chapter 20 — Debugging stories](20-debugging-stories.md)
