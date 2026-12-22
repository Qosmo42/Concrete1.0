# Chapter 09 — Model I: Embeddings & Tensor Shapes

**Goal:** see the whole model as a pipeline of tensor shapes, then understand its first stage: turning token IDs
into vectors.

```
 Where we are:  batches ─► [MODEL: embeddings ─► blocks ─► head] ─► loss
                            ▲ this chapter
```

## 9.1 File

| file | role |
|---|---|
| [minillm/model/transformer.py](../minillm/model/transformer.py) | `CausalSelfAttention`, `FeedForward`, `TransformerBlock`, `MiniGPT` |

Covered across Chapters 09 (embeddings), 10 (attention) and 11 (blocks, head, initialisation, parameters).

## 9.2 Tensor-shape map of the whole forward pass

Letters used everywhere: **B** = batch size (32) · **T** = tokens per sequence (≤ 256) · **C** = embedding size
(256) · **V** = vocabulary (2,599) · **H** = heads (4) · **D** = C/H = 64.

```
 idx                              (B, T)        int token IDs
  │
  ├─ tok_emb(idx)                 (B, T, C)     look up one vector per token
  ├─ pos_emb(0..T-1)              (T, C)        one vector per position
  ▼  add (broadcast over B)
 x                                (B, T, C)
  │  dropout
  │
  │  ┌─ block × 4 ───────────────────────────────────────────┐
  │  │  LayerNorm                (B, T, C)                    │
  │  │  attention                (B, T, C)  → split into      │
  │  │                           (B, H, T, D) heads → back    │
  │  │  x = x + …                (B, T, C)                    │
  │  │  LayerNorm                (B, T, C)                    │
  │  │  feed-forward             (B, T, C) → (B, T, 4C) → (B, T, C)
  │  │  x = x + …                (B, T, C)                    │
  │  └───────────────────────────────────────────────────────┘
  ▼
 ln_f(x)                          (B, T, C)
 lm_head                          (B, T, V)     a score (logit) for every vocabulary token
  │
  ▼
 loss = cross_entropy(logits, y)  scalar
```

**Notice:** inside the blocks the shape is always `(B, T, C)`. A block takes a stack of token vectors and
returns a refined stack of the same shape. That's why blocks can be stacked as many times as you like
(`n_layer`).

## 9.3 Token embedding: an ID becomes a vector

```python
self.tok_emb = nn.Embedding(vocab_size, n_embd)      # a (2599, 256) table of learnable numbers
```

```
              tok_emb.weight  (2599 × 256)
              ┌──────────────────────────────────────┐
        row 0 │ 0.013 -0.021  0.004 …  (256 numbers) │  <|pad|>
        row 1 │ …                                    │  <|bos|>
         …    │                                      │
      row 492 │ 0.31  -0.07   0.88  …                │  "What"   ◄── idx 492 selects this row
         …    │                                      │
     row 2598 │ …                                    │
              └──────────────────────────────────────┘
```

An embedding lookup is just **"take row number id"**. At the start every row is random noise. Training moves
rows so that tokens used similarly end up with similar vectors (e.g. `" price"` near `" cost"`).

## 9.4 Position embedding: where is the token?

```python
self.pos_emb = nn.Embedding(block_size, n_embd)      # (256, 256): one vector per position 0..255
```

Attention by itself is **order-blind**: it compares token vectors as a set. Without positions,
"dog bites man" and "man bites dog" would look identical. So we add a learned vector for each position:

```
   x[t] = tok_emb[ id at t ] + pos_emb[ t ]

   position:     0           1         2        3
   token:      <|bos|>    <|user|>   "What"    " is"
                  +          +         +         +
               pos[0]      pos[1]    pos[2]    pos[3]
```

**Consequence:** the model has exactly 256 position vectors, so it **cannot** process more than 256 tokens at
once. That is the *context window*. `forward()` raises an error if `T > block_size`, and the inference engine
crops prompts to the last 256 tokens.

(Big models use other schemes like RoPE, but learned absolute positions are the simplest and what GPT-2 used.)

## 9.5 The code of the forward pass

```python
def forward(self, idx, targets=None):
    B, T = idx.shape
    pos = torch.arange(T, device=idx.device)              # [0, 1, …, T-1]
    x = self.drop(self.tok_emb(idx) + self.pos_emb(pos))  # (B, T, C)
    for block in self.blocks:
        x = block(x)                                       # (B, T, C) → (B, T, C)
    logits = self.lm_head(self.ln_f(x))                    # (B, T, V)
    loss = None
    if targets is not None:
        loss = F.cross_entropy(logits.reshape(-1, V), targets.reshape(-1), ignore_index=-100)
    return logits, loss
```

## 9.6 What "logits" mean

At every position the model outputs 2,599 raw scores. Softmax turns them into probabilities:

```
   p_i = e^(logit_i) / Σ_j e^(logit_j)

   real example, last position of the prompt "…20% off $150?<|end|><|assistant|>":

   RANDOM (untrained) model                  TRAINED model (step 2,000)
   'Yes'          0.0011                     '<|tool_call|>'  1.0000
   ' scrip'       0.0011                     'We'             0.0000
   ' es'          0.0010                     'With'           0.0000
   (uniform would be 1/2599 = 0.00038)
```

Training turned an almost-flat distribution into a near-certain one.

---

### Try it
```bash
python - <<'EOF'
import torch
from minillm.config import ModelConfig
from minillm.model import MiniGPT
m = MiniGPT(ModelConfig(vocab_size=2599))
idx = torch.randint(0, 2599, (2, 10))
print("tok_emb:", m.tok_emb(idx).shape, " pos_emb:", m.pos_emb(torch.arange(10)).shape)
logits, _ = m(idx); print("logits:", logits.shape)
try: m(torch.zeros(1, 300, dtype=torch.long))
except ValueError as e: print("too long:", e)
EOF
```

### Check yourself
1. What is the shape inside every block? *(B, T, C.)*
2. Why do we need position embeddings? *(Attention is order-blind.)*
3. Why can't the model read 300 tokens? *(Only 256 position vectors exist.)*

**Next:** [Chapter 10 — Model II: causal self-attention](10-model-attention.md)
