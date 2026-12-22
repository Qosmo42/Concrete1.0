# Chapter 01 — The Big Picture

**Goal:** see the whole system on one page before touching any file.

---

## 1.1 What we built, in one sentence

> A tiny GPT-style language model (4.56 million numbers), **trained from random noise** on blockchain text, that
> can chat and **request tools**, served by a Python API and used through a web page.

## 1.2 The three phases

Everything in the project belongs to one of three phases:

```
 PHASE 1: PREPARE DATA          PHASE 2: TRAIN                 PHASE 3: USE (inference)
 (run once)                     (run once, ~11 min)            (every chat message)

 data/raw/*.txt *.jsonl         data/processed/train.pt        checkpoints/best.pt
        │                              │                               │
        ▼                              ▼                               ▼
 ┌──────────────┐               ┌──────────────┐               ┌──────────────┐
 │  synthetic   │               │   random     │               │ load weights │
 │  generator   │               │   model      │               │  (no train)  │
 └──────┬───────┘               └──────┬───────┘               └──────┬───────┘
        ▼                              ▼                               ▼
 ┌──────────────┐               ┌──────────────┐               ┌──────────────┐
 │  tokenizer   │               │  predict →   │               │ generate     │
 │  (BPE train) │               │  loss →      │◄──┐           │ token by     │
 └──────┬───────┘               │  backprop →  │   │ 2,000     │ token        │
        ▼                       │  update      │───┘ times     └──────┬───────┘
 ┌──────────────┐               └──────┬───────┘                      ▼
 │ token IDs +  │                      ▼                       ┌──────────────┐
 │ loss mask    │──────────►    checkpoints/best.pt ─────────► │ run tools,   │
 └──────────────┘                                              │ answer user  │
                                                               └──────────────┘
```

* **Phase 1** turns human text into numbers.
* **Phase 2** turns random numbers into useful numbers (the weights).
* **Phase 3** uses those weights to answer. **No learning happens in phase 3.**

## 1.3 The layers of the system

```
  ┌───────────────────────────────────────────────────────────────────┐
  │  BROWSER   frontend/  (Next.js + React + Tailwind)                 │  Chapter 17
  │  chat UI · token chips · tool cards · loss chart · model info     │
  └───────────────────────────────┬───────────────────────────────────┘
                                  │ HTTP JSON  (localhost:3000 → :8000)
  ┌───────────────────────────────▼───────────────────────────────────┐
  │  API       api/  (FastAPI)                                         │  Chapter 16
  │  /chat  /chat/stream  /train  /training-status  /model-info       │
  └──────────────┬────────────────────────────────────┬───────────────┘
                 │                                    │
  ┌──────────────▼──────────────┐      ┌──────────────▼──────────────┐
  │ AGENT  minillm/tools/        │      │ TRAINING  minillm/training/ │  Ch. 12
  │ parse · validate · execute   │      │ loop · schedule · checkpoint│
  │ inject tool results          │      └──────────────┬──────────────┘
  └──────────────┬──────────────┘                     │
  ┌──────────────▼──────────────┐      ┌──────────────▼──────────────┐
  │ INFERENCE minillm/inference/ │      │ DATA  minillm/data/          │  Ch. 5–8
  │ sampling: temperature, top-k │      │ load · template · batch      │
  └──────────────┬──────────────┘      └──────────────┬──────────────┘
                 └──────────────┬─────────────────────┘
                 ┌──────────────▼──────────────┐
                 │ MODEL  minillm/model/        │                         Ch. 9–11
                 │ embeddings · attention · MLP │
                 ├──────────────────────────────┤
                 │ TOKENIZER minillm/tokenizer/ │                         Ch. 4
                 │ text ⇄ token IDs             │
                 └──────────────────────────────┘
```

Rule of the design: **arrows only point down.** The model knows nothing about the API; the tokenizer knows
nothing about the model. You can test and understand each layer alone.

## 1.4 The journey of one chat message

What happens when you type `What is 20% off $150?` and press Send:

```
 You type ──► ChatPanel.tsx ──POST /chat/stream──► api/main.py
                                                     │
                                                     ▼
                                          ChatAgent.run()  (tools/agent.py)
                                                     │
   ┌─────────────────────────────────────────────────┘
   │ 1. chat_format.render_conversation()
   │      <|bos|><|user|>What is 20% off $150?<|end|><|assistant|>
   │ 2. tokenizer.encode()  →  [1, 4, 492, 320, 362, 57, 46, 436, 408, 58, 62, 57, 72, 8, 5]
   │ 3. engine.stream()     →  model predicts one token at a time:
   │      <|tool_call|> {" name ":" calculate _ price ... }} <|end|>
   │ 4. first token is <|tool_call|>  → it is a tool request
   │ 5. parse_tool_call()   →  {"name":"calculate_price","arguments":{"price":150,"discount":20}}
   │ 6. registry.validate_arguments()  → OK
   │ 7. registry.execute()  →  {"original_price":150.0,"discount_percent":20.0,
   │                            "final_price":120.0,"savings":30.0}      ← real Python math
   │ 8. append <|tool|>{...}<|end|><|assistant|>  to the prompt
   │ 9. engine.stream() again →  "With a 20.0% discount the price drops from 150.0 to 120.0. ..."
   ▼
 every step is sent back as a JSON event  ──►  browser draws token chips, tool cards, the answer
```

Each numbered step has its own chapter. By the end of the series you will be able to point to the exact line
of code behind every arrow.

## 1.5 The real numbers of this project

```
 ┌─────────────────────────── MiniLLM at a glance ────────────────────────────┐
 │ parameters            4,555,776      (18.2 MB as 32-bit floats)             │
 │ architecture          4 layers · 4 heads · 256 dims · 256-token context     │
 │ vocabulary            2,599 tokens   (9 special + 256 bytes + 2,334 merges) │
 │ training tokens       584,761        (277,936 of them are targets)          │
 │ training              2,000 steps · 673 s · Apple M1 GPU (MPS)              │
 │ loss                  7.92  ─────────────────────────────►  0.199           │
 │                       (random guess)                        (trained)       │
 │ generation speed      ~370 tokens/s on CPU                                  │
 │ tools                 get_courses · calculate_price ·                       │
 │                       get_blockchain_information                            │
 └─────────────────────────────────────────────────────────────────────────────┘
```

## 1.6 The two ideas to hold onto

```
  IDEA 1: An LLM is a next-token predictor.     IDEA 2: Tools are application code.
  ──────────────────────────────────────────     ───────────────────────────────────
   "What is 20% off $150?"                        model:  writes a JSON request
        │                                         app:    checks it, runs Python,
        ▼                                                 pastes the result back
   P(next token) for all 2,599 tokens             model:  writes the answer
   pick one, append, repeat                      The model never runs anything.
```

Everything else (chatting, answering, calling tools) is idea 1 applied to the right training data,
plus idea 2 in ordinary Python.

---

### Check yourself
1. In which phase do the weights change? *(Phase 2 only.)*
2. Who calculates `150 × 0.8`: the model or Python? *(Python, in `calculate_price()`.)*
3. Why do arrows in §1.3 only point down? *(Each layer can be understood and tested alone.)*

**Next:** [Chapter 02 — Starting point & project layout](02-project-layout.md)
