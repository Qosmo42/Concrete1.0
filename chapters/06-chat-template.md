# Chapter 06 — The Chat Template & Loss Mask

**Goal:** understand how a structured conversation becomes ONE flat token sequence, and how we tell training
which tokens to learn.

```
 Where we are:  … documents ─► [CHAT TEMPLATE: messages ─► text segments ─► ids + mask] ─► batches ─► …
```

## 6.1 File

| file | role |
|---|---|
| [minillm/chat_format.py](../minillm/chat_format.py) | `render_conversation`, `encode_segments`, `to_json`, `validate_messages` |

It is a small file, but it is the **contract between training and inference**. Both sides call the same function.

## 6.2 The problem

A language model only sees one long row of tokens. It has no idea what a "message" or a "role" is.

```
   STRUCTURED                                       FLAT (what the model sees)
   [ user: "What is 20% off $150?",          ─►    <|bos|><|user|>What is 20% off $150?<|end|>
     assistant: tool_call(calculate_price),         <|assistant|><|tool_call|>{"name":…}<|end|>
     tool: {final_price: 120.0},                    <|tool|>{"original_price":150.0,…}<|end|>
     assistant: "With a 20.0% discount…" ]          <|assistant|>With a 20.0% discount…<|end|>
                                                    <|eos|>
```

Special tokens act like **punctuation for structure**.

## 6.3 The template, message by message

```
  role         rendered as                                         train?
  ──────────   ──────────────────────────────────────────────────  ──────
  (start)      <|bos|>                                             no
  system       <|system|> content <|end|>                          no
  user         <|user|> content <|end|>                            no
  assistant    <|assistant|>                                       no
                 + content <|end|>                                 YES
  assistant    <|assistant|>                                       no
  (tool call)    + <|tool_call|> {"name":…,"arguments":{…}} <|end|> YES
  tool         <|tool|> result-json <|end|>                        no
  (end)        <|eos|>                    (training)               no
               <|assistant|>              (inference: "your turn") no
```

`add_generation_prompt=True` (inference) ends the prompt with `<|assistant|>`, which means "now you write".

## 6.4 The loss mask: what the model is graded on

Real output for our 4-message example (110 tokens, **54 are targets**). `[T]` marks a target:

```
 <|bos|> <|user|> What ·is ·2 0 % ·off ·$ 1 5 0 ? <|end|> <|assistant|>            ← not trained (context)
 [T]<|tool_call|> [T]{" [T]name [T]":" [T]calculate [T]_ [T]price [T]","           ← TRAINED
 [T]arguments [T]":{" [T]price [T]": [T]1 [T]5 [T]0 [T]," [T]discount [T]":
 [T]2 [T]0 [T]}} [T]<|end|>
 <|tool|> {" original …                                                             ← not trained
 <|assistant|>
 [T]With [T]·a [T]·2 [T]0 … [T]<|end|>                                              ← TRAINED
```

```
                 ┌──────── context only ───────┐ ┌──── learn this ────┐ ┌─ context ─┐ ┌─ learn ─┐
   tokens:       bos user What is 20% … end asst  tool_call { … } end    tool { … } end  With … end
   mask:          0   0    0   0   0  …  0   0      1       1 … 1  1       0   0 …  0    1  …  1
```

**Why mask?**
* We want the model to learn to **answer**, not to imitate users.
* Tool results come from Python. The model only needs to *read* them, never invent them.
* The closing `<|end|>` **is** trained. That is how the model learns **when to stop talking**.

Plain-text documents are fully trained (mask = 1 everywhere except `<|bos|>`). You can switch masking off with
`data.mask_prompt_tokens: false` to see what changes (experiment in Chapter 21).

## 6.5 Canonical JSON: one spelling everywhere

```python
def to_json(obj): return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
```

```
   training data:   {"name":"calculate_price","arguments":{"price":150,"discount":20}}
   runtime:         {"name":"calculate_price","arguments":{"price":150,"discount":20}}
                    ▲ identical: compact, no spaces
```

If training used `{"name": "x"}` (with spaces) and runtime used `{"name":"x"}`, the tokens would differ and the
model would see something it never learned. **Train/inference mismatch is one of the most common LLM-app bugs.**
That's why both go through the same two functions.

## 6.6 The functions

```
  render_conversation(messages, add_generation_prompt)  →  [Segment(text, train), …]
                    │
                    ▼
  encode_segments(tokenizer, segments, mask_prompt)     →  (ids, mask)
        for each segment:  ids += tokenizer.encode(seg.text, allow_special=True)
                           mask += [1 if seg.train else 0] * len(those ids)
```

Used by:

```
   data/prepare.py ── render (add_generation_prompt=False) ──► training data
   tools/agent.py  ── render (add_generation_prompt=True)  ──► prompt for generation
```

---

### Try it
```bash
python - <<'EOF'
from minillm.tokenizer import BPETokenizer
from minillm.chat_format import render_conversation, encode_segments
t = BPETokenizer.load("checkpoints/tokenizer.json")
msgs = [{"role":"user","content":"Hello"},{"role":"assistant","content":"Hi!"}]
for s in render_conversation(msgs): print(s)
ids, mask = encode_segments(t, render_conversation(msgs))
print([("T:" if m else "") + t.token_to_str(i) for i, m in zip(ids, mask)])
EOF
pytest tests/test_dataset.py::test_loss_mask_only_assistant -v
```

### Check yourself
1. Why is `<|end|>` after the assistant trained, but `<|end|>` after the user not? *(The model must learn to stop its own messages; it never writes user messages.)*
2. What does `add_generation_prompt=True` add? *(A final `<|assistant|>` so the model continues as the assistant.)*
3. What would happen if training JSON had spaces but runtime JSON did not? *(Token mismatch; tool calls get unreliable.)*

**Next:** [Chapter 07 — Synthetic data & the knowledge base](07-synthetic-data.md)
