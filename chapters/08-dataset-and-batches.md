# Chapter 08 — From Documents to Training Batches

**Goal:** follow the data from documents to the exact `(x, y)` tensors the model trains on.

```
 Where we are:  documents ─► [SPLIT ─► TOKENISE ─► PACK ─► SAVE ─► SAMPLE BATCHES] ─► model
```

## 8.1 Files

| file | role |
|---|---|
| [minillm/data/prepare.py](../minillm/data/prepare.py) | documents → `data/processed/train.pt`, `val.pt`, `meta.json` |
| [minillm/data/dataset.py](../minillm/data/dataset.py) | `TokenStream`: random `(x, y)` windows |
| [scripts/prepare_data.py](../scripts/prepare_data.py) | `python -m scripts.prepare_data` |

## 8.2 The whole pipeline

```
  collect_documents()        5,917 documents (with weights applied)
          │
          ▼
  de-duplicate               3,569 unique documents     (weights made copies)
          │
          ▼
  shuffle (seed 1337) and split BY DOCUMENT
          ├──────────────────────────────┐
          ▼ 90 %                         ▼ 10 %
     TRAIN 3,213 unique             VAL 356 unique
     (copies restored → 5,283)      (no copies)
          │                              │
          ▼ tokenise each doc            ▼
     ids + mask                      ids + mask
          │ concatenate                  │
          ▼                              ▼
  train.pt  584,761 tokens          val.pt  39,255 tokens
            277,936 targets                 18,977 targets
```

### Why split by *document*, not by token?

```
  BY TOKEN (wrong)                                BY DOCUMENT (ours)
  "…the checks effects | interactions pattern…"   whole paragraph goes to ONE side
        train ▲             ▲ val
  val contains the second half of a sentence      val text is truly unseen
  the model saw → validation loss is too optimistic → validation loss is honest
```

We also de-duplicate **before** splitting. Otherwise one copy of a document could land in train and another in
validation.

## 8.3 Tokenising a document

```
  text doc  →  [<|bos|>]  + encode(text, allow_special=False) + [<|eos|>]
               mask: [0]  +  1 1 1 1 … 1                     +  [1]

  chat doc  →  encode_segments(render_conversation(messages))   (Chapter 06)
               mask: 1 only on assistant tokens
```

## 8.4 Packing: one long stream, no padding

```
  doc A                doc B             doc C
  [bos … eos]          [bos … eos]       [bos … eos]
        └──────────┬──────────┘──────────┘
                   ▼
  train.pt["ids"]  = [1, 4, 492, … 2, 1, 4, 87, … 2, 1, …]       int32,  584,761 values
  train.pt["mask"] = [0, 0, 0,   … 0, 0, 0, 0,  … 0, 0, …]       bool,   584,761 values
```

The other option is padding every document to 256 tokens. That wastes compute on `<|pad|>`, since most
of our documents are 60–200 tokens. With packing every token in a batch is real data; `<|bos|>`/`<|eos|>` mark
the borders.

`meta.json` records the statistics. **Longest document: 212 tokens**, so every conversation fits in the
256-token context window.

## 8.5 Sampling a batch: next-token prediction

```python
x, y = train_data.get_batch(batch_size=32, block_size=256, device)
```

```
 stream:   … 37  12  88  41  9  250  …                     (the long token stream)
                │
   pick random start s;  take 257 tokens  window = ids[s : s+257]
                │
   x = window[ 0 : 256 ]       ┌────┬────┬────┬────┬─────┐
                               │ 37 │ 12 │ 88 │ 41 │ …   │   input
                               └────┴────┴────┴────┴─────┘
   y = window[ 1 : 257 ]       ┌────┬────┬────┬────┬─────┐
                               │ 12 │ 88 │ 41 │  9 │ …   │   target = the NEXT token
                               └────┴────┴────┴────┴─────┘
   where mask[window[1:]] is 0  →  y = -100   ("ignore me" for the loss)
```

One window gives **256 training examples at once**: at position *t* the model sees `x[0..t]` and must predict
`y[t]`. The causal mask in attention (Chapter 10) makes sure position *t* can't look ahead.

```
   shapes:    x  (32, 256)  int64        y  (32, 256)  int64, with -100 where masked
   per step:  32 × 256 = 8,192 tokens
```

## 8.6 Vectorised indexing (how it is fast)

```python
starts  = torch.randint(0, N - 257, (32,))          # 32 random start positions
offsets = torch.arange(257)                          # 0 … 256
idx     = starts[:, None] + offsets[None, :]         # (32, 257) matrix of positions
window  = self.ids[idx]                              # one gather: no Python loop
```

## 8.7 Train vs. validation batches

```
   train batches:  a running random generator → new windows every step
   val batches:    torch.Generator().manual_seed(1234) every evaluation
                   → the SAME windows each time → losses are comparable over time
```

---

### Try it
```bash
python -m scripts.prepare_data           # prints meta.json
python - <<'EOF'
import torch
from minillm.data import TokenStream
from minillm.tokenizer import BPETokenizer
t = BPETokenizer.load("checkpoints/tokenizer.json")
s = TokenStream.load("data/processed/train.pt")
x, y = s.get_batch(1, 24, torch.device("cpu"))
print("x:", [t.token_to_str(i) for i in x[0]])
print("y:", [t.token_to_str(i) if i >= 0 else "·IGNORED·" for i in y[0]])
EOF
pytest tests/test_dataset.py -v
```

### Check yourself
1. Why de-duplicate before splitting? *(So copies of one document can't end up on both sides.)*
2. How many training examples does one 256-token window contain? *(256: one per position.)*
3. What does `-100` mean in `y`? *(`cross_entropy` ignores that position.)*

**Next:** [Chapter 09 — Model I: embeddings & tensor shapes](09-model-embeddings.md)
