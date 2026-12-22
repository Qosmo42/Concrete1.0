"""
The chat template: how a conversation is turned into one flat token stream.

A language model only ever sees ONE long sequence of tokens. To teach it to
chat (and to call tools) we serialise conversations with special tokens:

    <|bos|>
    <|user|>What is 20% off 150?<|end|>
    <|assistant|><|tool_call|>{"name":"calculate_price","arguments":{"price":150,"discount":20}}<|end|>
    <|tool|>{"original_price":150.0,"discount_percent":20.0,"final_price":120.0,"savings":30.0}<|end|>
    <|assistant|>With a 20.0% discount the price drops from 150.0 to 120.0. You save 30.0.<|end|>
    <|eos|>

The SAME function is used when building training data and at inference time.
If training and inference formats differed even slightly, the model would
behave unpredictably — this is one of the most common bugs in real LLM apps.

Loss masking
------------
Each segment carries a `train` flag. Only segments with train=True are used
as prediction targets: we want the model to learn to *write assistant
messages and tool calls*, not to imitate users or tool outputs (tool outputs
are produced by real code, the model just has to read them).
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

BOS, EOS = "<|bos|>", "<|eos|>"
SYSTEM, USER, ASSISTANT = "<|system|>", "<|user|>", "<|assistant|>"
TOOL_CALL, TOOL, END = "<|tool_call|>", "<|tool|>", "<|end|>"

VALID_ROLES = {"system", "user", "assistant", "tool"}


@dataclass
class Segment:
    text: str
    train: bool


def to_json(obj: Any) -> str:
    """Canonical compact JSON used everywhere (training data AND runtime)."""
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def tool_call_text(name: str, arguments: dict[str, Any]) -> str:
    return to_json({"name": name, "arguments": arguments})


def validate_messages(messages: list[dict[str, Any]]) -> None:
    if not isinstance(messages, list) or not messages:
        raise ValueError("A conversation must be a non-empty list of messages")
    for i, m in enumerate(messages):
        if not isinstance(m, dict) or m.get("role") not in VALID_ROLES:
            raise ValueError(f"Message {i} has an invalid role: {m!r}")
        if m["role"] == "assistant" and "tool_call" in m:
            tc = m["tool_call"]
            if not isinstance(tc, dict) or "name" not in tc:
                raise ValueError(f"Message {i}: tool_call needs a 'name'")
        elif "content" not in m:
            raise ValueError(f"Message {i} ({m['role']}) has no content")


def render_conversation(messages: list[dict[str, Any]], add_generation_prompt: bool = False) -> list[Segment]:
    """
    Convert messages into text segments.

    add_generation_prompt=True ends the sequence with '<|assistant|>' so the
    model continues by writing the assistant's next message (inference).
    """
    validate_messages(messages)
    segs: list[Segment] = [Segment(BOS, False)]
    for m in messages:
        role = m["role"]
        if role == "system":
            segs.append(Segment(f"{SYSTEM}{m['content']}{END}", False))
        elif role == "user":
            segs.append(Segment(f"{USER}{m['content']}{END}", False))
        elif role == "tool":
            content = m["content"] if isinstance(m["content"], str) else to_json(m["content"])
            segs.append(Segment(f"{TOOL}{content}{END}", False))
        elif role == "assistant":
            segs.append(Segment(ASSISTANT, False))
            if "tool_call" in m:
                tc = m["tool_call"]
                body = TOOL_CALL + tool_call_text(tc["name"], tc.get("arguments", {}))
            else:
                body = str(m["content"])
            # The assistant's words AND the closing <|end|> are targets: the model
            # must learn when to stop talking.
            segs.append(Segment(body + END, True))
    if add_generation_prompt:
        segs.append(Segment(ASSISTANT, False))
    else:
        segs.append(Segment(EOS, False))
    return segs


def encode_segments(tokenizer, segments: list[Segment], mask_prompt: bool = True) -> tuple[list[int], list[int]]:
    """Tokenise segments; returns (ids, mask) where mask[i]=1 means ids[i] is a training target."""
    ids: list[int] = []
    mask: list[int] = []
    for seg in segments:
        seg_ids = tokenizer.encode(seg.text, allow_special=True)
        ids.extend(seg_ids)
        mask.extend([1 if (seg.train or not mask_prompt) else 0] * len(seg_ids))
    return ids, mask


def conversation_texts(messages: list[dict[str, Any]]) -> list[str]:
    """Plain text pieces of a conversation (used to train the tokenizer)."""
    return [s.text for s in render_conversation(messages)]
