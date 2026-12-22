# Chapter 21 — Experiments & Next Steps

**Goal:** turn understanding into intuition by changing one thing at a time and watching what happens.

```
  THE EXPERIMENT LOOP
  ┌──────────────┐   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
  │ 1. predict   │──►│ 2. change ONE│──►│ 3. train     │──►│ 4. compare   │──┐
  │   what will  │   │   setting    │   │  (300 steps  │   │  val loss +  │  │
  │   happen     │   │              │   │   is enough) │   │  sample chats│  │
  └──────────────┘   └──────────────┘   └──────────────┘   └──────────────┘  │
         ▲                                                                   │
         └───────────────────── was your prediction right? why? ◄────────────┘
```

**Before you start:** `cp -R checkpoints checkpoints_2000steps` to keep the good model.

---

## A. Learning dynamics

| # | change | command | what to look for |
|---|---|---|---|
| A1 | train length | `--max-steps 50`, `300`, `2000` | at 50: babble; then the tool format appears; then correct numbers |
| A2 | learning rate | `--lr 1e-2` vs `--lr 1e-4` | too high: spiky/diverging loss; too low: slow |
| A3 | no warmup | `"warmup_steps": 0` in config | do the first steps jump? |
| A4 | batch size | `--batch-size 8` vs `64` | noisier curve vs higher tokens/s |
| A5 | no clipping | `"grad_clip": 0` | watch `|g|` in the log |

## B. Architecture

| # | change | command | what to look for |
|---|---|---|---|
| B1 | depth | `--n-layer 2` vs `6` | params 2.98M vs 6.1M; val loss; speed |
| B2 | width | `--n-embd 128` vs `384` | params; does a wider model copy numbers better? |
| B3 | heads | `--n-head 1` vs `8` | same parameter count, different results |
| B4 | context | `--block-size 128` | fails for long chains? (longest doc is 212 tokens) |
| B5 | weight tying | `"tie_weights": true` | −665k params; loss change? |
| B6 | **remove the causal mask** | delete the `masked_fill` line | train loss → ~0 almost instantly, chat is garbage. Explain why! |
| B7 | ReLU instead of GELU | edit `FeedForward` | small difference or none? |

## C. Data & tokenizer

| # | change | where | what to look for |
|---|---|---|---|
| C1 | tiny vocabulary | `"tokenizer": {"vocab_size": 300}` + `--retrain-tokenizer` | sequences get longer; tool chains may not fit in 256 |
| C2 | numbers as multi-digit tokens | change ` ?[0-9]` to ` ?[0-9]+` in the regex | does copying unseen prices break? |
| C3 | no loss masking | `"mask_prompt_tokens": false` | does the model start writing user turns? |
| C4 | fewer price examples | `"price_examples": 200` + `--regenerate-data` | accuracy on unseen numbers |
| C5 | fix Story 5 | add "bucks"/"laptop" templates to `PRICE_QUESTIONS` | does 800 now copy correctly? |
| C6 | fix Story 6 | add off-topic → "I only know blockchain topics." examples | does France stop triggering tools? |
| C7 | your domain | replace `data/raw/` with your notes | what does it learn, and what doesn't it? |

## D. Inference

| # | change | how | what to look for |
|---|---|---|---|
| D1 | temperature | UI slider 0 / 0.7 / 1.5 with "show tokens" on | where do rose (low-p) chips appear? |
| D2 | top-k | 1 vs off | top-k 1 = greedy |
| D3 | device | `MINILLM_INFERENCE_DEVICE=mps uvicorn api.main:app` | tokens/s in `/chat` `usage` |
| D4 | tools off | untick "execute tool calls" | the model still writes the call |

## E. Build something new

```
  E1  top-p (nucleus) sampling        engine.next_token_distribution: keep the smallest set with Σp ≥ p
  E2  a 4th tool                      Chapter 14.8 recipe (e.g. get_gas_price)
  E3  attention heatmap in the UI     endpoint using MiniGPT.attention_maps() + a <canvas> grid
  E4  /tokenize endpoint + UI box     type text → see tokens and IDs live
  E5  KV cache                        store past keys/values so each new token costs O(T) instead of O(T²)
  E6  faster attention                F.scaled_dot_product_attention(q, k, v, is_causal=True); compare tok/s
  E7  feed validation errors back     train on examples where a rejected call is followed by a corrected one
```

## Where to go from here

```
  this project                         →  real-world LLMs
  ────────────────────────────────────    ───────────────────────────────────────────────
  4.6M parameters                       →  1B – 1T+
  585k training tokens                  →  trillions
  one mixed training run                →  pre-training → instruction tuning → RLHF / preference tuning
  learned absolute positions            →  RoPE, ALiBi
  model never sees tool schemas         →  schemas in the prompt, generalises to new tools
  11 minutes on a laptop                →  weeks on thousands of GPUs
  the same core loop:  predict the next token, measure the loss, backpropagate, update
```

Recommended reading after this course:
* *Attention Is All You Need* (Vaswani et al., 2017): the original Transformer
* *Language Models are Unsupervised Multitask Learners* (GPT-2, 2019): the decoder-only recipe we follow
* Andrej Karpathy's "Let's build GPT" and nanoGPT: a similar from-scratch approach

**Back to:** [Chapter index](README.md)
