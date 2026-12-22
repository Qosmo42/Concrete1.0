# Chapter 14 — Tools & the Registry

**Goal:** understand what a "tool" is in this project, how arguments are validated, and why model output is
never executed as code.

```
 Where we are:  model writes JSON ─► agent parses ─► [REGISTRY: look up ─► validate ─► execute] ─► result
```

## 14.1 Files

| file | role |
|---|---|
| [minillm/tools/registry.py](../minillm/tools/registry.py) | `Tool`, `ToolParameter`, `ToolRegistry`, the 3 tool functions, `build_default_registry()` |
| [minillm/tools/knowledge.py](../minillm/tools/knowledge.py) | the data behind the tools |

## 14.2 What a tool is

```
   A tool = an ordinary Python function  +  a description of its parameters

   ┌──────────────────────────────┬────────────────────────┬───────────────────────────────────┐
   │ name                         │ parameters             │ returns                           │
   ├──────────────────────────────┼────────────────────────┼───────────────────────────────────┤
   │ get_courses                  │ (none)                 │ {"courses":[{title,level,price}…]}│
   │ calculate_price              │ price:    number 0–1e6 │ {original_price, discount_percent,│
   │                              │ discount: number 0–100 │  final_price, savings}            │
   │ get_blockchain_information   │ topic: string ≤ 60     │ {topic, summary}  or              │
   │                              │                        │ {topic, error:"unknown topic"}    │
   └──────────────────────────────┴────────────────────────┴───────────────────────────────────┘
```

```python
def calculate_price(price: float, discount: float) -> dict:
    final = round(price * (1 - discount / 100.0), 2)
    return {"original_price": round(float(price), 2), "discount_percent": round(float(discount), 2),
            "final_price": final, "savings": round(float(price) - final, 2)}
```

## 14.3 The registry: an allow-list

```
                         model output (UNTRUSTED TEXT)
                         {"name": "???", "arguments": {...}}
                                        │
                                        ▼
               ┌─────────────────── ToolRegistry ───────────────────┐
               │   "get_courses"                 → get_courses()     │
               │   "calculate_price"             → calculate_price() │
               │   "get_blockchain_information"  → get_blockchain_…()│
               │   anything else                 → REJECTED          │
               └────────────────────────────────────────────────────┘
```

```python
tool = self._tools.get(name)       # a dictionary lookup, nothing more
if tool is None: raise ToolValidationError([f"Unknown tool '{name}'. Allowed tools: [...]"])
```

**Never:** `eval(model_output)`, `exec(...)`, `getattr(module, name)`, `subprocess`. A model can be tricked or
simply wrong. Treat its output like input from a stranger on the internet.

## 14.4 Validation: every rule, every error

```
  validate_arguments("calculate_price", {"price": "100", "discount": 150, "evil": "rm -rf /"})

   rule                                   check                       result
   ────────────────────────────────────   ─────────────────────────   ─────────────────────────────
   arguments must be a JSON object        isinstance(dict)            ✔
   no unexpected arguments                {"evil"} not allowed        ✘ "Unexpected argument 'evil'"
   required arguments present             price ✔ discount ✔          ✔
   type: number                           "100" is a str              ✘ "'price' must be a number"
   bool is NOT a number                   True rejected explicitly    (Python: True == 1!)
   range                                  150 > 100                   ✘ "'discount' must be <= 100"
   strings: non-empty, max length         topic ≤ 60 chars            –

   → raises ToolValidationError(errors=[…all three…])
```

All errors are collected, not just the first one, so the UI can show everything that is wrong at once.

## 14.5 Execution is sandboxed from crashes

```python
def execute(self, name, arguments):
    clean = self.validate_arguments(name, arguments)   # never skip validation
    try:
        return tool.function(**clean)
    except Exception as exc:
        return {"error": f"tool execution failed: {exc}"}   # a broken tool must not crash the chat
```

## 14.6 Schemas for humans and UIs

`Tool.schema()` produces a JSON-schema-like description, served by `GET /model-info` and shown in the web app:

```json
{ "name": "calculate_price",
  "description": "Apply a percentage discount to a price.",
  "parameters": { "type": "object",
                  "properties": { "price":    {"type":"number","description":"Original price","minimum":0,"maximum":1000000},
                                  "discount": {"type":"number","description":"Discount in percent","minimum":0,"maximum":100} },
                  "required": ["price", "discount"] } }
```

**Important difference from big LLM APIs:** OpenAI/Anthropic models read the schema in the prompt and follow it.
Our tiny model **never sees the schema**. It learned the tools purely from 5,150 training examples. The schema
here only drives validation and the UI.

## 14.7 Topic normalisation

```
  "PoS"  → lower/strip → "pos"  → TOPIC_ALIASES → "proof of stake"  → found ✔
  "NFTs" →               "nfts" →                 "nft"             → found ✔
  "cooking" →            "cooking"                                   → {"error": "unknown topic"}
```

The model just copies the user's wording. The tool does the cleaning, which is cheap, exact and easy to test.

## 14.8 Adding a tool (recipe)

```
  1. write the function            def get_gas_price() -> dict: return {"gwei": 21}
  2. register it                   reg.register(Tool("get_gas_price", "Current gas price.", get_gas_price))
  3. teach the model               add gen_gas() to data/synthetic.py (user asks → tool_call → result → answer)
  4. retrain                       python -m scripts.train --regenerate-data --retrain-tokenizer
  5. test                          add a case to tests/test_tools.py
```

Without step 3 the model will never call the new tool. **Calling is learned. Executing is coded.**

---

### Try it
```bash
python - <<'EOF'
from minillm.tools import build_default_registry, ToolValidationError
r = build_default_registry()
print(r.execute("calculate_price", {"price": 150, "discount": 20}))
print(r.execute("get_blockchain_information", {"topic": "PoS"}))
for bad in [("calculate_price", {"price": "100", "discount": 150, "evil": 1}), ("os.system", {})]:
    try: r.execute(*bad)
    except ToolValidationError as e: print("rejected:", e.errors)
EOF
pytest tests/test_tools.py -v
```

### Check yourself
1. Why reject `True` as a number? *(In Python `True == 1`; the model writing `true` is a mistake, not a price.)*
2. Does the model read the tool schema? *(No. It learned the tools from training examples.)*
3. What stops the model from running `os.system`? *(Only names in the registry dictionary can run.)*

**Next:** [Chapter 15 — The agent loop](15-agent-loop.md)
