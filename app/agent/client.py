"""Real Anthropic client factory plus a scripted fake with the same `messages.create` surface."""
from __future__ import annotations

import copy
import uuid

import anthropic

from ..config import Settings


def make_client(settings: Settings) -> anthropic.Anthropic:
    # Credentials resolve from ANTHROPIC_API_KEY (set in the mini's env file). Runner owns retries.
    return anthropic.Anthropic(max_retries=0)


class FakeBlock:
    def __init__(self, **fields):
        self.__dict__.update(fields)

    def model_dump(self, mode: str = "json", exclude_none: bool = True) -> dict:
        return {k: v for k, v in self.__dict__.items() if not (exclude_none and v is None)}


def text_block(text: str) -> FakeBlock:
    return FakeBlock(type="text", text=text)


def tool_use_block(name: str, input: dict, id: str | None = None) -> FakeBlock:
    return FakeBlock(type="tool_use", id=id or f"toolu_{uuid.uuid4().hex[:12]}", name=name, input=input)


class FakeUsage:
    def __init__(self, input_tokens: int, output_tokens: int):
        self.input_tokens, self.output_tokens = input_tokens, output_tokens


class FakeMessage:
    def __init__(self, content: list, stop_reason: str = "end_turn", input_tokens: int = 10, output_tokens: int = 5):
        self.content = content
        self.stop_reason = stop_reason
        self.usage = FakeUsage(input_tokens, output_tokens)
        self.model = "fake"


class _Messages:
    def __init__(self, owner: "FakeClient"):
        self._owner = owner

    def create(self, **kwargs):
        self._owner.calls.append(copy.deepcopy(kwargs))
        if not self._owner.responses:
            raise AssertionError("FakeClient exhausted: no scripted response left")
        nxt = self._owner.responses.pop(0)
        if callable(nxt) and not isinstance(nxt, BaseException):
            nxt = nxt(kwargs)  # runs while the "model call" is in flight
        if isinstance(nxt, BaseException):
            raise nxt
        return nxt


class FakeClient:
    def __init__(self, responses: list):
        self.responses = list(responses)
        self.calls: list[dict] = []
        self.messages = _Messages(self)
