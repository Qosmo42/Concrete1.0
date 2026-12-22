from __future__ import annotations

import time
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from typing import Any
from urllib.parse import quote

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

_QUEUED_STATES = frozenset({"queued", "pending", "submitted", "created", "waiting"})
_RUNNING_STATES = frozenset(
    {"running", "processing", "in_progress", "in-progress", "transcribing", "working"}
)
_SUCCEEDED_STATES = frozenset(
    {"succeeded", "success", "completed", "complete", "finished", "done"}
)
_FAILED_STATES = frozenset(
    {"failed", "error", "cancelled", "canceled", "rejected", "expired"}
)
_BILLING_ERROR_MARKERS = frozenset(
    {
        "arrearage",
        "insufficient_balance",
        "balance_not_enough",
        "quota_exhausted",
    }
)


def _lookup(payload: Mapping[str, Any], *paths: str) -> Any:
    for path in paths:
        current: Any = payload
        for part in path.split("."):
            if not isinstance(current, Mapping) or part not in current:
                current = None
                break
            current = current[part]
        if current is not None:
            return current
    return None


def _safe_identifier(value: Any, *, field: str) -> str:
    if not isinstance(value, str | int) or not str(value).strip():
        raise AsrProviderError(
            code="ASR_PERMANENT_FAILURE",
            safe_message=f"ASR 响应缺少有效的 {field}",
            retryable=False,
        )
    return safe_error_message(str(value), maximum_length=255)


def _provider_state(value: Any) -> tuple[str, ProviderJobState]:
    status = _safe_identifier(value, field="provider_status")
    normalized = status.lower().strip().replace(" ", "_")
    if normalized in _QUEUED_STATES:
        return status, ProviderJobState.QUEUED
    if normalized in _RUNNING_STATES:
        return status, ProviderJobState.RUNNING
    if normalized in _SUCCEEDED_STATES:
        return status, ProviderJobState.SUCCEEDED
    if normalized in _FAILED_STATES:
        return status, ProviderJobState.FAILED
    raise AsrProviderError(
        code="ASR_PERMANENT_FAILURE",
        safe_message="ASR 返回了无法识别的任务状态",
        retryable=False,
        provider_status=status,
    )


class HttpAsrProvider(AsrProvider):
    """Configurable HTTP adapter for asynchronous or synchronous ASR APIs.

    The adapter intentionally accepts only a small normalized response surface.
    Provider-specific extras never leave this boundary.
    """

    def __init__(
        self,
        settings: Settings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        client_factory: Callable[..., httpx.AsyncClient] = httpx.AsyncClient,
    ) -> None:
        if settings.asr_provider == "disabled" or settings.asr_endpoint is None:
            raise ValueError("ASR provider is not configured")
        self.provider = settings.asr_provider
        self.endpoint = settings.asr_endpoint.rstrip("/")
        self.api_key = settings.asr_api_key
        self.api_secret = settings.asr_api_secret
        self.region = settings.asr_region
        self.timeout = httpx.Timeout(settings.asr_timeout_seconds)
        self.submit_mode = settings.asr_submit_mode
        self.synchronous = settings.asr_synchronous
        self.status_endpoint_template = settings.asr_status_endpoint_template
        self.result_endpoint_template = settings.asr_result_endpoint_template
        self.audio_url_field = settings.asr_audio_url_field
        self.time_unit = settings.asr_time_unit
        self.transport = transport
        self.client_factory = client_factory

    def _headers(self, *, idempotency_key: str | None = None) -> dict[str, str]:
        assert self.api_key is not None
        headers = {
            "Accept": "application/json",
            "Authorization": f"Bearer {self.api_key.get_secret_value()}",
        }
        if self.api_secret is not None:
            headers["X-API-Secret"] = self.api_secret.get_secret_value()
        if self.region:
            headers["X-ASR-Region"] = self.region
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        return headers

    def _job_url(self, template: str | None, provider_job_id: str, suffix: str) -> str:
        encoded = quote(provider_job_id, safe="")
        if template:
            return template.format(provider_job_id=encoded)
        return f"{self.endpoint}/{encoded}{suffix}"

    async def _request(
        self,
        method: str,
        url: str,
        *,
        headers: Mapping[str, str],
        **kwargs: Any,
    ) -> tuple[dict[str, Any], str | None, int]:
        started = time.perf_counter()
        try:
            async with self.client_factory(
                timeout=self.timeout,
                transport=self.transport,
                follow_redirects=False,
            ) as client:
                response = await client.request(method, url, headers=headers, **kwargs)
        except (httpx.TimeoutException, httpx.NetworkError) as exc:
            raise AsrProviderError(
                code="ASR_TEMPORARY_UNAVAILABLE",
                safe_message="ASR 服务网络连接或请求超时",
                retryable=True,
            ) from exc
        duration_ms = max(0, round((time.perf_counter() - started) * 1000))
        request_id = (
            response.headers.get("X-Request-ID")
            or response.headers.get("Request-ID")
            or response.headers.get("Trace-ID")
        )
        try:
            self._raise_for_status(response, request_id=request_id)
        except AsrProviderError as exc:
            exc.duration_ms = duration_ms
            raise
        try:
            payload = response.json()
        except ValueError as exc:
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="ASR 服务返回了无效的 JSON 响应",
                retryable=False,
                request_id=request_id,
            ) from exc
        if not isinstance(payload, dict):
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="ASR 服务响应结构无效",
                retryable=False,
                request_id=request_id,
            )
        body_request_id = _lookup(
            payload,
            "request_id",
            "requestId",
            "data.request_id",
            "output.request_id",
        )
        if body_request_id is not None:
            request_id = safe_error_message(str(body_request_id), maximum_length=255)
        return payload, request_id, duration_ms

    @staticmethod
    def _raise_for_status(response: httpx.Response, *, request_id: str | None) -> None:
        status = response.status_code
        if status < 400:
            return
        provider_marker: str | None = None
        try:
            payload = response.json()
        except ValueError:
            payload = None
        if isinstance(payload, Mapping):
            raw_marker = _lookup(payload, "code", "error.code", "error_code")
            if isinstance(raw_marker, str):
                provider_marker = raw_marker.strip().casefold()

        # A provider-side billing block is materially different from malformed
        # audio. Keep the provider body private while giving users a safe next
        # action.
        if provider_marker in _BILLING_ERROR_MARKERS:
            code, message, retryable = (
                "ASR_ACCOUNT_ARREARAGE",
                "ASR 服务账户余额不足或已欠费，请恢复服务后重试。",
                False,
            )
        elif status in {401, 403}:
            code, message, retryable = (
                "ASR_AUTH_FAILED",
                "ASR 凭据无效或账号权限不足",
                False,
            )
        elif status == 429:
            code, message, retryable = (
                "ASR_RATE_LIMITED",
                "ASR 服务请求频率受限",
                True,
            )
        elif status >= 500:
            code, message, retryable = (
                "ASR_TEMPORARY_UNAVAILABLE",
                "ASR 服务暂时不可用",
                True,
            )
        else:
            code, message, retryable = (
                "ASR_PERMANENT_FAILURE",
                "ASR 服务拒绝了音频或请求参数",
                False,
            )
        raise AsrProviderError(
            code=code,
            safe_message=message,
            retryable=retryable,
            provider_status=f"http_{status}",
            request_id=request_id,
        )

    async def submit(
        self,
        audio_file: str,
        *,
        idempotency_key: str | None = None,
        source_url: str | None = None,
    ) -> AsrSubmitResult:
        path = Path(audio_file)
        headers = self._headers(idempotency_key=idempotency_key)
        if self.submit_mode == "url":
            if source_url is None:
                raise AsrProviderError(
                    code="ASR_PERMANENT_FAILURE",
                    safe_message="ASR URL 提交模式缺少短期签名音频地址",
                    retryable=False,
                )
            payload, request_id, call_duration_ms = await self._request(
                "POST",
                self.endpoint,
                headers=headers,
                json={self.audio_url_field: source_url},
            )
        else:
            try:
                # httpx streams this file object; it is intentionally not read
                # into memory and the context manager guarantees closure.
                with path.open("rb") as audio_stream:  # noqa: ASYNC230
                    payload, request_id, call_duration_ms = await self._request(
                        "POST",
                        self.endpoint,
                        headers=headers,
                        files={
                            "file": (
                                path.name,
                                audio_stream,
                                "audio/wav",
                            )
                        },
                    )
            except OSError as exc:
                raise AsrProviderError(
                    code="AUDIO_NOT_FOUND",
                    safe_message="关联音频文件不存在或无法读取",
                    retryable=False,
                ) from exc

        provider_job_id_value = _lookup(
            payload,
            "provider_job_id",
            "job_id",
            "task_id",
            "id",
            "data.job_id",
            "data.task_id",
            "output.task_id",
        )
        if provider_job_id_value is None and self.synchronous:
            provider_job_id_value = request_id
        provider_job_id = _safe_identifier(
            provider_job_id_value,
            field="provider_job_id",
        )
        raw_status = _lookup(
            payload,
            "provider_status",
            "status",
            "data.status",
            "output.task_status",
        )
        if raw_status is None and self.synchronous:
            raw_status = "succeeded"
        provider_status, _ = _provider_state(raw_status)
        result = (
            self._normalize_result(
                payload,
                provider_job_id=provider_job_id,
                provider_status=provider_status,
                request_id=request_id,
                call_duration_ms=call_duration_ms,
            )
            if self.synchronous
            else None
        )
        return AsrSubmitResult(
            provider=self.provider,
            provider_job_id=provider_job_id,
            provider_status=provider_status,
            request_id=request_id,
            duration_ms=call_duration_ms,
            result=result,
        )

    async def get_status(self, provider_job_id: str) -> AsrStatusResult:
        payload, request_id, call_duration_ms = await self._request(
            "GET",
            self._job_url(self.status_endpoint_template, provider_job_id, ""),
            headers=self._headers(),
        )
        raw_status = _lookup(
            payload,
            "provider_status",
            "status",
            "data.status",
            "output.task_status",
        )
        provider_status, state = _provider_state(raw_status)
        return AsrStatusResult(
            provider=self.provider,
            provider_job_id=provider_job_id,
            provider_status=provider_status,
            state=state,
            request_id=request_id,
            duration_ms=call_duration_ms,
        )

    async def get_result(self, provider_job_id: str) -> AsrResult:
        payload, request_id, call_duration_ms = await self._request(
            "GET",
            self._job_url(
                self.result_endpoint_template,
                provider_job_id,
                "/result",
            ),
            headers=self._headers(),
        )
        raw_status = _lookup(
            payload,
            "provider_status",
            "status",
            "data.status",
            "output.task_status",
        )
        provider_status, state = _provider_state(raw_status or "succeeded")
        if state != ProviderJobState.SUCCEEDED:
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="ASR 任务尚未产生可读取的成功结果",
                retryable=state in {ProviderJobState.QUEUED, ProviderJobState.RUNNING},
                provider_status=provider_status,
                request_id=request_id,
            )
        return self._normalize_result(
            payload,
            provider_job_id=provider_job_id,
            provider_status=provider_status,
            request_id=request_id,
            call_duration_ms=call_duration_ms,
        )

    def _to_ms(self, value: Any, *, field: str) -> int:
        if isinstance(value, bool) or not isinstance(value, int | float):
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message=f"ASR 分段缺少有效的 {field}",
                retryable=False,
            )
        converted = round(value * 1000) if self.time_unit == "seconds" else round(value)
        return int(converted)

    def _normalize_result(
        self,
        payload: Mapping[str, Any],
        *,
        provider_job_id: str,
        provider_status: str,
        request_id: str | None,
        call_duration_ms: int,
    ) -> AsrResult:
        raw_segments = _lookup(
            payload,
            "segments",
            "data.segments",
            "result.segments",
            "output.segments",
            "output.results",
        )
        segments: list[AsrSegment] = []
        if isinstance(raw_segments, Sequence) and not isinstance(
            raw_segments,
            str | bytes | bytearray,
        ):
            for raw in raw_segments:
                if not isinstance(raw, Mapping):
                    continue
                text_value = _lookup(raw, "text", "transcript", "sentence")
                text = str(text_value or "")
                if not text.strip():
                    continue
                start = self._to_ms(
                    _lookup(raw, "start_ms", "start_time", "start", "begin_time"),
                    field="start_ms",
                )
                end = self._to_ms(
                    _lookup(raw, "end_ms", "end_time", "end"),
                    field="end_ms",
                )
                if start < 0 or end <= start:
                    raise AsrProviderError(
                        code="ASR_PERMANENT_FAILURE",
                        safe_message="ASR 返回了无效的分段时间范围",
                        retryable=False,
                    )
                confidence_value = _lookup(raw, "confidence", "score")
                confidence = (
                    float(confidence_value)
                    if isinstance(confidence_value, int | float)
                    and not isinstance(confidence_value, bool)
                    else None
                )
                if confidence is not None and not 0 <= confidence <= 1:
                    confidence = None
                speaker_value = _lookup(raw, "speaker", "speaker_id", "speaker_label")
                provider_segment_value = _lookup(
                    raw,
                    "provider_segment_id",
                    "segment_id",
                    "id",
                )
                segments.append(
                    AsrSegment(
                        start_ms=start,
                        end_ms=end,
                        text=text,
                        speaker=(
                            safe_error_message(str(speaker_value), maximum_length=255)
                            if speaker_value is not None
                            else None
                        ),
                        confidence=confidence,
                        provider_segment_id=(
                            safe_error_message(
                                str(provider_segment_value),
                                maximum_length=255,
                            )
                            if provider_segment_value is not None
                            else None
                        ),
                    )
                )
        if not segments:
            raise AsrProviderError(
                code="ASR_PERMANENT_FAILURE",
                safe_message="ASR 返回了空逐字稿或无有效分段",
                retryable=False,
                provider_status=provider_status,
                request_id=request_id,
            )
        full_text_value = _lookup(
            payload,
            "full_text",
            "text",
            "transcript",
            "data.full_text",
            "data.text",
            "result.full_text",
            "output.full_text",
            "output.text",
        )
        provider_full_text = str(full_text_value or "")
        full_text = (
            provider_full_text
            if provider_full_text.strip()
            else "".join(item.text for item in segments)
        )
        return AsrResult(
            provider=self.provider,
            provider_job_id=provider_job_id,
            provider_status=provider_status,
            full_text=full_text,
            segments=tuple(segments),
            request_id=request_id,
            duration_ms=call_duration_ms,
        )


def build_asr_provider(
    settings: Settings,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> AsrProvider | None:
    if settings.asr_provider == "disabled":
        return None
    if settings.asr_provider == "xiaomi_mimo":
        from app.asr.mimo_provider import XiaomiMiMoAsrProvider

        return XiaomiMiMoAsrProvider(settings, transport=transport)
    if settings.asr_provider in {"aliyun_fun_asr", "dashscope_fun_asr"}:
        from app.asr.dashscope_provider import DashScopeFunAsrProvider

        return DashScopeFunAsrProvider(settings, transport=transport)
    if settings.asr_provider == "mimo_asr":
        from app.asr.mimo_provider import MimoAsrProvider

        return MimoAsrProvider(settings, transport=transport)
    return HttpAsrProvider(settings, transport=transport)
