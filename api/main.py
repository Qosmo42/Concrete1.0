"""
MiniLLM HTTP API (FastAPI).

Run:
    uvicorn api.main:app --reload --port 8000
Docs (interactive):
    http://localhost:8000/docs

Endpoints
---------
POST /chat              run the agent loop, return reply + full trace
POST /chat/stream       same, but streams events as NDJSON (one JSON per line)
POST /train             start a background training run
POST /train/stop        ask the running training job to stop
GET  /training-status   progress, losses, history
GET  /model-info        architecture, parameter counts, tokenizer, tools
GET  /health            liveness check
"""

from __future__ import annotations

import json
import os
import time
from contextlib import asynccontextmanager
from typing import Iterator

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from minillm.tools.agent import AgentSettings
from minillm.tools.registry import build_default_registry

from .schemas import ChatRequest, ChatResponse, TrainRequest
from .state import ModelHolder, TrainingManager

holder = ModelHolder()
trainer = TrainingManager(on_complete=holder.load)


@asynccontextmanager
async def lifespan(app: FastAPI):
    if holder.load():
        print(f"[api] model loaded from {holder.engine.meta['checkpoint_path']}")  # type: ignore[union-attr]
    else:
        print(f"[api] no model loaded yet ({holder.load_error}). POST /train to create one.")
    yield


app = FastAPI(title="MiniLLM API", version="0.1.0", lifespan=lifespan,
              description="Educational from-scratch language model with tool calling.")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("MINILLM_CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


def _require_model():
    if holder.agent is None:
        raise HTTPException(
            status_code=503,
            detail=f"No trained model is loaded. Start training with POST /train (or `python -m scripts.train`). "
                   f"Reason: {holder.load_error}",
        )
    return holder.agent


def _settings(req: ChatRequest) -> AgentSettings:
    return AgentSettings(max_new_tokens=req.max_new_tokens, temperature=req.temperature, top_k=req.top_k,
                         seed=req.seed, use_tools=req.use_tools)


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "model_loaded": holder.agent is not None, "training": trainer.running}


@app.post("/chat", response_model=ChatResponse)
def chat(req: ChatRequest) -> ChatResponse:
    agent = _require_model()
    t0 = time.time()
    with holder.generation_lock:
        result = agent.chat([m.model_dump() for m in req.messages], _settings(req))
    n_tokens = sum(len(g["tokens"]) for g in result["generations"])
    dt = time.time() - t0
    return ChatResponse(**result, usage={"generated_tokens": n_tokens, "seconds": round(dt, 3),
                                         "tokens_per_second": round(n_tokens / dt, 1) if dt > 0 else None})


@app.post("/chat/stream")
def chat_stream(req: ChatRequest) -> StreamingResponse:
    agent = _require_model()
    messages = [m.model_dump() for m in req.messages]
    settings = _settings(req)

    def events() -> Iterator[str]:
        with holder.generation_lock:
            try:
                for event in agent.run(messages, settings):
                    yield json.dumps(event) + "\n"
            except Exception as exc:  # report instead of cutting the stream silently
                yield json.dumps({"type": "error", "stage": "server", "message": str(exc)}) + "\n"
        yield json.dumps({"type": "done"}) + "\n"

    return StreamingResponse(events(), media_type="application/x-ndjson")


@app.post("/train", status_code=202)
def train(req: TrainRequest) -> dict:
    try:
        return trainer.start(req.to_overrides(), req.regenerate_data, req.retrain_tokenizer)
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except (ValueError, KeyError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/train/stop")
def train_stop() -> dict:
    if not trainer.stop():
        raise HTTPException(status_code=409, detail="No training run is in progress")
    return {"stopping": True}


@app.get("/training-status")
def training_status() -> dict:
    return trainer.snapshot()


@app.get("/model-info")
def model_info() -> dict:
    tools = build_default_registry().schemas()
    if holder.engine is None:
        return {"loaded": False, "reason": holder.load_error, "tools": tools}
    return {"loaded": True, **holder.engine.info(), "tools": tools}
