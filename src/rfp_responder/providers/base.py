"""Provider-agnostic LLM interface.

Agents never import an SDK. They build an ``LLMRequest`` (a task name, a
system prompt, a user prompt and a structured payload) and hand it to whatever
``Provider`` the run was configured with. Live providers send the prompts; the
offline stub reads the payload. Both return text that the agent parses as JSON.
"""

from __future__ import annotations

import time
from abc import ABC, abstractmethod

from pydantic import BaseModel, Field


class LLMRequest(BaseModel):
    task: str = Field(description="plan | draft_section | executive_summary | judge_support")
    system: str
    user: str
    payload: dict = Field(default_factory=dict)
    json_mode: bool = True
    temperature: float = 0.2
    max_tokens: int = 2048


class LLMResponse(BaseModel):
    text: str
    provider: str
    model: str
    latency_ms: float
    input_tokens: int | None = None
    output_tokens: int | None = None


class ProviderError(RuntimeError):
    pass


class Provider(ABC):
    name: str = "base"

    def __init__(self, model: str):
        self.model = model

    @abstractmethod
    async def complete(self, request: LLMRequest) -> LLMResponse: ...

    def _response(self, text: str, started: float, **usage: int | None) -> LLMResponse:
        return LLMResponse(
            text=text,
            provider=self.name,
            model=self.model,
            latency_ms=round((time.perf_counter() - started) * 1000, 1),
            **usage,
        )
