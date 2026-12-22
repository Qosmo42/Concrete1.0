from __future__ import annotations

import asyncio
import os
import time

from .base import LLMRequest, LLMResponse, Provider, ProviderError


class AnthropicProvider(Provider):
    name = "anthropic"
    default_model = "claude-haiku-5-5"

    def __init__(self, model: str | None = None):
        super().__init__(model or os.getenv("ANTHROPIC_MODEL") or self.default_model)
        try:
            from anthropic import Anthropic
        except ImportError as exc:  # pragma: no cover - depends on extras
            raise ProviderError("Install the Anthropic extra: pip install '.[anthropic]'") from exc
        self._client = Anthropic()

    async def complete(self, request: LLMRequest) -> LLMResponse:
        started = time.perf_counter()
        system = request.system
        if request.json_mode:
            system += "\nRespond with a single JSON object and nothing else."
        resp = await asyncio.to_thread(
            self._client.messages.create,
            model=self.model,
            system=system,
            messages=[{"role": "user", "content": request.user}],
            max_tokens=request.max_tokens,
        )
        text = "".join(getattr(block, "text", "") for block in resp.content)
        return self._response(
            text,
            started,
            input_tokens=getattr(resp.usage, "input_tokens", None),
            output_tokens=getattr(resp.usage, "output_tokens", None),
        )
