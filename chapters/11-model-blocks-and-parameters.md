# Chapter 11 — Model III: Blocks, Head, Initialisation & Parameters

**Goal:** understand the rest of the Transformer (feed-forward, LayerNorm, residuals, output head), how the
weights start as random numbers, and where all 4,555,776 parameters live.

```
 Where we are:  embeddings ─► [BLOCK × 4: LN ─► attention ─► + ─► LN ─► FFN ─► +] ─► [LN ─► HEAD] ─► logits
```

## 11.1 Code

`FeedForward`, `TransformerBlock` and `MiniGPT` in [minillm/model/transformer.py](../minillm/model/transformer.py).

## 11.2 One Transformer block

```
                 x  (B, T, C)
                 │
        ┌────────┤ ◄── residual "highway": the input is kept
        │        ▼
        │   LayerNorm (ln1)
        │        ▼
        │   CausalSelfAttention        tokens TALK to each other
        │        ▼
        └──────► + 
                 │
        ┌────────┤
        │        ▼
        │   LayerNorm (ln2)
        │        ▼
        │   FeedForward                each token THINKS on its own
        │        ▼
        └──────► +
                 │
                 x  (B, T, C)    same shape → stack 4 of these
```

```python
def forward(self, x):
    x = x + self.attn(self.ln1(x))
    x = x + self.ffn(self.ln2(x))
    return x
```

This is the **pre-LayerNorm** design (normalise *before* each sub-layer, as in GPT-2). It trains more stably than
the original 2017 post-LN order.

## 11.3 Feed-forward network (MLP)

```
   token vector (256) ──► Linear 256→1024 ──► GELU ──► Linear 1024→256 ──► dropout ──► (256)
                              W₁, b₁          bend      W₂, b₂
```

```
   FFN(x) = W₂ · GELU(W₁ x + b₁) + b₂

   GELU:  smooth version of ReLU     ▲
                                     │        ╱
                                     │      ╱
                              ───────┼───╱───────►
                                    ╱│ (slightly negative near 0)
```

* Attention **moves** information between positions; the FFN **transforms** it at each position.
* Without the non-linearity (GELU), stacking linear layers would collapse into a single linear map. The model
  couldn't learn anything complex.
* Most of the block's parameters are here: 525,568 of 789,760 (two-thirds).

## 11.4 Layer normalisation

```
   LN(x) = γ ⊙ (x − mean(x)) / √(var(x) + ε) + β        computed per token over its 256 numbers

   before:  [ 12.0, −3.0,  40.0, … ]   (values drift as layers stack up)
   after:   [  0.4, −0.9,   2.1, … ]   mean 0, variance 1, then learned scale γ and shift β
```

It keeps activations in a stable range so gradients neither explode nor vanish.

## 11.5 Residual connections

```
   without residual:   x₄ = f₄(f₃(f₂(f₁(x))))        gradient must pass through every f
   with residual:      x₄ = x + Δ₁ + Δ₂ + Δ₃ + Δ₄    each block only ADDS a correction;
                                                     the gradient has a direct path back to the start
```

## 11.6 The output head

```python
self.ln_f    = nn.LayerNorm(n_embd)
self.lm_head = nn.Linear(n_embd, vocab_size, bias=False)    # 256 → 2,599
```

```
   final vector of a position (256) ──► ln_f ──► lm_head ──► 2,599 logits ──► softmax ──► P(next token)
```

**Weight tying (option `tie_weights`):** `lm_head.weight = tok_emb.weight` reuses the embedding table as the
output matrix. That saves 665,344 parameters. It is **off** by default in this project; try it in Chapter 21.

## 11.7 Random initialisation: the "from scratch" part

```python
def _init_weights(self, module):
    if isinstance(module, nn.Linear):
        std = 0.02
        if getattr(module, "is_residual_proj", False):   # attn.proj and ffn.proj
            std = 0.02 / math.sqrt(2 * n_layer)           # = 0.02 / √8 ≈ 0.0071
        nn.init.normal_(module.weight, 0.0, std)
        nn.init.zeros_(module.bias)
    elif isinstance(module, nn.Embedding):
        nn.init.normal_(module.weight, 0.0, 0.02)
    elif isinstance(module, nn.LayerNorm):
        nn.init.ones_(module.weight); nn.init.zeros_(module.bias)
```

```
   every weight  ~  Normal(mean 0, std 0.02)       e.g.  0.013, −0.027, 0.004, 0.019, …
   seeded with   torch.manual_seed(1337)           → same random start for every student

   why small?   big random weights → huge logits → confident WRONG predictions → unstable start
   why scaled?  each of the 8 residual projections adds to x; smaller std keeps the sum's size stable
```

**Proof that nothing pretrained is loaded:** the first training loss is **7.921**, almost exactly
**ln(2599) = 7.863**, the loss of a model guessing uniformly. A pretrained model would start far lower.

## 11.8 Where the 4,555,776 parameters live

```
  component                     formula                 count        share
  ───────────────────────────   ─────────────────────   ──────────   ──────────────────────────
  token embedding               V × C = 2599 × 256        665,344    ███████ 14.6 %
  position embedding            T × C = 256 × 256          65,536    ▌ 1.4 %
  4 × block                     4 × 789,760             3,159,040    ███████████████████████████████████ 69.3 %
     ├ ln1 + ln2                4C                          1,024
     ├ attention qkv + proj     4C² + 4C                  263,168
     └ feed-forward             8C² + 5C                  525,568
  final LayerNorm               2C                            512
  output head                   C × V                     665,344    ███████ 14.6 %
  ───────────────────────────                           ──────────
  total                                                 4,555,776   × 4 bytes (float32) = 18.2 MB
```

Real tensor names and shapes inside `checkpoints/best.pt`:

```
  tok_emb.weight             (2599, 256)
  pos_emb.weight             (256, 256)
  blocks.0.ln1.weight        (256,)          blocks.0.ln1.bias  (256,)
  blocks.0.attn.qkv.weight   (768, 256)      ← q, k and v stacked: 3 × 256 rows
  blocks.0.attn.qkv.bias     (768,)
  blocks.0.attn.proj.weight  (256, 256)
  blocks.0.ffn.fc.weight     (1024, 256)
  blocks.0.ffn.proj.weight   (256, 1024)
  … blocks.1 – blocks.3 …
  ln_f.weight / ln_f.bias    (256,)
  lm_head.weight             (2599, 256)
```

**Why 4.56M, not 5M+?** The spec asked for 5–20M. The architecture is exactly as specified, but the total
depends on the vocabulary, and our data only supports 2,599 tokens. Ways to get past 5M:

```
  --n-layer 6      →  ≈ 6.1 M     (+2 blocks)
  --n-embd 384     →  ≈ 9.2 M     (everything wider)
  more data        →  bigger vocabulary → bigger embedding + head
```

## 11.9 The optimizer is created by the model

```python
def configure_optimizer(self, lr, weight_decay, betas, device):
    decay    = [p for p in params if p.dim() >= 2]   # weight matrices, embeddings
    no_decay = [p for p in params if p.dim() <  2]   # biases, LayerNorm γ/β
    return torch.optim.AdamW([{"params": decay, "weight_decay": weight_decay},
                              {"params": no_decay, "weight_decay": 0.0}], lr=lr, betas=betas)
```

Weight decay pulls matrices toward 0 (less overfitting). Doing that to LayerNorm scales or biases would only
hurt, so they are excluded. Chapter 12 explains AdamW itself.

---

### Try it
```bash
python - <<'EOF'
from minillm.config import ModelConfig
from minillm.model import MiniGPT
for kw in [{}, {"n_layer": 6}, {"n_embd": 384}, {"tie_weights": True}]:
    m = MiniGPT(ModelConfig(vocab_size=2599, **kw)); print(kw or "default", f"{m.num_parameters():,}")
print(MiniGPT(ModelConfig(vocab_size=2599)).parameter_breakdown())
EOF
pytest tests/test_model.py -v
```

### Check yourself
1. What does attention do that the FFN can't? *(Move information between positions.)*
2. Why is the starting loss ≈ 7.86? *(Random small weights → near-uniform guess over 2,599 tokens → ln 2599.)*
3. Where are most parameters? *(The 4 blocks, 69%, mostly in the feed-forward layers.)*

**Next:** [Chapter 12 — The training loop](12-training-loop.md)
