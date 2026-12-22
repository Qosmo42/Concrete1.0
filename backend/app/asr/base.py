from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from enum import StrEnum


class ProviderJobState(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    SUCCEEDED = "succeeded"
    FAILED = "failed"


@dataclass(frozen=True, slots=True)
class AsrSegment:
    start_ms: int
    end_ms: int
    text: str
    speaker: str | None = None
    confidence: float | None = None
    provider_segment_id: str | None = None


@dataclass(frozen=True, slots=True)
class AsrResult:
    provider: str
    provider_job_id: str
    provider_status: str
    full_text: str
    segments: tuple[AsrSegment, ...]
    request_id: str | None = None
    duration_ms: int | None = None


@dataclass(frozen=True, slots=True)
class AsrSubmitResult:
    provider: str
    provider_job_id: str
    provider_status: str
    request_id: str | None = None
    duration_ms: int | None = None
    result: AsrResult | None = None


@dataclass(frozen=True, slots=True)
class AsrStatusResult:
    provider: str
    provider_job_id: str
    provider_status: str
    state: ProviderJobState
    request_id: str | None = None
    duration_ms: int | None = None


class AsrProviderError(RuntimeError):
    def __init__(
        self,
        *,
        code: str,
        safe_message: str,
        retryable: bool,
        provider_status: str | None = None,
        request_id: str | None = None,
        duration_ms: int | None = None,
    ) -> None:
        super().__init__(safe_message)
        self.code = code
        self.safe_message = safe_message
        self.retryable = retryable
        self.provider_status = provider_status
        self.request_id = request_id
        self.duration_ms = duration_ms


class AsrProvider(ABC):
    provider: str

    async def prepare_audio_source(
        self,
        audio_file: str,
        *,
        source_url: str | None = None,
    ) -> str | None:
        """Prepare a provider-readable source before the billed task submission."""

        del audio_file
        return source_url

    @abstractmethod
    async def submit(
        self,
        audio_file: str,
        *,
        idempotency_key: str | None = None,
        source_url: str | None = None,
    ) -> AsrSubmitResult:
        """Submit one audio file without loading the complete file into memory."""

    @abstractmethod
    async def get_status(self, provider_job_id: str) -> AsrStatusResult:
        """Return a provider state mapped to the project-level state."""

    @abstractmethod
    async def get_result(self, provider_job_id: str) -> AsrResult:
        """Return a normalized, millisecond-based transcript result."""
