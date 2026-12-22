from __future__ import annotations

import asyncio
import os
import time

from .base import LLMRequest, LLMResponse, Provider, ProviderError


class MistralProvider(Provider):
    name = "mistral"
    default_model = "mistral-small-latest"

    def __init__(self, model: str | None = None):
        super().__init__(model or os.getenv("MISTRAL_MODEL") or self.default_model)
        try:
            from mistralai import Mistral
        except ImportError as exc:  # pragma: no cover - depends on extras
            raise ProviderError("Install the Mistral extra: pip install '.[mistral]'") from exc
        self._client = Mistral(api_key=os.environ["MISTRAL_API_KEY"])

    async def complete(self, request: LLMRequest) -> LLMResponse:
        started = time.perf_counter()
        kwargs = {}
        if request.json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        resp = await asyncio.to_thread(
            self._client.chat.complete,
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
