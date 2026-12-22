# Chapter 15 — The Agent Loop (Function Calling)

**Goal:** see exactly how model generation and application code take turns to answer a question with tools,
including multi-step chains and every failure path.

```
 Where we are:  api ─► [AGENT: render ─► generate ─► detect ─► parse ─► validate ─► execute ─► inject ─► loop]
```

## 15.1 File

| file | role |
|---|---|
| [minillm/tools/agent.py](../minillm/tools/agent.py) | `parse_tool_call()`, `AgentSettings`, `ChatAgent.run()` (streaming events), `ChatAgent.chat()` (collected) |

## 15.2 The core idea

```
   FUNCTION CALLING = LEARNED STRUCTURED OUTPUT  +  APPLICATION-SIDE EXECUTION

   ┌───────────── the model (learned) ─────────────┐   ┌──────── the app (coded) ────────┐
   │ • decide a tool is needed                     │   │ • detect <|tool_call|>          │
   │ • write <|tool_call|>{"name":…,"arguments":…} │   │ • parse JSON                    │
   │ • copy numbers / topics from the question     │   │ • validate against the registry │
   │ • read <|tool|> results and write the answer  │   │ • run the Python function       │
   └───────────────────────────────────────────────┘   │ • paste the result back         │
                                                       └─────────────────────────────────┘
```

## 15.3 The loop

```
              messages from the user
                       │
          ┌────────────▼────────────┐
          │ render prompt           │  chat template + <|assistant|>
          │ (drop oldest messages   │  if > 256 − reserve tokens
          │  if too long)           │
          └────────────┬────────────┘
                       ▼
          ┌─────────────────────────┐
          │ generate until <|end|>  │ ── yields "token" events
          └────────────┬────────────┘
                       ▼
          first token == <|tool_call|> ?
             │ no                    │ yes
             ▼                       ▼
      ┌─────────────┐         tool rounds ≥ 3? ── yes ─► error "limit" ─► stop
      │ FINAL ANSWER│                │ no
      └─────────────┘                ▼
                              parse_tool_call(json) ── fails ─► error "parse" ─► stop
                                     ▼
                              registry.validate_arguments ── fails ─► error "validation" ─► stop
                                     ▼
                              registry.execute ─► "tool_result" event
                                     ▼
                              append to conversation:
                                assistant: tool_call {name, args}
                                tool:      result
                                     │
                                     └──────────► back to "render prompt"
```

## 15.4 A real two-tool chain

`"How much does Smart Contract Security cost with a 25% discount?"`

```
 ROUND 1  prompt:  <|bos|><|user|>How much does Smart Contract Security cost with a 25% discount?<|end|><|assistant|>
          model:   <|tool_call|>{"name":"get_courses","arguments":{}}<|end|>
          app:     get_courses() → {"courses":[…,{"title":"Smart Contract Security","level":"advanced","price":199},…]}

 ROUND 2  prompt:  … <|assistant|><|tool_call|>{…get_courses…}<|end|><|tool|>{"courses":[…]}<|end|><|assistant|>
          model:   <|tool_call|>{"name":"calculate_price","arguments":{"price":199,"discount":25}}<|end|>
          app:     calculate_price(199, 25) → {"original_price":199.0,…,"final_price":149.25,"savings":49.75}

 ROUND 3  prompt:  … <|tool|>{"original_price":199.0,…}<|end|><|assistant|>
          model:   Smart Contract Security normally costs 199.0. With a 25.0% discount you pay 149.25
                   and save 49.75.<|end|>                                              ← final answer
```

The model found **199** by reading the course list in round 1. The arithmetic came from Python.

## 15.5 Parsing: strict but helpful

```python
obj, end = json.JSONDecoder().raw_decode(text)      # parse the first JSON value
if text[end:].strip(): raise ToolCallParseError("unexpected text after the JSON object")
must be a dict · "name" must be a non-empty string · "arguments" must be a dict (default {})
```

```
  '{"name":"calculate_price","arguments":{"price":150,"discount":20}}'   ✔
  '{"name": "x"'                                                          ✘ not valid JSON
  '["list"]'                                                              ✘ must be an object
  '{"arguments":{}}'                                                      ✘ needs a name
  '{"name":"a"} extra'                                                    ✘ trailing text
```

On failure we **stop and report**. We do not ask the model to retry, because it never saw error messages during
training and wouldn't know what to do with one.

## 15.6 Events: everything is observable

`run()` is a generator of small dictionaries. The API streams them, the UI draws them, and the CLI prints them:

```
 {"type":"phase_start","phase":0,"prompt_tokens":15}
 {"type":"token","phase":0,"id":6,"text":"<|tool_call|>","prob":1.0}
 {"type":"token","phase":0,"id":…,"text":"{\"","prob":1.0}
 …
 {"type":"tool_call","raw":"{…}","name":"calculate_price","arguments":{"price":150,"discount":20},"valid":true}
 {"type":"tool_result","name":"calculate_price","result":{"final_price":120.0,…}}
 {"type":"phase_start","phase":1,"prompt_tokens":…}
 {"type":"token","phase":1,…}  …
 {"type":"final","content":"With a 20.0% discount the price drops from 150.0 to 120.0. You save 30.0."}
```

```
   ChatAgent.run()  ── generator ──┬──► api /chat/stream     (each event = one NDJSON line)
                                   ├──► ChatAgent.chat()     (collect → reply + steps + tokens) ──► api /chat
                                   └──► scripts/chat.py      (pretty print)
```

One implementation, three consumers.

## 15.7 Settings

```python
@dataclass
class AgentSettings(GenerationSettings):    # inherits max_new_tokens, temperature, top_k, seed
    use_tools: bool = True                  # False: show the tool call but do NOT execute it
    max_tool_rounds: int = 3                # stops endless tool loops
```

With `use_tools=False` the model **still writes the tool call**. That proves calling is learned behaviour and
executing is a separate application decision.

## 15.8 History handling

```
  frontend sends:  user / assistant(final text) / user / …      (tool traces are NOT sent back)
  agent keeps:     tool calls + results only inside the current answer
  too long?        drop the oldest message, keep at least the last user message
```

---

### Try it
```bash
python -m scripts.chat --temperature 0 --prompt "How much does Smart Contract Security cost with a 25% discount?"
python -m scripts.chat --temperature 0 --no-tools --prompt "What is 20% off \$150?"
python -m scripts.chat --temperature 0 --prompt "Tell me about Kubernetes."
pytest tests/test_tools.py tests/test_inference.py::test_agent_always_finishes -v
```

### Check yourself
1. How does the app know the model wants a tool? *(The first generated token is `<|tool_call|>`.)*
2. Why can the model chain `get_courses` → `calculate_price`? *(It saw 600 chain examples; the first result is in its prompt for the second call.)*
3. Why don't we feed validation errors back to the model? *(It was never trained on them; we stop and report instead.)*

**Next:** [Chapter 16 — The backend API](16-backend-api.md)
