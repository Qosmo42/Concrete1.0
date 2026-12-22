# Chapter 20 — Debugging Stories From This Build

**Goal:** learn from the real problems we hit while building this project. Each one teaches a general lesson.

```
  story                                   found by                  lesson
  ──────────────────────────────────────  ────────────────────────  ────────────────────────────────────
  1  .view() crash in the loss            a unit test               tests find bugs before users do
  2  stale best.pt after an early stop    code review               check state, not file existence
  3  "warmup ≥ max_steps" rejected        trying the API            defaults must work for small inputs
  4  GPU slower than CPU for chat         measuring                 measure, don't assume
  5  model miscopies "800 bucks"          testing unseen phrasing   models only know their data
  6  off-topic question → fake tool chain testing out-of-domain     fluent ≠ correct (hallucination)
  7  "Who are you?" → wrong canned answer  sample prompts            similar inputs get confused
  8  TypeScript 7 vs Next.js              checking versions         pin versions that fit together
  9  useEffect returned a Promise          the browser console      build checks ≠ runtime checks
 10  "command not found" / "port in use"  running it yourself      environment ≠ code
```

---

## Story 1 — `.view()` vs `.reshape()`

```
  test_can_overfit_a_tiny_batch:
      x = torch.randint(0, 100, (2, 33))
      model(x[:, :-1], x[:, 1:])          ← slices of a tensor are NOT contiguous in memory
  inside forward():
      targets.view(-1)                    ← view() needs contiguous memory
  → RuntimeError: view size is not compatible with input tensor's size and stride
```

```
  memory of x (2×33):   [a0 a1 … a32 | b0 b1 … b32]
  x[:, 1:]              [   a1 … a32 |    b1 … b32]   ← gap between the rows → not one block
  .view(-1)             can't do it without copying → error
  .reshape(-1)          copies when needed → works
```

Training never hit this because `get_batch` builds `y` with `.clone()` (contiguous). Any other caller would have.
**Fix:** `.reshape(-1)` in `MiniGPT.forward`. **Lesson:** test with inputs your own code doesn't happen to
produce.

## Story 2 — A stale `best.pt`

```
  run A (yesterday):  … saves best.pt (vocab 2,599)
  run B (today):      stop pressed before the first evaluation
       old logic:  if not exists("best.pt"): save()      → file exists (from run A!) → nothing saved
       result:     chat loads run A's weights; maybe with a DIFFERENT tokenizer → garbage
  fix:  self.saved_best flag, set when THIS run saves; if False at the end → save now
```

**Lesson:** "does a file exist" is not the same as "did *this* run produce it".

## Story 3 — Warmup longer than training

```
  POST /train {"max_steps": 20}
  defaults:    warmup_steps = 100
  validator:   warmup_steps (100) >= max_steps (20)  → 422
```

The validation was right, but the **default** made a reasonable request fail.
**Fix:** `warmup_steps` defaults to `min(100, max_steps // 10)` in the API and the CLI.

## Story 4 — The GPU was 6× slower

```
                    training (batch 32×256)        chat (1 token at a time)
  MPS (GPU)         ~28,000 tok/s  ✔               ~61 tok/s
  CPU               much slower                   ~376 tok/s  ✔
```

A GPU is fast at *big* parallel work. One token from a 4.6M model is tiny work, and the cost of sending each
small operation to the GPU dominates.
**Fix:** inference defaults to CPU and training stays on MPS. **Lesson:** measure before assuming the GPU wins.

## Story 5 — "800 bucks" became 860

```
  "I want to buy a laptop for 800 bucks with 15 percent off, what's the cost?"
  model: {"name":"calculate_price","arguments":{"price":860,"discount":15}}       ✘ (tool math was correct)
```

```
  training templates said:   "$150", "150 dollars", "costs 150", "price is 150"
  never:                     "bucks", "laptop", "what's the cost"
  → the attention pattern that copies digits was never trained on this context → it slipped
```

**Fix (for you to try):** add templates with these words to `PRICE_QUESTIONS` in `synthetic.py` and retrain.

## Story 6 — "What is the capital of France?"

```
  model:  get_courses() → calculate_price(149, 15) → "Building dApps with Web3.js normally costs 149.0 …"
```

The model has never seen a geography question. It still has to output *something*, so it continues the most
familiar pattern. Big LLMs do the same thing, more subtly. **This is hallucination.**
**Fix ideas:** add "I don't know" examples for off-topic questions; add more general data.

## Story 7 — "Who are you?"

```
  answer:  "I was trained with next-token prediction: …"     (the answer to "How were you trained?")
```

Both questions appear only ~4 times in training (`conversations.jsonl` × weight 4) and look alike. The model
blended them. **Fix:** paraphrase identity questions in `synthetic.py`, like we already do for QA pairs.

## Story 8 — Versions that don't fit

```
  npm view typescript version  →  7.0.2
  Next.js 16 type-checking     →  built for TypeScript 5.x
  decision: "typescript": "~5.9.3"
```

**Lesson:** "latest" of everything is not a working combination. Check peer dependencies.

## Story 9 — `useEffect must not return anything besides a function`

```tsx
  useEffect(() => bottom.current?.scrollIntoView({ behavior: "smooth" }), [turns]);   // ✘
        arrow without braces RETURNS the value of scrollIntoView()
        newer browsers: scrollIntoView() returns a Promise → React rejects it

  useEffect(() => {                                                                    // ✔
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns]);
```

`npm run build` and the type checker passed. The error only appeared **in the browser at runtime**.
**Lesson:** static checks don't replace actually running the app.

## Story 10 — The environment, not the code

```
  zsh: command not found: uvicorn      → uvicorn lives in .venv → source .venv/bin/activate
  [Errno 48] address already in use    → a server was already running on :8000 → use it or kill it
  Another next dev server is running   → same for :3000
```

**Lesson:** read the error message literally. Each of these says exactly what's wrong.

---

### Check yourself
1. Why did Story 1 never happen during training? *(`get_batch` returns contiguous tensors.)*
2. What is the general fix for Stories 5–7? *(More and more varied training data.)*
3. Why didn't `npm run build` catch Story 9? *(It's a runtime check inside React, not a type error.)*

**Next:** [Chapter 21 — Experiments & next steps](21-experiments.md)
