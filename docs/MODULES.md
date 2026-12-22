# MiniLLM module guide

Each section covers: **what was implemented**, **how it works**, **commands to run**, **a small test**, and
**experiments**. Work through the modules in order: each builds on the previous one.

All commands run from the project root with the virtual environment active (`source .venv/bin/activate`).

---

## Module 0 — Configuration & device

**What.** [minillm/config.py](../minillm/config.py) defines dataclasses for every setting; `config/default.json`
overrides them. [minillm/device.py](../minillm/device.py) picks MPS → CUDA → CPU.

**How.** `load_config(path, overrides)` merges *defaults ← JSON file ← overrides dict* and validates the model
shape (for example `n_embd % n_head == 0`).

**Run.**
```bash
python -c "from minillm.config import load_config; print(load_config().model)"
python -c "from minillm.device import get_device; print(get_device())"     # -> mps on Apple Silicon
```

**Test.** `python -c "from minillm.config import load_config; load_config(overrides={'model':{'n_head':3}})"`
raises a clear `ValueError` (256 is not divisible by 3).

**Experiment.** Copy `config/default.json` to `config/tiny.json`, set `n_layer: 2, n_embd: 128`, and train with
`python -m scripts.train --config config/tiny.json`.

---

## Module 1 — Tokenizer

**What.** A byte-level BPE tokenizer written from scratch: training, encoding, decoding, special tokens,
saving and loading. ([minillm/tokenizer/bpe.py](../minillm/tokenizer/bpe.py))

**How.**
* *Vocabulary creation:* IDs 0–8 are special tokens, 9–264 are the 256 bytes, and every learned merge adds one ID.
* *Pre-tokenisation:* a regex splits text into words, single digits, punctuation and whitespace. Merges never
  cross these borders. Digits stay single tokens so the model can copy numbers digit by digit.
* *Training:* count adjacent pairs → merge the most frequent → update counts only in chunks that contain it →
  repeat. Training stops at `vocab_size`, or earlier when no pair occurs at least `min_frequency` times (on the
  sample data that happens after ~2,300 merges).
* *Encoding:* for each chunk, repeatedly apply the merge with the lowest rank (the one learned earliest).
* *Decoding:* concatenate each token's bytes and decode UTF-8.
* *Special tokens:* `encode(text, allow_special=True)` maps `<|user|>` etc. to their reserved IDs.

**Run.**
```bash
python -m scripts.train_tokenizer
```
Output (abridged):
```
Learned 2334 merges -> vocab size 2599
Tokens:  ['What', ' is', ' 2', '0', '%', ' off', ' $', '1', '5', '0', '?', ' ', '<|tool_call|>', '{"', 'name', ...]
```

**Test.** `pytest tests/test_tokenizer.py -v`: lossless round trips (including emoji and never-seen text),
compression, special tokens, save/load.

**Experiments.**
* Print the 50 longest tokens:
  `python -c "from minillm.tokenizer import BPETokenizer as T; t=T.load('artifacts/tokenizer.json'); print(sorted((t.token_to_str(i) for i in range(t.vocab_size)), key=len)[-50:])"`
* Change the regex so numbers are not split into digits. Do price tool calls get worse?
* Compare the token count of a sentence with vocab 300 vs 2,600.

---

## Module 2 — Dataset preparation

**What.** Loaders for plain text, JSONL conversations and QA datasets
([minillm/data/formats.py](../minillm/data/formats.py)); a synthetic generator for tool-calling data
([minillm/data/synthetic.py](../minillm/data/synthetic.py)); the chat template with loss masking
([minillm/chat_format.py](../minillm/chat_format.py)); document-level train/validation split and token packing
([minillm/data/prepare.py](../minillm/data/prepare.py)); random batch sampling
([minillm/data/dataset.py](../minillm/data/dataset.py)).

**How.**
1. Every source becomes a list of documents (`text` or `chat`). A `weight` of N repeats a source N times.
2. Unique documents are shuffled and 10% are held out for validation. The split is by *document*, so no text
   leaks into validation.
3. Text documents become `<|bos|> text <|eos|>`, and every token is a target. Chats use the chat template, and
   only assistant tokens are targets (`mask = 1`).
4. All documents are concatenated into one stream and saved as `data/processed/{train,val}.pt`.
5. `TokenStream.get_batch` takes random windows of 257 tokens: `x = window[:-1]`, `y = window[1:]`, and
   `y = -100` where the mask is 0.

**Run.**
```bash
python -m scripts.generate_data      # -> data/generated/tool_calls.jsonl, qa_augmented.jsonl
python -m scripts.prepare_data       # -> data/processed/train.pt, val.pt, meta.json
head -c 600 data/generated/tool_calls.jsonl
```
The sample data gives ≈ 585k training tokens, of which ≈ 278k are targets.

**Test.** `pytest tests/test_dataset.py -v`: only assistant text is trained, `y` is `x` shifted by one, masked
targets are ignored, and all formats load.

**Experiments.**
* Look at what the model really sees:
  ```python
  from minillm.tokenizer import BPETokenizer; from minillm.data import TokenStream; import torch
  t = BPETokenizer.load("artifacts/tokenizer.json"); s = TokenStream.load("data/processed/train.pt")
  print(t.decode(s.ids[:300]))
  ```
* Add your own `data/raw/my_domain.jsonl` with `{"question": ..., "answer": ...}` lines, list it in
  `config/default.json`, then retrain.
* Change `synthetic.price_examples` from 2500 to 200. How does price accuracy change?

---

## Module 3 — Model

**What.** `MiniGPT`, a decoder-only Transformer with token and position embeddings, 4 pre-LN blocks
(causal multi-head self-attention plus a GELU feed-forward network), a final LayerNorm and a language-modelling
head. ([minillm/model/transformer.py](../minillm/model/transformer.py))

**How.** See README §3.4–3.5. Attention is written with explicit `q @ kᵀ / √d`, mask, softmax and `@ v` so
students can follow every tensor shape. Weights are initialised randomly in `_init_weights`.

**Run.**
```bash
python - <<'EOF'
import torch, math
from minillm.config import ModelConfig
from minillm.model import MiniGPT
m = MiniGPT(ModelConfig(vocab_size=2599))
print(f"{m.num_parameters():,} parameters"); print(m.parameter_breakdown())
x = torch.randint(0, 2599, (2, 16))
logits, loss = m(x, x)
print(logits.shape, loss.item(), "≈ ln(V) =", math.log(2599))
EOF
```

**Test.** `pytest tests/test_model.py -v`: output shapes, initial loss ≈ ln V, **the causal mask really hides
the future** (changing future tokens leaves past logits unchanged), a tiny batch can be overfit, and attention
rows sum to 1.

**Experiments.**
* Replace `nn.GELU()` with `nn.ReLU()`; compare validation loss.
* Set `tie_weights: true` (saves ~665k parameters). Is the loss worse?
* Swap the manual attention for `F.scaled_dot_product_attention(q, k, v, is_causal=True)` and measure the
  speed-up in tokens/s.

---

## Module 4 — Training pipeline

**What.** [minillm/training/trainer.py](../minillm/training/trainer.py): random initialisation (seeded),
AdamW with selective weight decay, warmup plus cosine LR, gradient clipping, periodic train/val evaluation,
`best.pt`/`last.pt` checkpoints, `metrics.json`, a `loss.png` plot, MPS/CPU fallback, progress callbacks and a
stop flag (used by the API). [minillm/training/pipeline.py](../minillm/training/pipeline.py) chains
data → tokenizer → dataset → training.

**How.** See README §3.7–3.9.

**Run.**
```bash
python -m scripts.train                          # ≈ 10 min on M1 (2,000 steps)
python -m scripts.train --max-steps 300          # quick
python -m scripts.train --device cpu             # force CPU
python -m scripts.plot_loss && open checkpoints/loss.png
```

**Test.** The built-in sanity check is the first line: `step 0: loss 7.92 (random-guess baseline ln(V) = 7.86)`.
If the step-0 loss is far below ln V, the model is not starting from scratch. The loss should then fall below
1.5 within 100 steps.

**Experiments.**
* Learning rate: `--lr 1e-2` (unstable?) vs `--lr 1e-4` (slow?).
* Warmup 0: set `train.warmup_steps` to 0 in the config. Do the first steps spike?
* Batch size 8 vs 64: compare noise in the loss curve and tokens/s.
* Compare MPS and CPU speed with `--device cpu --max-steps 50`.

---

## Module 5 — Inference engine

**What.** [minillm/inference/engine.py](../minillm/inference/engine.py) loads `best.pt` plus `tokenizer.json`
(no training code involved) and generates token by token with temperature, top-k, max length, stop tokens and an
optional seed. It reports each token's probability.

**Run.**
```bash
python -m scripts.complete "A smart contract is" --temperature 0.8
python -m scripts.complete "Reentrancy" --temperature 0      # greedy, deterministic
python -m scripts.chat --show-tokens
```

**Test.** `pytest tests/test_inference.py -v`: greedy decoding is deterministic, top-k = 1 equals greedy, long
prompts are cropped to the context window, and the agent always finishes.

**Experiments.**
* Run the same prompt with `--temperature 0`, `0.7` and `1.5`, five times each.
* `--top-k 1` vs `--top-k 1000`.
* Add *top-p* (nucleus) sampling to `next_token_distribution`: keep the smallest set of tokens whose
  probabilities sum to p.

---

## Module 6 — Function calling

**What.** [minillm/tools/registry.py](../minillm/tools/registry.py) defines the three tools (`get_courses()`,
`calculate_price(price, discount)`, `get_blockchain_information(topic)`), their parameter schemas and strict
argument validation. [minillm/tools/agent.py](../minillm/tools/agent.py) is the agent loop: generate → detect
`<|tool_call|>` → parse JSON → validate → execute → inject `<|tool|>` result → generate the final answer
(up to 3 rounds).

**How.** See README §3.11. The model learned the format from ~5,000 synthetic conversations whose tool results
came from running the real functions.

**Run.**
```bash
python -m scripts.chat --prompt "What is 20% off \$150?" --temperature 0
python -m scripts.chat --prompt "How much does Smart Contract Security cost with a 25% discount?" --temperature 0
python -m scripts.chat --prompt "Explain proof of stake." --show-tokens
```

**Test.** `pytest tests/test_tools.py -v`: parsing valid and broken JSON, rejecting missing, extra,
wrong-typed or out-of-range arguments, refusing unknown tool names (e.g. `__import__('os').system`), topic
aliases, and the course list.

**Experiments.**
* Disable execution (`--no-tools`, or uncheck it in the UI). The model still *writes* the tool call: calling is
  learned, executing is application code.
* Change `calculate_price` to also return `"currency": "USD"` and retrain with `--regenerate-data`.
* Add a fourth tool (see README §7, experiment 7).

---

## Module 7 — Backend API

**What.** FastAPI app [api/main.py](../api/main.py) with Pydantic validation [api/schemas.py](../api/schemas.py)
and shared state [api/state.py](../api/state.py): the loaded model (reloaded automatically after training) and a
background training thread with live status.

**Run.**
```bash
uvicorn api.main:app --reload --port 8000
open http://localhost:8000/docs
curl -s localhost:8000/model-info | python -m json.tool | head -30
curl -s localhost:8000/chat -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"user","content":"What courses do you offer?"}],"temperature":0}' | python -m json.tool
curl -s -X POST localhost:8000/train -H 'Content-Type: application/json' -d '{"max_steps":300}'
curl -s localhost:8000/training-status | python -m json.tool | head -20
curl -N localhost:8000/chat/stream -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"user","content":"Explain gas."}]}'
```

**Test.** `pytest tests/test_api.py -v`: health, tools in `/model-info`, 422 on invalid chat and training
requests, and the training-status shape.

**Experiments.** Add a `GET /tokenize?text=...` endpoint that returns tokens and IDs, and show it in the UI.

---

## Module 8 — Frontend

**What.** Next.js (App Router) + React + Tailwind, in [frontend/](../frontend):

| component | shows |
|---|---|
| `ChatPanel` | message history, example prompts, streaming via `/chat/stream` |
| `AssistantMessage` | the timeline of each answer: every generation phase, tool call (validated or rejected), tool result, final text |
| `TokenStream` | every generated token as a chip coloured by probability (toggle "show tokens") |
| `ModelInfoPanel` | parameter count and breakdown, architecture, vocabulary, device, registered tools |
| `TrainingPanel` | start/stop training, progress, live train/val loss chart with the ln(V) baseline |
| `SettingsPanel` | temperature, top-k, max tokens, tool execution on/off |

**Run.**
```bash
cd frontend
cp .env.local.example .env.local     # optional: change the API URL
npm install
npm run dev                          # http://localhost:3000
```

**Test.** `npm run build` (type-checks everything), then open the app and click an example prompt.

**Experiments.** Add an "attention map" view: create an API endpoint that calls `MiniGPT.attention_maps()` and
draw a heatmap.
