# Chapter 07 — Synthetic Data & the Knowledge Base

**Goal:** understand why and how we *generate* thousands of training conversations, and why tool results in the
data are always real.

```
 Where we are:  … tools (pure functions) ─► [SYNTHETIC GENERATOR] ─► data/generated/*.jsonl ─► documents ─► …
```

## 7.1 Files

| file | role |
|---|---|
| [minillm/data/synthetic.py](../minillm/data/synthetic.py) | templates + generators → `data/generated/` |
| [minillm/tools/knowledge.py](../minillm/tools/knowledge.py) | the data the tools serve: 4 courses, 18 blockchain topics, aliases |
| [scripts/generate_data.py](../scripts/generate_data.py) | `python -m scripts.generate_data` |

## 7.2 Why generate data?

```
   A model only learns behaviour it has seen MANY times.

   hand-written tool examples:   ~1        → the model never learns the format
   generated tool examples:      5,150     → the model writes perfect JSON tool calls
```

Writing 5,000 conversations by hand is impossible. Templates + randomness write them in under a second.

## 7.3 How one example is generated

```
  gen_price(rng)
  ──────────────
   1. pick numbers        p = 150          d = 20               (random)
   2. pick a template     "What is {d}% off ${p}?"              (12 templates)
   3. fill it             "What is 20% off $150?"
   4. RUN THE REAL TOOL   calculate_price(price=150, discount=20)
                          → {"original_price":150.0,"discount_percent":20.0,"final_price":120.0,"savings":30.0}
   5. answer template     "With a {d}% discount the price drops from {orig} to {final}. You save {savings}."
                          (numbers copied from the REAL result, written exactly as in the JSON)
   6. assemble 4 messages:
        user ─► assistant(tool_call) ─► tool(result) ─► assistant(answer)
```

**Key design rule:** step 4 calls the same `calculate_price()` the app runs later. The training data can never
disagree with what the application will actually return.

## 7.4 The five behaviours we generate

```
 ┌──────────────┬───────┬────────────────────────────────────────┬──────────────────────────────────────┐
 │ generator    │ count │ user says                              │ assistant does                       │
 ├──────────────┼───────┼────────────────────────────────────────┼──────────────────────────────────────┤
 │ gen_price    │ 2,500 │ "Calculate 15% off 80 dollars."        │ calculate_price → answer with numbers│
 │ gen_info     │ 1,500 │ "Explain proof of stake."              │ get_blockchain_information → summary │
 │ gen_courses  │   400 │ "Which courses are available?"         │ get_courses → list of 4 courses      │
 │ gen_chain    │   600 │ "How much is Smart Contract Security   │ get_courses → calculate_price(199,25)│
 │              │       │  with a 25% discount?"                 │ → answer   (TWO tool calls)          │
 │ gen_unknown  │   150 │ "Tell me about Kubernetes."            │ tool → {"error":"unknown topic"} →   │
 │              │       │                                        │ "Sorry, I could not find …"          │
 ├──────────────┼───────┼────────────────────────────────────────┼──────────────────────────────────────┤
 │ total        │ 5,150 │  → data/generated/tool_calls.jsonl                                            │
 └──────────────┴───────┴───────────────────────────────────────────────────────────────────────────────┘

 ┌──────────────┬───────┬────────────────────────────────────────┬──────────────────────────────────────┐
 │ gen_qa       │   432 │ 36 QA pairs × 12 paraphrases           │ answers directly (no tool)           │
 │ greetings    │    60 │ "Hi there", "Good morning" …           │ fixed greeting                       │
 │ multi-turn   │    49 │ two conversations glued together       │ teaches "earlier turns = context"    │
 ├──────────────┼───────┼────────────────────────────────────────┴──────────────────────────────────────┤
 │ total        │   541 │  → data/generated/qa_augmented.jsonl                                          │
 └──────────────┴───────┴───────────────────────────────────────────────────────────────────────────────┘
```

## 7.5 Variety: what is randomised

```
  numbers       price: 55% small ints (5–999), 30% big ints (100–5000), 15% with cents (49.99)
                discount: common values (10, 20, 25, 50 …) or any 1–95
  phrasing      12 price templates · 10 info templates · 10 course templates · 5 chain templates
                10 QA paraphrase patterns ("Quick question: …", lower-case, no "?", …)
  topic forms   "proof of stake" / "PoS",  "NFTs" / "an NFT",  "the Ethereum Virtual Machine" / "EVM"
                (the tool normalises these with TOPIC_ALIASES)
```

**Why variety matters:** if every price were 150, the model would memorise "150" instead of learning to *copy
the number from the question*. Random numbers force it to learn the copying skill. That is why it later handled
`$1299` and `49.99`, which were never in its training data.

**Where variety runs out:** our templates never say "bucks" or "laptop". With those words, the model
miscopied 800 as 860 (Chapter 20). The fix is more templates.

## 7.6 The knowledge base

```python
COURSES = [ {"id":"sol-101", "title":"Solidity Fundamentals",        "level":"beginner",     "price":99},
            {"id":"dapp-201","title":"Building dApps with Web3.js",  "level":"intermediate", "price":149},
            {"id":"sec-301", "title":"Smart Contract Security",      "level":"advanced",     "price":199},
            {"id":"defi-401","title":"DeFi Protocol Engineering",    "level":"advanced",     "price":249} ]

BLOCKCHAIN_TOPICS = { "blockchain": "...", "bitcoin": "...", "ethereum": "...", "gas": "...",
                      "proof of stake": "...", ... }        # 18 topics, ONE sentence each
TOPIC_ALIASES     = { "pos": "proof of stake", "erc-20": "erc20", "nfts": "nft", ... }
```

Summaries are deliberately **one sentence**: a 4.6M-parameter model has to reproduce them after reading the tool
result.

## 7.7 Determinism

```python
rng = random.Random(cfg.synthetic.seed)    # seed = 7
```

Same seed → byte-identical files every run, so every student gets the same data and comparable results.

## 7.8 Direct answer or tool? How the model decides

The model is never told a rule. It learns the split from the data:

```
   "What is gas?"                          seen 1,500× with a tool call   → calls get_blockchain_information
   "What is a reentrancy attack?"          seen ~36× with a direct answer → answers directly
   "What is the capital of France?"        NEVER seen                      → guesses a familiar pattern
                                                                              (it invented a tool chain!)
```

That last line shows "hallucination" in miniature: **outside its training distribution a model still produces
fluent output, just not correct output.**

---

### Try it
```bash
python -m scripts.generate_data
head -c 700 data/generated/tool_calls.jsonl; echo
python -c "import json; [print(json.loads(l)['messages'][0]['content']) for l in open('data/generated/tool_calls.jsonl').readlines()[:10]]"
```

### Check yourself
1. Why does the generator call the real `calculate_price()`? *(Training data then always matches runtime results.)*
2. Why are prices random rather than fixed? *(To force learning of number copying instead of memorisation.)*
3. Why did "capital of France" trigger a tool chain? *(Out-of-distribution input; the model falls back to a familiar pattern.)*

**Next:** [Chapter 08 — From documents to training batches](08-dataset-and-batches.md)
