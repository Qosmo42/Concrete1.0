# Chapter 05 — Raw Data & File Formats

**Goal:** know what data the model learns from, which file formats are supported, and how every file becomes a
"document".

```
 Where we are:  config ─► tokenizer ─► [DATA: raw files ─► documents] ─► model ─► training ─► …
```

## 5.1 Files

| file | role |
|---|---|
| [data/raw/blockchain_corpus.txt](../data/raw/blockchain_corpus.txt) | 34 paragraphs of prose about blockchains, Solidity, security, tooling |
| [data/raw/blockchain_qa.jsonl](../data/raw/blockchain_qa.jsonl) | 36 hand-written developer question → answer pairs |
| [data/raw/conversations.jsonl](../data/raw/conversations.jsonl) | 13 chats: greetings, identity, multi-turn, one full tool-call example |
| `data/generated/*.jsonl` | 5,691 generated chats (Chapter 07) |
| [minillm/data/formats.py](../minillm/data/formats.py) | loaders: file → list of documents |

## 5.2 Why three kinds of data?

```
  ┌─────────────────────┬──────────────────────────────┬──────────────────────────────┐
  │ PLAIN TEXT          │ QUESTION → ANSWER            │ CONVERSATIONS (+ tools)      │
  ├─────────────────────┼──────────────────────────────┼──────────────────────────────┤
  │ teaches LANGUAGE    │ teaches ANSWERING            │ teaches CHAT BEHAVIOUR       │
  │ and domain words    │ a user asks → assistant      │ roles, turns, when to call   │
  │                     │ replies                      │ a tool, how to use results   │
  ├─────────────────────┼──────────────────────────────┼──────────────────────────────┤
  │ "A smart contract   │ Q: How do I prevent          │ user: What courses…?         │
  │  is a program…"     │    reentrancy attacks?       │ assistant: <tool_call>…      │
  │                     │ A: Follow the checks…        │ tool: {"courses":[…]}        │
  │                     │                              │ assistant: We offer 4…       │
  └─────────────────────┴──────────────────────────────┴──────────────────────────────┘
   ≈ "pre-training"        ≈ "instruction tuning"         ≈ "chat / tool tuning"
```

Real LLMs go through these stages separately with billions of tokens. We mix all three into one small training
run.

## 5.3 One common shape: the "document"

Every loader returns a list of **documents**. Only two kinds exist:

```
  {"kind": "text", "text": "A blockchain is a list of records…"}

  {"kind": "chat", "messages": [
        {"role": "user",      "content": "How do I compile contracts with Hardhat?"},
        {"role": "assistant", "content": "Run npx hardhat compile. …"} ]}
```

The rest of the pipeline only ever sees these two shapes, which keeps everything after the loader simple.

## 5.4 Supported input formats → documents

```
  INPUT                                                   →  DOCUMENT
  ──────────────────────────────────────────────────────────────────────────────
  .txt / .md   paragraphs separated by a blank line       →  one "text" doc per paragraph

  .jsonl       {"text": "..."}                            →  text
  (one JSON    {"messages": [ {...}, {...} ]}             →  chat (validated)
   per line)   {"question": "...", "answer": "..."}       →  chat: user + assistant
               {"prompt": "...", "response": "..."}       →  chat: user + assistant
               {"instruction","input","output"}           →  chat (Alpaca style)

  .json        a list of any of the objects above         →  same as .jsonl
```

The format is picked from `config/default.json → data.sources[].format` (`text`, `jsonl`, `json` or `auto` =
use the file extension).

```python
def _row_to_doc(row):
    if "messages" in row:            → chat
    if "question" and "answer":      → chat [user, assistant]
    if "prompt"   and "response":    → chat
    if "instruction" and "output":   → chat
    if "text":                       → text
    else: raise ValueError("unrecognised record keys …")   # fail loudly, with file:line
```

## 5.5 Message format inside a chat

```
  {"role": "system",    "content": "…"}                                 optional instructions
  {"role": "user",      "content": "…"}
  {"role": "assistant", "content": "…"}                                 a normal reply
  {"role": "assistant", "tool_call": {"name": "...", "arguments": {}}}   a tool request
  {"role": "tool",      "name": "...", "content": { …result… }}         result from Python
```

`validate_messages()` (in `chat_format.py`) rejects unknown roles, a tool call without a `name`, or a message
without content, so a broken data file fails at load time, not in the middle of training.

## 5.6 Weights: up-sampling small sources

```
 config/default.json → data.sources
 ┌──────────────────────────────────────┬────────┬──────────────────────────────────┐
 │ path                                 │ weight │ effect                            │
 ├──────────────────────────────────────┼────────┼──────────────────────────────────┤
 │ data/raw/blockchain_corpus.txt       │   3    │ every paragraph appears 3×        │
 │ data/raw/blockchain_qa.jsonl         │   2    │ 2×                                │
 │ data/raw/conversations.jsonl         │   4    │ 4× (small but important)          │
 │ data/generated/qa_augmented.jsonl    │   1    │                                   │
 │ data/generated/tool_calls.jsonl      │   1    │ already 5,150 examples            │
 └──────────────────────────────────────┴────────┴──────────────────────────────────┘
```

Without weights, the 5,150 tool examples would drown out the 34 prose paragraphs.

## 5.7 Using your own domain

```
  1. put  data/raw/my_notes.txt  or  data/raw/my_faq.jsonl  ({"question","answer"} per line)
  2. add  {"path": "data/raw/my_faq.jsonl", "format": "jsonl", "weight": 3}  to data.sources
  3. python -m scripts.train --retrain-tokenizer        (new words → new merges)
```

---

### Try it
```bash
head -3 data/raw/blockchain_qa.jsonl
python - <<'EOF'
from pathlib import Path
from minillm.data import load_source
docs = load_source(Path("data/raw/blockchain_qa.jsonl"))
print(len(docs), docs[0])
EOF
pytest tests/test_dataset.py::test_formats -v
```

### Check yourself
1. What are the only two document kinds? *(`text` and `chat`.)*
2. A line has `{"q": "...", "a": "..."}`. What happens? *(ValueError naming the file and line.)*
3. Why does `conversations.jsonl` have weight 4? *(It is tiny but teaches identity and small talk.)*

**Next:** [Chapter 06 — The chat template & loss mask](06-chat-template.md)
