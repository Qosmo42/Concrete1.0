from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class TtsRequest:
    text: str
    model: str
    voice: str
    speed: float
    audio_format: str
    sample_rate: int
    request_id: str


@dataclass(frozen=True, slots=True)
class TtsResult:
    audio: bytes
    provider: str
    model: str
    voice: str
    audio_format: str
    content_type: str
    sha256: str
    request_id: str | None
    duration_ms: int | None
    first_byte_ms: int | None = None
    total_duration_ms: int | None = None


class TtsProviderError(RuntimeError):
    def __init__(
        self,
        *,
        code: str,
        safe_message: str,
        retryable: bool,
        request_id: str | None = None,
    ) -> None:
        super().__init__(safe_message)
        self.code = code
        self.safe_message = safe_message
        self.retryable = retryable
        self.request_id = request_id


class TtsProvider(ABC):
    provider: str

    @abstractmethod
    async def synthesize(self, request: TtsRequest) -> TtsResult: ...

    async def synthesize_stream(self, request: TtsRequest) -> AsyncIterator[bytes]:
        """Stream-ready boundary for providers that currently return one safe chunk."""

        result = await self.synthesize(request)
        yield result.audio
