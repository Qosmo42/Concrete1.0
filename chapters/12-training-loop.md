# Chapter 12 — The Training Loop

**Goal:** understand exactly what happens in each of the 2,000 steps that turn random weights into a working
model, and what the training files on disk are.

```
 Where we are:  batches ─► model ─► [LOSS ─► BACKPROP ─► ADAMW ─► repeat] ─► checkpoints/best.pt
```

## 12.1 Files

| file | role |
|---|---|
| [minillm/training/trainer.py](../minillm/training/trainer.py) | `Trainer`: the loop, LR schedule, evaluation, checkpoints, metrics |
| [minillm/training/pipeline.py](../minillm/training/pipeline.py) | `run_pipeline()`: data → tokenizer → dataset → `Trainer` |
| [minillm/training/plot.py](../minillm/training/plot.py) | `loss.png` with matplotlib |
| [scripts/train.py](../scripts/train.py) | CLI flags → config overrides → `run_pipeline()` |

## 12.2 The pipeline around training

```
 python -m scripts.train  ──or──  POST /train
              │                          │
              └────────────┬─────────────┘
                           ▼
                    run_pipeline(cfg)
                           │
   data/generated/ exists? ── no / --regenerate-data ──► generate_all()          (Ch. 07)
                           │
   tokenizer exists?  ────── no / --retrain-tokenizer ─► BPETokenizer.train()    (Ch. 04)
                           │
   ALWAYS ────────────────────────────────────────────► prepare_dataset()        (Ch. 08)
                           │                             (cheap; keeps data in sync with the tokenizer)
                           ▼
                Trainer(cfg, tokenizer, train, val).train()
```

## 12.3 One training step

```
   ┌───────────────────────────────────────────────────────────────────────────────┐
   │ 1  lr = lr_at(step)                       set the learning rate for this step │
   │ 2  x, y = get_batch(32, 256)              8,192 tokens                        │
   │ 3  logits, loss = model(x, y)             FORWARD  →  cross-entropy           │
   │ 4  optimizer.zero_grad()                  clear last step's gradients         │
   │ 5  loss.backward()                        BACKPROP →  ∂loss/∂θ for 4.56M θ    │
   │ 6  clip_grad_norm_(params, 1.0)           cap the gradient size               │
   │ 7  optimizer.step()                       ADAMW    →  θ ← θ − update          │
   └────────────────────────────────────┬──────────────────────────────────────────┘
                                        │ every 10 steps:  print loss, lr, |grad|, tokens/s
                                        │ every 100 steps: evaluate, save checkpoints
                                        ▼
                                     repeat 2,000×
```

## 12.4 Loss: cross-entropy

```
   loss = − log P(correct next token)       averaged over every target position (−100 ignored)

   P(correct)   1.0    0.9    0.5    0.1    1/2599
   loss         0.00   0.11   0.69   2.30   7.86
```

Our real curve (from `checkpoints/metrics.json`):

```
  loss
  7.9 ●  step 0   (random guess: ln 2599 = 7.86)
      │
      │
      │
  1.3 │ ●  step 100
  0.9 │   ● 200
  0.5 │      ●  0.32 (step 400)
  0.2 │         ●  ●  ●  ●  ●  ●  ●  ●  ●  ●  ●  ●  ●  ●  ●  ● 0.199  (step 2,000)
  0.0 └───────────────────────────────────────────────────────────────────► step
      0    200   400                1000                              2000
                           validation loss
```

The first 300 steps learn most things (format, common words). The remaining 1,700 polish the details (exact
numbers, rare answers).

## 12.5 Backpropagation

```
   FORWARD:   x ──► emb ──► block1 ──► block2 ──► block3 ──► block4 ──► head ──► loss
   BACKWARD:  ∂L ◄── ∂emb ◄── ∂b1 ◄──── ∂b2 ◄──── ∂b3 ◄──── ∂b4 ◄──── ∂head ◄── 1
              chain rule: ∂L/∂w = ∂L/∂out · ∂out/∂w, applied layer by layer from the end
```

PyTorch records every operation during the forward pass (autograd), so one call to `loss.backward()` fills
`p.grad` for all 4,555,776 parameters.

One-weight example: `ŷ = w·x`, `L = (ŷ − y)²`, `x=2, y=10, w=3`:
`ŷ=6, L=16; ∂L/∂w = 2(ŷ−y)·x = −16; w ← 3 − 0.1·(−16) = 4.6 → ŷ = 9.2, L = 0.64`.

## 12.6 AdamW: a smarter step

```
   plain SGD:   θ ← θ − lr · g

   AdamW:       m ← 0.9 ·m + 0.1 ·g            momentum: smooth direction (beta1 = 0.9)
                v ← 0.95·v + 0.05·g²           typical size of g (beta2 = 0.95)
                θ ← θ − lr · m̂ / (√v̂ + ε)      every parameter gets its own step size
                θ ← θ − lr · 0.1 · θ           decoupled weight decay (matrices only)
```

## 12.7 Learning-rate schedule

```
  lr
 1e-3 │       ╭──────╮
      │      ╱        ╲___
      │     ╱              ╲___                     cosine decay
      │    ╱                    ╲____
      │   ╱  warmup                   ╲_____
 1e-4 │  ╱  (100 steps)                      ╲________________
    0 └┴───────────────────────────────────────────────────────► step
       0 100                                                 2000
```

```python
def lr_at(step):
    if step < warmup:  return max_lr * (step + 1) / warmup
    progress = (step - warmup) / (max_steps - warmup)
    return min_lr + 0.5 * (1 + cos(π · progress)) * (max_lr - min_lr)
```

* **Warmup:** AdamW's averages `m`, `v` are noisy at first, so big early steps can wreck the random weights.
* **Cosine decay:** large steps to learn fast, small steps at the end to settle into a good minimum.
* For short runs, warmup is `min(100, max_steps // 10)` automatically (a fix from Chapter 20).

## 12.8 Gradient clipping

```
   ‖g‖ = 5.47 at step 1 (real value)   >  1.0   →  g ← g · (1.0 / 5.47)
   ‖g‖ = 0.8                           ≤  1.0   →  unchanged
```

It stops one strange batch from blowing up the weights.

## 12.9 Evaluation and checkpoints

```
  every eval_interval (100) steps:
     model.eval()                      dropout OFF
     average loss over 20 fixed batches of train AND val
     model.train()                     dropout ON again
          │
          ├─ val loss is the best so far? ─► save best.pt
          ├─ always                       ─► save last.pt
          └─ always                       ─► write metrics.json
  at the end:  loss.png
```

**Why judge on validation loss?** Training loss always falls. Validation loss shows whether the model
**generalises**:

```
     train ↓  val ↓        learning               (our run: train 0.069, val 0.199 at the end)
     train ↓  val ↑        OVERFITTING → stop, or add data/dropout
```

Our gap (0.07 vs 0.20) is expected: most validation errors are on hand-written answers that appear only a few
times in training.

## 12.10 What's inside a checkpoint (`best.pt`, 18 MB)

```
  {
    "model_state":             { "tok_emb.weight": tensor(2599,256), … },   ← the learned numbers
    "model_config":            { "n_layer": 4, "n_embd": 256, "vocab_size": 2599, … },
    "train_config":            { "max_steps": 2000, "learning_rate": 0.001, … },
    "step":                    2000,
    "train_loss":              0.0687,
    "val_loss":                0.1994,
    "num_parameters":          4555776,
    "created_at":              "2026-11-30T…",
    "pretrained_weights_used": False
  }
```

The model config is stored **with** the weights, so the inference engine can rebuild the exact architecture
without reading `config/default.json`. Weights are moved to CPU before saving, so a checkpoint trained on MPS
loads on any machine.

## 12.11 Hooks for the API

```python
Trainer(…, callback=fn, stop_event=threading.Event())
```

```
  callback({"event": "start" | "step" | "eval" | "done", …})   ──► api/state.py updates /training-status
  stop_event.set()                                              ──► loop exits at the next step ("stopped")
```

If training stops before the first evaluation, a final evaluation still saves `best.pt` (tracked with a
`saved_best` flag, not "does the file exist", which could be a stale file from an older run).

## 12.12 A real log

```
[train] device=mps params=4,555,776 vocab=2599 train_tokens=584,761 val_tokens=39,255
[train] step 0: loss 7.921 (random-guess baseline ln(V) = 7.863)
[train] step     1/2000 loss 7.9294 lr 1.00e-05 |g| 5.47 …
[train] step    10/2000 loss 6.9375 lr 1.00e-04 |g| 2.82 28,372 tok/s
[eval]  step   100 train 1.2820 val 1.2830  * new best, saved best.pt
[eval]  step   500 train 0.1600 val 0.2610  * new best, saved best.pt
[eval]  step  2000 train 0.0687 val 0.1994  * new best, saved best.pt
[train] completed in 672.9s, best val loss 0.1994
```

---

### Try it
```bash
python -m scripts.train --max-steps 60 --eval-interval 20     # 30-second smoke test
python -m scripts.train --help
python -m scripts.plot_loss && open checkpoints/loss.png
```
⚠️ Any training run overwrites `checkpoints/`. Copy the folder first if you want to keep your 2,000-step model:
`cp -R checkpoints checkpoints_2000`.

### Check yourself
1. Name the 7 parts of a step in order. *(lr, batch, forward, zero_grad, backward, clip, step.)*
2. Why warm up? *(AdamW's statistics are unreliable at the start; big steps would damage the weights.)*
3. Which checkpoint does chat use, and why? *(`best.pt`: the lowest validation loss.)*

**Next:** [Chapter 13 — Checkpoints & inference](13-inference.md)
