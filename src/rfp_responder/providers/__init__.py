"""Provider selection.

``LLM_PROVIDER`` picks the backend: ``openai`` (default), ``mistral``,
``anthropic``, ``stub`` or ``replay``. If a live provider is selected but its
API key is missing, the run falls back to the offline stub and says so, so the
project always runs end to end without credentials. Set ``RFP_STRICT_PROVIDER=1``
to make a missing key an error instead.
"""

from __future__ import annotations

import os
import sys

from .base import LLMRequest, LLMResponse, Provider, ProviderError
from .replay import RecordingProvider, ReplayProvider
from .stub import StubProvider

__all__ = [
    "LLMRequest",
    "LLMResponse",
    "Provider",
    "ProviderError",
    "RecordingProvider",
    "ReplayProvider",
    "StubProvider",
    "get_provider",
]

_KEYS = {"openai": "OPENAI_API_KEY", "mistral": "MISTRAL_API_KEY", "anthropic": "ANTHROPIC_API_KEY"}


def get_provider(
    name: str | None = None,
    model: str | None = None,
    stub_latency: float | None = None,
) -> Provider:
    name = (name or os.getenv("LLM_PROVIDER") or "openai").lower()
    if stub_latency is None:
        stub_latency = float(os.getenv("RFP_STUB_LATENCY", "0"))

    if name in _KEYS and not os.getenv(_KEYS[name]):
        if os.getenv("RFP_STRICT_PROVIDER") == "1":
            raise ProviderError(f"{_KEYS[name]} is not set")
        print(
            f"[rfp] {_KEYS[name]} not set: falling back to the offline stub provider.",
            file=sys.stderr,
        )
        name = "stub"

    if name == "openai":
        from .openai_provider import OpenAIProvider

        return OpenAIProvider(model)
    if name == "mistral":
        from .mistral_provider import MistralProvider

        return MistralProvider(model)
    if name == "anthropic":
        from .anthropic_provider import AnthropicProvider

        return AnthropicProvider(model)
    if name == "stub":
        return StubProvider(latency_scale=stub_latency)
    if name == "replay":
        path = os.getenv("RFP_REPLAY_FILE")
        if not path:
            raise ProviderError("LLM_PROVIDER=replay needs RFP_REPLAY_FILE")
        return ReplayProvider(path)
    raise ProviderError(f"Unknown provider {name!r}")
