# Chapter 10 — Model II: Causal Self-Attention

**Goal:** understand the one operation that lets tokens share information, step by step, with the real tensor
shapes.

```
 Where we are:  embeddings ─► [BLOCK: LayerNorm ─► ATTENTION ─► + ─► LayerNorm ─► MLP ─► +] × 4 ─► head
```

## 10.1 Code

`class CausalSelfAttention` in [minillm/model/transformer.py](../minillm/model/transformer.py). It is written with
explicit matrix multiplications (no black-box function), so every line below maps to a line of code.

## 10.2 The intuition

```
   "With a 20.0% discount the price drops from 150.0 to …"
                                                    ▲
                     to write the next token, this position needs to LOOK BACK
                     at the tool result to find "120.0"
```

Each token asks a question (**query**), every earlier token advertises what it contains (**key**), and the
best-matching tokens hand over their information (**value**).

```
             query  "I need a number that follows final_price"
               │
   ┌───────────┼───────────────────────────────────────────────┐
   │ keys:  "original"  "150.0"  "final_price"  "120.0"  "With" │
   │ match:   low        low       medium       HIGH      low   │
   └──────────────────────────────────────────┬────────────────┘
                                              ▼
                              output ≈ mostly the VALUE of "120.0"
```

## 10.3 The formula

```
   Attention(Q, K, V)  =  softmax(  Q · Kᵀ / √D  +  M  )  ·  V

   Q, K, V : queries, keys, values        D : numbers per head (64)        M : causal mask (0 or −∞)
```

## 10.4 Step by step with shapes (B=32, T=256, C=256, H=4, D=64)

```
 x                           (B, T, C)
 │
 │ 1. one Linear makes q, k, v together:   qkv = x · W_qkv      W_qkv is (C → 3C) = (256 → 768)
 ▼
 qkv                         (B, T, 3C)  ──split──►  q, k, v   each (B, T, C)
 │
 │ 2. split C into H heads of D numbers:  view(B, T, H, D).transpose(1, 2)
 ▼
 q, k, v                     (B, H, T, D)    = (32, 4, 256, 64)
 │
 │ 3. scores = q · kᵀ / √D                 every query against every key
 ▼
 scores                      (B, H, T, T)    = (32, 4, 256, 256)
 │
 │ 4. causal mask: set future positions to −∞
 │ 5. softmax over the last dim            each row sums to 1
 ▼
 weights                     (B, H, T, T)
 │
 │ 6. out = weights · v                    weighted average of values
 ▼
 out                         (B, H, T, D)
 │
 │ 7. join heads:  transpose + view        (B, T, C)
 │ 8. output projection  W_proj (C → C) + dropout
 ▼
 result                      (B, T, C)
```

```python
q, k, v = self.qkv(x).split(C, dim=2)
q = q.view(B, T, self.n_head, self.head_dim).transpose(1, 2)            # same for k, v
scores  = (q @ k.transpose(-2, -1)) / math.sqrt(self.head_dim)
scores  = scores.masked_fill(~self.causal_mask[:, :, :T, :T], float("-inf"))
weights = F.softmax(scores, dim=-1)
out     = (weights @ v).transpose(1, 2).contiguous().view(B, T, C)
return self.resid_dropout(self.proj(out))
```

## 10.5 The causal mask: no peeking

During training the whole sequence (including the answer) is in the input. Without a mask, position 5 could
read token 6, which is exactly the token it's supposed to predict. The mask blocks that:

```
  causal_mask (lower-triangular)          scores after masking               after softmax
            keys →                         keys →                             keys →
            0  1  2  3                     0     1     2     3                0    1    2    3
  query 0 [ 1  0  0  0 ]          q0 [ 0.9   −∞    −∞    −∞ ]        q0 [1.00 0    0    0   ]
        1 [ 1  1  0  0 ]          q1 [ 0.2   1.1   −∞    −∞ ]        q1 [0.29 0.71 0    0   ]
        2 [ 1  1  1  0 ]          q2 [ 0.5   0.1   0.7   −∞ ]        q2 [0.35 0.23 0.42 0   ]
        3 [ 1  1  1  1 ]          q3 [ …                    ]        q3 [ …                 ]
                                                                     e^(−∞) = 0 → zero weight
```

```python
mask = torch.tril(torch.ones(block_size, block_size, dtype=torch.bool))
self.register_buffer("causal_mask", mask.view(1, 1, block_size, block_size), persistent=False)
```

`register_buffer`: the mask moves to the GPU with the model, but it is **not** a parameter (never trained) and
**not** saved in checkpoints (`persistent=False`).

**Proof it works:** `tests/test_model.py::test_causal_mask_blocks_the_future` changes tokens 7–9 and checks that
predictions for positions 0–6 stay exactly the same.

## 10.6 Why divide by √D?

```
   q·k is a sum of D = 64 products. With random vectors, its spread grows like √64 = 8.
   Big scores → softmax becomes "one-hot" → gradients vanish → learning stalls.
   Dividing by √D keeps the scores around ±1, where softmax is smooth.
```

## 10.7 Why multiple heads?

```
   C = 256 dims  ──split──►  head 0 (64)   head 1 (64)   head 2 (64)   head 3 (64)
                             │              │              │              │
                     each head has its own attention pattern and learns its own job, e.g.
                     "copy digits"   "find the role token"   "previous word"   "JSON brackets"
                             └──────────────┴──────┬───────┴──────────────┘
                                                   ▼ concatenate → W_proj
```

4 heads of 64 cost the same as 1 head of 256, but they can look at 4 different things at once.

## 10.8 Worked example (numbers you can check by hand)

```
  D = 2, one head, query of token 3:  q₃ = [1, 0]
  keys:   k₁ = [1, 0]   k₂ = [0, 1]   k₃ = [1, 1]

  scores  = q₃·kᵢ / √2         = [0.71, 0.00, 0.71]
  softmax                      = [0.40, 0.20, 0.40]
  output  = 0.40·v₁ + 0.20·v₂ + 0.40·v₃
```

## 10.9 Seeing attention in the real model

`MiniGPT.attention_maps(idx)` returns the `(B, H, T, T)` weights of every layer:

```python
maps = model.attention_maps(idx)     # list of 4 tensors, one per layer
maps[0][0, 2]                        # layer 0, batch item 0, head 2  →  (T, T) matrix
```

The upper triangle is always exactly 0 (the future). Each row sums to 1.

Real result from the trained model: the prompt `…What is 20% off $150?<|end|><|assistant|>`, last layer,
head 0, **last position** (the one about to write the tool call). Where it looks:

```
   weight   token
   0.20     '0'              ┐ the digits of "150" in the question:
   0.18     '5'              ┘ this head is already gathering the price it will copy
   0.12     '<|bos|>'
   0.12     '<|user|>'
   0.08     '<|assistant|>'
```

Nobody programmed this. It emerged from training on 2,500 price examples.

---

### Try it
```bash
pytest tests/test_model.py::test_causal_mask_blocks_the_future tests/test_model.py::test_attention_rows_sum_to_one -v
python - <<'EOF'
import torch
from minillm.inference import InferenceEngine
from minillm.chat_format import render_conversation, encode_segments
e = InferenceEngine.from_checkpoint()
ids, _ = encode_segments(e.tokenizer, render_conversation([{"role":"user","content":"What is 20% off $150?"}], True))
maps = e.model.attention_maps(torch.tensor([ids]))
w = maps[3][0, 0, -1]          # last layer, head 0, what the LAST position looks at
for i in w.topk(5).indices.tolist(): print(f"{w[i]:.2f}", repr(e.tokenizer.token_to_str(ids[i])))
EOF
```

### Check yourself
1. What shape does the score matrix have? *(B, H, T, T.)*
2. What does the mask do to the softmax output? *(Future weights become exactly 0.)*
3. What would happen to training loss without the mask? *(It collapses toward 0 because the model reads the answer; generation then fails.)*

**Next:** [Chapter 11 — Model III: blocks, head, init, parameters](11-model-blocks-and-parameters.md)
