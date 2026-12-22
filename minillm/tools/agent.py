"""
The agent loop: model generation + application-side tool execution.

    ┌──────────── user message ────────────┐
    ▼                                      │
  render prompt (chat template) ──► model generates until <|end|>
                                           │
           first token == <|tool_call|> ?  │
              │ no                          │ yes
              ▼                             ▼
        final answer           parse JSON  ─► invalid?  -> report error, stop
                               validate args ─► invalid? -> report error, stop
                               execute registered Python function
                               inject  <|tool|>{result}<|end|>  into the prompt
                               └──────────── generate again (max N rounds)

The model *learned* to emit the tool-call format during training. The
application does everything else. Nothing the model writes is ever
executed as code: we only look up a name in the ToolRegistry and pass
validated arguments to an ordinary Python function.

Every step is reported as an event, so the API/UI can visualise it:
    {"type": "phase_start", "phase": 0}
    {"type": "token", "phase": 0, "id": 6, "text": "<|tool_call|>", "prob": 0.98}
    {"type": "tool_call", "raw": "...", "name": "...", "arguments": {...}}
    {"type": "tool_result", "name": "...", "result": {...}}
    {"type": "error", "stage": "parse" | "validation" | "limit", "message": "..."}
    {"type": "final", "content": "..."}
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Iterator

from ..chat_format import encode_segments, render_conversation
from ..inference import GenerationSettings, InferenceEngine
from .registry import ToolRegistry, ToolValidationError, build_default_registry


class ToolCallParseError(ValueError):
    pass


def parse_tool_call(text: str) -> dict[str, Any]:
    """
    Parse the JSON the model wrote after <|tool_call|>.
    Expected shape: {"name": "<tool>", "arguments": {...}}
    """
    text = text.strip()
    if not text:
        raise ToolCallParseError("empty tool call")
    try:
        obj, end = json.JSONDecoder().raw_decode(text)
    except json.JSONDecodeError as exc:
        raise ToolCallParseError(f"tool call is not valid JSON: {exc.msg} at char {exc.pos}") from exc
    if text[end:].strip():
        raise ToolCallParseError(f"unexpected text after the JSON object: {text[end:].strip()[:40]!r}")
    if not isinstance(obj, dict):
        raise ToolCallParseError("tool call must be a JSON object")
    name = obj.get("name")
    if not isinstance(name, str) or not name:
        raise ToolCallParseError("tool call needs a string 'name'")
    args = obj.get("arguments", {})
    if not isinstance(args, dict):
        raise ToolCallParseError("'arguments' must be a JSON object")
    return {"name": name, "arguments": args}


@dataclass
class AgentSettings(GenerationSettings):
    use_tools: bool = True
    max_tool_rounds: int = 3


class ChatAgent:
    def __init__(self, engine: InferenceEngine, registry: ToolRegistry | None = None) -> None:
        self.engine = engine
        self.tok = engine.tokenizer
        self.registry = registry or build_default_registry()

    def _prompt_ids(self, conversation: list[dict[str, Any]], reserve: int) -> list[int]:
        """
        Render the conversation; if it is too long for the context window,
        drop the oldest messages (always keeping at least the last user turn).
        """
        block = self.engine.model.config.block_size
        conv = list(conversation)
        while True:
            ids, _ = encode_segments(self.tok, render_conversation(conv, add_generation_prompt=True))
            last_user = max(i for i, m in enumerate(conv) if m["role"] == "user") if any(
                m["role"] == "user" for m in conv) else 0
            if len(ids) + reserve <= block or last_user == 0:
                return ids
            conv = conv[1:]  # forget the oldest message

    def run(self, messages: list[dict[str, Any]], settings: AgentSettings | None = None) -> Iterator[dict]:
        s = settings or AgentSettings()
        conversation = [m for m in messages if m["role"] in ("user", "assistant", "system", "tool")]
        tool_rounds = 0
        phase = 0
        while True:
            prompt_ids = self._prompt_ids(conversation, reserve=min(s.max_new_tokens, 96))
            yield {"type": "phase_start", "phase": phase, "prompt_tokens": len(prompt_ids)}
            generated: list[int] = []
            for tok in self.engine.stream(prompt_ids, s):
                generated.append(tok.id)
                yield {"type": "token", "phase": phase, "id": tok.id, "text": tok.text, "prob": round(tok.prob, 4)}

            body = [i for i in generated if i not in (self.tok.end_id, self.tok.eos_id)]
            is_tool_call = bool(body) and body[0] == self.tok.tool_call_id
            if not is_tool_call:
                text = self.tok.decode(body, skip_special=True).strip()
                if not generated or generated[-1] not in (self.tok.end_id, self.tok.eos_id):
                    yield {"type": "warning", "message": "reached max_new_tokens before the model finished"}
                yield {"type": "final", "content": text or "(the model produced an empty answer)"}
                return

            raw = self.tok.decode(body[1:], skip_special=True)
            if not s.use_tools:
                yield {"type": "tool_call", "raw": raw, "name": None, "arguments": None, "executed": False}
                yield {"type": "final", "content": "The model asked to call a tool, but tool use is disabled."}
                return
            if tool_rounds >= s.max_tool_rounds:
                yield {"type": "error", "stage": "limit", "message": f"more than {s.max_tool_rounds} tool calls"}
                yield {"type": "final", "content": "I stopped because I was calling tools too many times."}
                return
            tool_rounds += 1

            # 1) parse
            try:
                call = parse_tool_call(raw)
            except ToolCallParseError as exc:
                yield {"type": "tool_call", "raw": raw, "name": None, "arguments": None, "valid": False}
                yield {"type": "error", "stage": "parse", "message": str(exc)}
                yield {"type": "final", "content": "Sorry, I produced a malformed tool call, so no tool was run."}
                return
            # 2) validate
            try:
                clean = self.registry.validate_arguments(call["name"], call["arguments"])
            except ToolValidationError as exc:
                yield {"type": "tool_call", "raw": raw, **call, "valid": False}
                yield {"type": "error", "stage": "validation", "message": str(exc), "errors": exc.errors}
                yield {"type": "final", "content": f"Sorry, my tool call was rejected: {exc}"}
                return
            yield {"type": "tool_call", "raw": raw, "name": call["name"], "arguments": clean, "valid": True}
            # 3) execute (only registered functions, only validated arguments)
            result = self.registry.execute(call["name"], clean)
            yield {"type": "tool_result", "name": call["name"], "result": result}
            # 4) inject the call and its result into the conversation, then generate again
            conversation.append({"role": "assistant", "tool_call": {"name": call["name"], "arguments": clean}})
            conversation.append({"role": "tool", "name": call["name"], "content": result})
            phase += 1

    def chat(self, messages: list[dict[str, Any]], settings: AgentSettings | None = None) -> dict:
        """Non-streaming helper: run the loop and collect a structured trace."""
        events = list(self.run(messages, settings))
        steps: list[dict] = []
        tokens: dict[int, list[dict]] = {}
        final = ""
        for e in events:
            if e["type"] == "token":
                tokens.setdefault(e["phase"], []).append({k: e[k] for k in ("id", "text", "prob")})
            elif e["type"] in ("tool_call", "tool_result", "error", "warning"):
                steps.append(e)
            elif e["type"] == "final":
                final = e["content"]
        return {
            "reply": final,
            "steps": steps,
            "generations": [{"phase": p, "tokens": t} for p, t in sorted(tokens.items())],
        }
