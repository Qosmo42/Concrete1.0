# Chapter 16 — The Backend API

**Goal:** understand how the model is served over HTTP: endpoints, validation, background training, streaming
and thread safety.

```
 Where we are:  browser ─HTTP─► [API: FastAPI ─► agent / trainer] ─► model
```

## 16.1 Files

| file | role |
|---|---|
| [api/main.py](../api/main.py) | the FastAPI `app`: endpoints, CORS, startup |
| [api/schemas.py](../api/schemas.py) | Pydantic models: what a valid request looks like |
| [api/state.py](../api/state.py) | `ModelHolder` (loaded model + lock) and `TrainingManager` (background thread) |

## 16.2 The endpoints

```
  method  path               does                                         returns
  ──────  ─────────────────  ───────────────────────────────────────────  ─────────────────────────────────
  GET     /health            liveness check                               {status, model_loaded, training}
  GET     /model-info        architecture, params, tokenizer, tools       {loaded, config, num_parameters, …}
  POST    /chat              full agent run                               {reply, steps, generations, usage}
  POST    /chat/stream       same, streamed live                          NDJSON events (one per line)
  POST    /train             start background training                    202 + initial status   (409 if busy)
  POST    /train/stop        ask training to stop                         {stopping: true}       (409 if idle)
  GET     /training-status   progress + loss history                      {state, step, losses, history, …}
  GET     /docs              auto-generated interactive docs (FastAPI)
```

## 16.3 Startup

```
   uvicorn api.main:app --port 8000
        │
        ▼
   lifespan()  ──► holder.load()
                     ├─ checkpoints/best.pt exists → load on CPU → "[api] model loaded from …"
                     └─ missing → remember the reason; /chat returns 503 until you train
        ▼
   serving requests
```

`uvicorn api.main:app` means "in the module `api/main.py`, run the object named `app`". It must be started from
the project root with the virtual environment active. Otherwise you get "command not found" or an import error.

## 16.4 Validation with Pydantic

Every request body is checked **before** our code runs:

```python
class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=50)
    temperature: float = Field(0.3, ge=0.0, le=2.0)
    top_k: Optional[int] = Field(20, ge=1, le=1000)
    max_new_tokens: int = Field(160, ge=1, le=512)
    use_tools: bool = True
    @field_validator("messages")             # last message must be from the user
```

```
  request                                                      response
  {"messages": []}                                          →  422  "List should have at least 1 item"
  {"messages":[{"role":"assistant","content":"hi"}]}        →  422  "the last message must come from the user"
  {"messages":[…], "temperature": 9}                        →  422  "less than or equal to 2"
  {"model": {"n_embd": 100, "n_head": 3}}  (to /train)      →  422  "n_embd must be divisible by n_head"
  valid chat, but no model trained yet                      →  503  "No trained model is loaded…"
  /train while training                                     →  409  "A training run is already in progress"
```

Status codes tell the client *what kind* of problem it is: **422** = your input is wrong, **409** = wrong
moment, **503** = server not ready.

`TrainRequest.warmup_steps` defaults to `min(100, max_steps // 10)`, so `{"max_steps": 20}` is valid.

## 16.5 Background training

Training takes minutes; an HTTP request must answer in milliseconds. So `/train` starts a **thread** and returns
immediately:

```
  POST /train ──► TrainingManager.start()
                    │  lock; refuse if a run is alive (409)
                    │  build config from the request
                    ├──► Thread(worker) ─────────────────────────────────────────┐
                    ▼                                                            │
                 202 {"state":"preparing", …}                                     │
                                                                                 ▼
                                        run_pipeline(cfg, callback=_callback, stop_event)
                                           │ callback({"event":"step", …})   → status["step"], history
                                           │ callback({"event":"eval", …})   → status["val_loss"], eval_history
                                           ▼
                                        finished → status "completed" → holder.load()  (hot-reload new model)

  GET /training-status ──► snapshot() (copy under the lock)  ◄── the UI polls this every 1.5 s
  POST /train/stop     ──► stop_event.set()  → the loop exits at the next step
```

```
  state machine:   idle ──► preparing ──► training ──► completed
                                  │            ├─────► stopped
                                  └────────────┴─────► failed (error message kept)
```

## 16.6 Thread safety

Several things can happen at once: a chat, a status poll, a training thread.

```
  ModelHolder.generation_lock   one generation at a time; swapping in a new model also takes the lock
  TrainingManager._lock         status updates (training thread) vs. reads (/training-status)
```

FastAPI runs normal `def` endpoints in a thread pool, which is why these locks are needed.

## 16.7 Streaming with NDJSON

```python
@app.post("/chat/stream")
def chat_stream(req):
    def events():
        with holder.generation_lock:
            for event in agent.run(messages, settings):
                yield json.dumps(event) + "\n"          # one JSON object per line
        yield json.dumps({"type": "done"}) + "\n"
    return StreamingResponse(events(), media_type="application/x-ndjson")
```

```
   server ──{"type":"phase_start",…}\n──{"type":"token",…}\n──{"type":"token",…}\n── … ──{"type":"done"}\n──► browser
           each line is sent as soon as the model produces the token
```

NDJSON (newline-delimited JSON) is simpler than WebSockets: plain HTTP, and any client can read it line by
line. If the browser disconnects, the generator is closed and the lock is released automatically.

## 16.8 CORS

```
   browser page at  http://localhost:3000   calls   http://localhost:8000
   different port = different "origin" → the browser blocks it unless the API allows it:

   app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"])
   (override with env MINILLM_CORS_ORIGINS)
```

---

### Try it
```bash
uvicorn api.main:app --port 8000          # terminal 1
open http://localhost:8000/docs           # try every endpoint in the browser
curl -s localhost:8000/health
curl -s localhost:8000/chat -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"user","content":"What is 15% off $80?"}],"temperature":0}' | python -m json.tool
curl -sN localhost:8000/chat/stream -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"user","content":"Explain gas."}],"temperature":0}'
curl -s -o /dev/null -w "%{http_code}\n" localhost:8000/chat -H 'Content-Type: application/json' -d '{"messages":[]}'
pytest tests/test_api.py -v
```

### Check yourself
1. Why does `/train` return 202 instead of waiting? *(Training takes minutes; it runs in a background thread.)*
2. What is the difference between 409 and 422? *(409: the request is fine but the timing is wrong. 422: the request itself is invalid.)*
3. How does the chat use the new model after training? *(`on_complete` calls `holder.load()`, which swaps it in under the lock.)*

**Next:** [Chapter 17 — The frontend](17-frontend.md)
