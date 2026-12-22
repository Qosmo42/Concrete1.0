from __future__ import annotations

import asyncio
import os
import time

from .base import LLMRequest, LLMResponse, Provider, ProviderError


class OpenAIProvider(Provider):
    name = "openai"
    default_model = "gpt-4.1-mini"

    def __init__(self, model: str | None = None):
        super().__init__(model or os.getenv("OPENAI_MODEL") or self.default_model)
        try:
            from openai import OpenAI
        except ImportError as exc:  # pragma: no cover - depends on extras
            raise ProviderError("Install the OpenAI extra: pip install '.[openai]'") from exc
        self._client = OpenAI()

    async def complete(self, request: LLMRequest) -> LLMResponse:
        started = time.perf_counter()
        kwargs = {}
        if request.json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        resp = await asyncio.to_thread(
            self._client.chat.completions.create,
            model=self.model,
            messages=[
                {"role": "system", "content": request.system},
                {"role": "user", "content": request.user},
            ],
            temperature=request.temperature,
            max_tokens=request.max_tokens,
            **kwargs,
        )
        usage = resp.usage
        return self._response(
            resp.choices[0].message.content or "",
            started,
            input_tokens=getattr(usage, "prompt_tokens", None),
            output_tokens=getattr(usage, "completion_tokens", None),
        )
