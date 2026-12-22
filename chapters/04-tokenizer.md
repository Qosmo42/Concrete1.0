# Chapter 04 — The Tokenizer

**Goal:** understand how text becomes numbers and back, and how BPE builds its vocabulary from our data.

```
 Where we are:  config ─► [TOKENIZER] ─► data ─► model ─► training ─► inference ─► tools ─► api ─► ui
```

## 4.1 File

| file | role |
|---|---|
| [minillm/tokenizer/bpe.py](../minillm/tokenizer/bpe.py) | `BPETokenizer`: train, encode, decode, save, load |
| `artifacts/tokenizer.json` | the trained tokenizer (generated) |
| `checkpoints/tokenizer.json` | copy saved next to the model, so weights and tokenizer always match |

## 4.2 Why we need it

```
  "What is 20% off $150?"                         a neural network only understands numbers
           │ encode
           ▼
  [492, 320, 362, 57, 46, 436, 408, 58, 62, 57, 72]
           │ decode
           ▼
  "What is 20% off $150?"                         must give back EXACTLY the same text
```

Three possible designs:

```
  CHARACTER-LEVEL               WORD-LEVEL                     SUBWORD (BPE) ◄── we use this
  "cat" → c a t                 "cat" → cat                    "cat" → cat
  tiny vocab (~100)             huge vocab (100k+)             medium vocab (2,599)
  very long sequences           unknown words break it         common words = 1 token,
                                ("Kubernetes"?)                rare words = pieces, never unknown
```

## 4.3 The ID layout of our vocabulary

```
  ID     0 ─────────── 8 │ 9 ─────────────────── 264 │ 265 ─────────────────────── 2598
         special tokens  │ the 256 raw bytes         │ 2,334 learned merges
         <|pad|>  = 0    │ byte 0x00 → 9             │ 265 = '":'   (first merge)
         <|bos|>  = 1    │ ' ' (32)  → 41            │ 266 = 'in'
         <|eos|>  = 2    │ '0' (48)  → 57            │ 267 = 'nt'
         <|system|>=3    │ '%' (37)  → 46            │  …
         <|user|> = 4    │ 'A' (65)  → 74            │ ' blockchain', ' reentrancy',
         <|assistant|>=5 │  …                        │ ' backpropagation', …
         <|tool_call|>=6 │ byte b    → b + 9         │
         <|tool|> = 7    │                           │
         <|end|>  = 8    │                           │
```

**Why 256 bytes as the base?** Every possible text (any language, emoji, code) is a sequence of UTF-8 bytes.
With all 256 bytes in the vocabulary, **no input can ever be "unknown"**. In the worst case it is spelled
byte by byte.

## 4.4 Step 1 of training: pre-tokenisation

Before merging, text is cut into chunks with a regular expression. **Merges never cross chunk borders.**

```
  PRETOKENIZE_PATTERN =  's|'t|…  |  ' ?[A-Za-z]+'  |  ' ?[0-9]'  |  ' ?[^\sA-Za-z0-9]+'  |  whitespace
                         contractions   words          ONE digit     punctuation runs

  "What is 20% off $150?"
     ↓
  ["What", " is", " 2", "0", "%", " off", " $", "1", "5", "0", "?"]
```

Two design choices to notice:
* The **leading space belongs to the word** (`" is"`), so "is" at the start and " is" in the middle are different
  tokens. The model always knows where words begin.
* **Digits are kept single.** `150` is always `1`,`5`,`0`. The model can then *copy* any price digit by digit
  into a tool call, including numbers it never saw during training (1299, 49.99).

## 4.5 Step 2 of training: merge the most frequent pair

```
  Corpus chunks (with counts):     " low"×5   " lower"×2   " lowest"×1

  Round 1: count adjacent pairs    (" ","l")=8  ("l","o")=8  ("o","w")=8  ("w","e")=3 …
           merge the top pair      " " + "l"  → " l"      (new ID 265)
  Round 2:                         (" l","o")=8 → " lo"  (266)
  Round 3:                         (" lo","w")=8 → " low" (267)
  Round 4:                         (" low","e")=3 → " lowe" (268)
  …stop when the vocabulary is full OR the best pair appears < min_frequency (2) times
```

In our real run, the first merges were JSON pieces (the tool-call data is very repetitive), and the last ones
were rarer words:

```
  first merges:  '":'  'in'  'nt'  'ce'  ',"'  'ri'  'ou'  'rice'  'price'  '{"'  ' a'  '":"'
  late merges:   ' combine'  ' signature'  ' financial'  ' timestamp'  ' multiplied'  ' Keccak'
  longest:       ' cryptocurrency'  ' implementation'  ' mathematically'  ' backpropagation'
```

**Result: 2,334 merges in 0.3 seconds.** We asked for 4,096, but after 2,334 merges no pair appeared at least
twice. The data simply doesn't contain more repeated patterns. **More data → bigger vocabulary.**

### The speed trick in `train()`

```
  naive:   for every merge, rescan the whole corpus            → slow
  ours:    • count only UNIQUE chunks, with their frequency   (" the" ×4,000 → stored once)
           • keep an index  pair → {chunks that contain it}
           • on a merge, update counts ONLY in those chunks
```

## 4.6 Encoding (after training)

For each chunk, repeatedly apply the **earliest-learned** merge that fits:

```
  chunk " price"   bytes:  ' ' p r i c e
                           look up every adjacent pair's rank, apply the lowest one
                           ' ' p r i c e  →  ' ' p [ri] c e  →  ' ' p [ri][ce]  →  …  →  [' price']
```

Results are cached per chunk (`self._cache`), so " price" is only worked out once.

**Special tokens** are handled *before* the regex: the text is split on the exact strings `<|user|>`, `<|end|>` …
and those parts become their fixed IDs (4, 8 …).

```
  encode("<|user|>hi<|end|>")                    →  [4, …ids for "hi"…, 8]
  encode("<|user|>", allow_special=False)       →  bytes of "<", "|", "user", "|", ">"   (just text)
```

`allow_special=False` is used for plain training text, so a document that *mentions* "<|user|>" can't inject
fake structure.

## 4.7 Decoding

```
  IDs  [492, 320]  →  vocab[492] = b"What",  vocab[320] = b" is"  →  b"What is"  →  utf-8 decode  →  "What is"
```

Invalid byte sequences (possible when a single emoji is split across tokens and you decode just one) are
replaced with `�` instead of crashing.

## 4.8 Saving

```json
{ "type": "byte-level-bpe", "version": 1,
  "pattern": "'(?:s|t|re|ve|m|ll|d)| ?[A-Za-z]+| ?[0-9]| …",
  "special_tokens": ["<|pad|>", "<|bos|>", …],
  "merges": [[43, 67], [114, 119], [119, 125], …] }
```

The first merge `[43, 67]` is byte `"` (34 + 9 = 43) followed by byte `:` (58 + 9 = 67), i.e. the token `":`.
It's ID 265.

Only the **merge list** is stored. The whole vocabulary can be rebuilt from it (`_rebuild()`), so the file is
just 29 KB.

---

### Try it
```bash
python -m scripts.train_tokenizer
python - <<'EOF'
from minillm.tokenizer import BPETokenizer
t = BPETokenizer.load("checkpoints/tokenizer.json")
for s in ["blockchain", "Kubernetes", "What is 20% off $150?", "🚀"]:
    ids = t.encode(s); print(s, ids, [t.token_to_str(i) for i in ids])
EOF
pytest tests/test_tokenizer.py -v
```

Real output worth looking at:

```
  Kubernetes   [2030]                  ['Kubernetes']        one token: it appears in our "unknown topic" examples
  🚀           [249, 168, 163, 137]    ['�', '�', '�', '�']   never seen: byte fallback, 4 UTF-8 bytes = 4 tokens.
                                                              Each byte alone isn't valid UTF-8, so it prints as �,
                                                              but decode() of all four gives back 🚀
```

### Check yourself
1. Why can't our tokenizer meet an "unknown word"? *(All 256 bytes are in the vocabulary.)*
2. Why are digits single tokens? *(So the model can copy any number digit by digit.)*
3. Why did we get 2,599 tokens instead of 4,096? *(No pair appeared ≥ 2 times after 2,334 merges.)*
4. Why is a copy of the tokenizer saved in `checkpoints/`? *(Weights are tied to exact token IDs; a different tokenizer would scramble them.)*

**Next:** [Chapter 05 — Raw data & file formats](05-raw-data-and-formats.md)
