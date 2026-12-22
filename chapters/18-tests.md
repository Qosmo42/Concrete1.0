# Chapter 18 — Tests

**Goal:** know what each test proves, how to run them, and why some tests use a tiny *untrained* model.

```
 Where we are:  every module ─► [tests/ — one file per module] ─► pytest
```

## 18.1 Files

```
tests/
├── conftest.py          adds the project root to sys.path, so "import minillm" works
├── test_tokenizer.py    4 tests   Module 1
├── test_dataset.py      4 tests   Module 2
├── test_model.py        4 tests   Module 3
├── test_tools.py       15 tests   Module 6  (parametrised cases count separately)
├── test_inference.py    4 tests   Module 5 + agent
└── test_api.py          4 tests   Module 7
                        ──
                        35 tests, ~2–5 seconds
```

## 18.2 What each test proves

```
 TOKENIZER
  test_roundtrip_any_text            decode(encode(s)) == s, even for emoji and unseen text
  test_merges_compress_text          merges make sequences shorter than raw bytes
  test_special_tokens_are_single_ids "<|user|>" → one ID; with allow_special=False it is just text
  test_save_load                     a saved and reloaded tokenizer encodes identically

 DATASET
  test_loss_mask_only_assistant      only "It is 4.<|end|>" is trained, never the user text
  test_batches_shift_by_one          y is x shifted left by one (next-token prediction)
  test_masked_targets_are_ignored    mask 0 → label −100
  test_formats                       .txt paragraphs, QA and {"text"} JSONL all load

 MODEL
  test_shapes_and_initial_loss       logits (B,T,V); random-init loss ≈ ln(V)   ← "from scratch" proof
  test_causal_mask_blocks_the_future changing future tokens leaves past logits identical
  test_can_overfit_a_tiny_batch      150 AdamW steps cut the loss by > 80%       ← backprop works
  test_attention_rows_sum_to_one     softmax rows = 1, upper triangle = 0

 TOOLS
  test_parse_valid_call              well-formed JSON → {name, arguments}
  test_parse_rejects_garbage (×5)    broken JSON, list, no name, trailing text
  test_calculate_price               150 at 20% → 120.0
  test_validation_rejects_bad_arguments (×5)  missing, string, out of range, extra, bool
  test_unknown_tool_is_never_executed "__import__('os').system" → rejected
  test_blockchain_info_aliases       "PoS" → proof of stake; "cooking" → error
  test_get_courses                   4 courses

 INFERENCE
  test_greedy_is_deterministic       temperature 0 → same output twice
  test_top_k_one_equals_greedy       top-k 1 sampling == argmax
  test_long_prompt_is_cropped_to_context  500-token prompt doesn't crash a 64-token model
  test_agent_always_finishes         even a random model's output ends with a "final" event

 API
  test_health_and_model_info         /health ok; /model-info lists the 3 tools
  test_chat_validation               empty / wrong last role / temperature 9 → 422
  test_train_validation              max_steps 1 / n_embd 100 with n_head 3 → 422
  test_training_status_shape         valid state value
```

## 18.3 Why tests use tiny *untrained* models

```
   real model: needs checkpoints/best.pt (11 min of training), 4.6M parameters, nondeterministic sampling
   test model: MiniGPT(vocab≈280, block 32–64, 1–2 layers, 32 dims), seeded, made in milliseconds

   We test MECHANICS (shapes, masks, determinism, safety), not answer QUALITY.
   Mechanics hold for any weights, so the tests are fast and work on a fresh clone.
```

Answer quality is checked by running the trained model on sample prompts (Chapter 19, §19.5).

## 18.4 Tests found real bugs

```
  test_can_overfit_a_tiny_batch  ──►  RuntimeError: view size is not compatible …
                                       the loss used .view(-1) on non-contiguous targets
                                       fix: .reshape(-1)                         (Chapter 20, story 1)
```

---

### Try it
```bash
pytest -q                                   # all 35
pytest tests/test_model.py -v               # one module
pytest -k causal -v                         # tests whose name contains "causal"
```

### Check yourself
1. Which test proves the model starts from scratch? *(`test_shapes_and_initial_loss`: loss ≈ ln V.)*
2. Which test proves learning works at all? *(`test_can_overfit_a_tiny_batch`.)*
3. Why don't the tests need a trained checkpoint? *(They test mechanics with tiny seeded models.)*

**Next:** [Chapter 19 — Runbook](19-runbook.md)
