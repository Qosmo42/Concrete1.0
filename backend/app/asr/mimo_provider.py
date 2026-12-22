from __future__ import annotations

import asyncio
import base64
import json
import time
import wave
from collections.abc import AsyncIterator, Mapping
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from app.asr.base import (
    AsrProvider,
    AsrProviderError,
    AsrResult,
    AsrSegment,
    AsrStatusResult,
    AsrSubmitResult,
    ProviderJobState,
)
from app.core.config import Settings
from app.core.security import safe_error_message

# MiMo has separate OpenAI-compatible public and Token Plan endpoints. Keep an
# explicit allow-list so a local configuration cannot redirect private audio to
# an arbitrary host.
_MIMO_API_HOSTS = frozenset(
    {
        "api.xiaomimimo.com",
        "token-plan-cn.xiaomimimo.com",
    }
)
_CHUNK_SIZE = 96 * 1024


class MimoAsrProvider(AsrProvider):
    """Synchronous MiMo ASR adapter with streamed JSON request serialization.

    MiMo receives a JSON data URL rather than a multipart body. The input WAV
    is read in bounded chunks, so a long permitted recording is never copied as
    one complete bytes object before it is sent to the provider.
    """

    provider = "mimo_asr"

    def __init__(
        self,
        settings: Settings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        api_key = self._api_key(settings)
        if settings.asr_endpoint is None or api_key is None:
            raise ValueError("MiMo ASR requires ASR_ENDPOINT and its configured secret")
        endpoint = urlparse(settings.asr_endpoint)
        if (
            endpoint.scheme != "https"
            or endpoint.hostname not in _MIMO_API_HOSTS
            or endpoint.username is not None
        ):
            raise ValueError("MiMo ASR endpoint must use the official HTTPS host")
        if settings.asr_submit_mode != "file" or not settings.asr_synchronous:
            raise ValueError("MiMo ASR requires synchronous file submission")
        self.endpoint = settings.asr_endpoint
        self.model = settings.asr_model
        self.api_key = api_key.get_secret_value()
        self.timeout = httpx.Timeout(settings.asr_timeout_seconds)
        self.transport = transport
        self._results: dict[str, AsrResult] = {}

    @staticmethod
    def _api_key(settings: Settings):
        return settings.asr_api_key

    def _headers(self, idempotency_key: str | None) -> dict[str, str]:
        headers = {"api-key": self.api_key, "Content-Type": "application/json"}
        if idempotency_key:
            headers["X-Request-ID"] = idempotency_key
        return headers

    @staticmethod
    def _mime_type(path: Path) -> str:
        return {
            ".wav": "audio/wav",
            ".mp3": "audio/mpeg",
            ".m4a": "audio/mp4",
        }.get(path.suffix.lower(), "application/octet-stream")

    async def _payload_chunks(self, path: Path) -> AsyncIterator[bytes]:
        prefix = (
            '{"model":'
            + json.dumps(self.model)
            + ',"messages":[{"role":"user","content":[{"type":"input_audio",'
            + '"input_audio":{"data":"data:'
            + self._mime_type(path)
            + ";base64,"
        )
        yield prefix.encode("utf-8")
        remainder = b""
        with path.open("rb") as stream:
            while chunk := stream.read(_CHUNK_SIZE):
                data = remainder + chunk
                complete = len(data) - (len(data) % 3)
                if complete:
                    yield base64.b64encode(data[:complete])
                remainder = data[complete:]
        if remainder:
            yield base64.b64encode(remainder)
        yield b'"}}]}],"asr_options":{"language":"auto"}}'

    @staticmethod
    def _safe_identifier(value: object) -> str | None:
        if not isinstance(value, str):
            return None
        candidate = value.strip()
        if not candidate or len(candidate) > 255:
            return None
        return safe_error_message(candidate, maximum_length=255)

    @classmethod
    def _response_id(
        cls,
        response: httpx.Response,
        payload: Mapping[str, Any] | None,
    ) -> str | None:
        if payload is not None:
            response_id = cls._safe_identifier(payload.get("id"))
            if response_id is not None:
                return response_id
        for name in ("x-request-id", "request-id"):
            response_id = cls._safe_identifier(response.headers.get(name))
            if response_id is not None:
                return response_id
        return None

    @staticmethod
    def _duration_from_wav(path: Path) -> int | None:
        try:
            with wave.open(str(path), "rb") as stream:
                if stream.getframerate() <= 0 or stream.getnframes() <= 0:
                    return None
                return round(stream.getnframes() * 1_000 / stream.getframerate())
        except (OSError, EOFError, wave.Error):
            return None

    @staticmethod
    def _duration_from_usage(payload: Mapping[str, Any]) -> int | None:
        usage = payload.get("usage")
        seconds = usage.get("seconds") if isinstance(usage, Mapping) else None
        if isinstance(seconds, int | float) and not isinstance(seconds, bool) and seconds > 0:
            return round(seconds * 1_000)
        return None

    @staticmethod
    def _transcript(payload: Mapping[str, Any]) -> str | None:
        choices = payload.get("choices")
        if not isinstance(choices, list) or not choices:
            return None
        first = choices[0]
        message = first.get("message") if isinstance(first, Mapping) else None
        content = message.get("content") if isinstance(message, Mapping) else None
        return content.strip() if isinstance(content, str) and content.strip() else None

    @staticmethod
    def _error(response: httpx.Response, request_id: str | None) -> AsrProviderError:
        if response.status_code == 402:
            # MiMo documents HTTP 402 as an account-balance block. Do not expose
            # the provider response body, which can contain account metadata.
            return AsrProviderError(
                code="ASR_ACCOUNT_ARREARAGE",
                safe_message="ASR 服务账户余额不足或已欠费，请恢复服务后重试。",
                retryable=False,
                provider_status="http_402",
                request_id=request_id,
            )
        if response.status_code in {401, 403}:
            return AsrProviderError(
                code="ASR_AUTH_FAILED",
                safe_message="ASR 凭据无效或账号权限不足。",
                retryable=False,
                provider_status=f"http_{response.status_code}",
                request_id=request_id,
            )
        if response.status_code == 429 or response.status_code >= 500:
            return AsrProviderError(
                code="ASR_TEMPORARY_UNAVAILABLE",
                safe_message="ASR 服务暂时不可用，请稍后重试。",
                retryable=True,
                provider_status=f"http_{response.status_code}",
                request_id=request_id,
            )
        return AsrProviderError(
            code="ASR_PERMANENT_FAILURE",
            safe_message="ASR 服务拒绝了音频或请求参数。",
            retryable=False,
            provider_status=f"http_{response.status_code}",
            request_id=request_id,
        )

    async def submit(
        self,
        audio_file: str,
        *,
        idempotency_key: str | None = None,
        source_url: str | None = None,
    ) -> AsrSubmitResult:
        del source_url
        path = Path(audio_file)
        if not await asyncio.to_thread(path.is_file):
            raise AsrProviderError(
                code="AUDIO_NOT_FOUND",
                safe_message="关联音频文件不存在或无法读取。",
                retryable=False,
            )
        started = time.monotonic()
        try:
            async with httpx.AsyncClient(
                timeout=self.timeout,
                transport=self.transport,
                follow_redirects=False,
            ) as client:
                response = await client.post(
                    self.endpoint,
                    headers=self._headers(idempotency_key),
                    content=self._payload_chunks(path),
                )
        except httpx.RequestError as exc:
            raise AsrProviderError(
                code="ASR_TEMPORARY_UNAVAILABLE",
                safe_message="ASR 服务网络连接或请求超时。",
                retryable=True,
            ) from exc
        elapsed = max(0, round((time.monotonic() - started) * 1_000))
        try:
            decoded = response.json()
        except ValueError:
            decoded = None
        payload = decoded if isinstance(decoded, Mapping) else None
        request_id = self._response_id(response, payload)
        if not response.is_success:
            error = self._error(response, request_id)
            error.duration_ms = elapsed
            raise error
        if payload is None:
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="ASR 服务返回了无效的响应。",
                retryable=False,
                request_id=request_id,
                duration_ms=elapsed,
            )
        job_id = self._safe_identifier(payload.get("id")) or request_id
        text = self._transcript(payload)
        audio_duration_ms = self._duration_from_usage(payload) or self._duration_from_wav(path)
        if job_id is None or text is None or audio_duration_ms is None or audio_duration_ms <= 0:
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="ASR 服务未返回可用的识别结果。",
                retryable=False,
                request_id=request_id,
                duration_ms=elapsed,
            )
        result = AsrResult(
            provider=self.provider,
            provider_job_id=job_id,
            provider_status="succeeded",
            full_text=text,
            segments=(
                AsrSegment(
                    start_ms=0,
                    end_ms=audio_duration_ms,
                    text=text,
                    provider_segment_id=f"{job_id}:0",
                ),
            ),
            request_id=request_id,
            duration_ms=elapsed,
        )
        self._results[job_id] = result
        return AsrSubmitResult(
            provider=self.provider,
            provider_job_id=job_id,
            provider_status="succeeded",
            request_id=request_id,
            duration_ms=elapsed,
            result=result,
        )

    async def get_status(self, provider_job_id: str) -> AsrStatusResult:
        result = self._results.get(provider_job_id)
        if result is None:
            return AsrStatusResult(
                provider=self.provider,
                provider_job_id=provider_job_id,
                provider_status="result_unavailable",
                state=ProviderJobState.FAILED,
            )
        return AsrStatusResult(
            provider=self.provider,
            provider_job_id=provider_job_id,
            provider_status="succeeded",
            state=ProviderJobState.SUCCEEDED,
            request_id=result.request_id,
            duration_ms=result.duration_ms,
        )

    async def get_result(self, provider_job_id: str) -> AsrResult:
        result = self._results.get(provider_job_id)
        if result is not None:
            return result
        raise AsrProviderError(
            code="ASR_RESULT_UNAVAILABLE",
            safe_message="ASR 已完成结果不可恢复，系统不会重复提交音频。",
            retryable=False,
            provider_status="result_unavailable",
        )


class XiaomiMiMoAsrProvider(MimoAsrProvider):
    """Compatibility adapter for the existing ``xiaomi_mimo`` configuration."""

    provider = "xiaomi_mimo"

    @staticmethod
    def _api_key(settings: Settings):
        return settings.effective_mimo_api_key

    def _headers(self, idempotency_key: str | None) -> dict[str, str]:
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        if idempotency_key:
            headers["X-Request-ID"] = idempotency_key
        return headers
