# Chapter 13 — Checkpoints & Inference

**Goal:** understand how the trained model generates text one token at a time, and what temperature, top-k and
max length really do.

```
 Where we are:  checkpoints/best.pt ─► [INFERENCE ENGINE: load ─► predict ─► sample ─► repeat] ─► agent ─► api
```

## 13.1 Files

| file | role |
|---|---|
| [minillm/inference/engine.py](../minillm/inference/engine.py) | `InferenceEngine`, `GenerationSettings`, `GeneratedToken` |
| [scripts/complete.py](../scripts/complete.py) | raw text completion (no chat template) |
| [scripts/chat.py](../scripts/chat.py) | terminal chat (uses the agent, Chapter 15) |

## 13.2 Loading: no training code involved

```
  InferenceEngine.from_checkpoint("checkpoints/best.pt", device="cpu")
     │
     ├─ torch.load(best.pt)                 → model_state + model_config
     ├─ MiniGPT(ModelConfig(**model_config)) → same architecture, random weights…
     ├─ model.load_state_dict(model_state)  → …immediately replaced by OUR trained weights
     ├─ BPETokenizer.load(checkpoints/tokenizer.json)
     ├─ check tokenizer.vocab_size == model vocab_size   (mismatch = garbage, so fail loudly)
     └─ model.eval()                         → dropout off, deterministic forward pass
```

## 13.3 Autoregressive generation

The model only predicts **one** next token. To write a sentence, we loop:

```
  ids = [ …prompt… ]
  ┌──────────────────────────────────────────────────────────────────────────────┐
  │ 1. logits = model( ids[-256:] )[last position]     2,599 scores               │
  │ 2. ban <|pad|> and <|bos|>                          → −∞                      │
  │ 3. logits /= temperature                                                     │
  │ 4. keep only the top_k largest, rest → −∞                                     │
  │ 5. p = softmax(logits)                                                       │
  │ 6. next = sample(p)      (or argmax if temperature == 0)                      │
  │ 7. ids.append(next);  yield GeneratedToken(id, text, prob)                    │
  │ 8. stop if next ∈ {<|end|>, <|eos|>}  or  max_new_tokens reached              │
  └──────────────────────────────────────────────────────────────────────────────┘
```

Real trace for the prompt `…What is 20% off $150?<|end|><|assistant|>` (temperature 0, 22 tokens):

```
 step  sampled token     p          step  sampled token     p
 ────  ──────────────    ─────      ────  ──────────────    ─────
  1    <|tool_call|>     1.000       13   1                 0.999   ← copying "150"
  2    {"                1.000       14   5                 0.999     digit by digit
  3    name              1.000       15   0                 1.000
  4    ":"               1.000       16   ,"                0.983   ← least sure token
  5    calculate         1.000       17   discount          1.000
  6    _                 1.000       18   ":                1.000
  7    price             1.000       19   2                 1.000   ← copying "20"
  8    ","               1.000       20   0                 1.000
  9    arguments         1.000       21   }}                1.000
 10    ":{"              1.000       22   <|end|>           1.000   ← stop
 11    price             1.000
 12    ":                1.000
```

`stream()` is a Python **generator**: it `yield`s each token the moment it exists, which is how the browser can
show tokens appearing live.

## 13.4 Temperature

```
   p_i = e^(z_i / τ) / Σ_j e^(z_j / τ)

   logits z = [2, 1, 0]

   τ = 0.5   [0.87, 0.12, 0.02]   ████████████████▌ ██ ▌       sharper: safe, repetitive
   τ = 1.0   [0.67, 0.24, 0.09]   █████████████ ████▌ █▊        the model's real belief
   τ = 2.0   [0.51, 0.31, 0.19]   ██████████ ██████ ███▊        flatter: creative, error-prone
   τ = 0     argmax → always token 0 (greedy, deterministic)
```

For tool calls, **low temperature (0–0.3)** is best: JSON has exactly one right answer.

## 13.5 Top-k

```
   sorted probabilities:   0.62  0.20  0.08  0.04  0.02  0.01  … 2,593 tiny ones
   top_k = 3:              0.62  0.20  0.08   ✂ ────────────────────────────
   renormalise:            0.69  0.22  0.09
```

Even when each nonsense token is unlikely, there are thousands of them, so together they get picked surprisingly
often. Top-k removes that long tail.

## 13.6 Max length and the context window

```
   max_new_tokens = 160      hard cap on the answer length (the agent warns if it is hit)

   context = 256 tokens      model(ids[-256:]): only the newest 256 tokens are visible
   ┌─────────── forgotten ──────────┬──────────── visible (256) ─────────────┐
   │ <|bos|> <|user|> old turn …    │ … recent turns … <|assistant|> new …   │
   └────────────────────────────────┴────────────────────────────────────────┘
```

The agent avoids blind cropping by **dropping the oldest messages** first, so the prompt always starts cleanly.

## 13.7 Why inference runs on the CPU

```
   per generated token: ONE forward pass over ≤ 256 tokens of a 4.6M model = little math
   GPU: every operation = a kernel launch + synchronisation  → overhead dominates

   measured on M1:   CPU ≈ 376 tokens/s      MPS ≈ 61 tokens/s
```

So `from_checkpoint(device="cpu")` is the default. Override with `MINILLM_INFERENCE_DEVICE=mps` (API) or
`--device mps` (CLI) to see the difference yourself.

## 13.8 Plain completion vs chat

```
  scripts/complete.py   "A smart contract is"          → continues the text (pure next-token prediction)
  scripts/chat.py       chat template + agent + tools  → assistant behaviour
```

Same model, same weights. The only difference is how the prompt is wrapped. This shows that "chat" is a
*format* learned from data, not a different kind of model.

---

### Try it
```bash
python -m scripts.complete "A smart contract is" --temperature 0
python -m scripts.complete "A smart contract is" --temperature 1.2 --seed 1
python -m scripts.chat --prompt "What is 20% off \$150?" --show-tokens --temperature 0
pytest tests/test_inference.py -v
```

### Check yourself
1. How many tokens does one forward pass produce? *(One. The loop produces the rest.)*
2. What does `top_k = 1` equal? *(Greedy decoding, tested in `test_top_k_one_equals_greedy`.)*
3. Why are `<|pad|>` and `<|bos|>` banned during generation? *(They only make sense at the very start, never as a next token.)*

**Next:** [Chapter 14 — Tools & the registry](14-tools-registry.md)
